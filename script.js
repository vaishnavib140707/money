import { authenticate, expired } from './dashboard-auth.js';
import { byId as $, message, unwrap } from './client.js';
import { addExpense, amount, closeDay, contribute, dateKey, monthLength, paise, total, totals } from './budget.js';
import { store } from './storage.js';

const currency = new Intl.NumberFormat('en-IN', {style:'currency', currency:'INR'});
const money = cents => currency.format(cents / 100);
const today = dateKey(new Date());
const month = today.slice(0,7);
const monthLabel = key => new Date(key + '-01T12:00:00').toLocaleString('en-IN', {month:'long', year:'numeric'});
const status = $('status');
const main = $('overview');
let account, cloud, records, state;
let calendarMonth = month;
let busy = false;

function checkDate() {
    if (dateKey(new Date()) !== today) {
        main.hidden = true;
        location.reload();
        return false;
    }
    return true;
}
window.addEventListener('pageshow', event => {
    if (event.persisted) location.reload();
});
document.addEventListener('visibilitychange', () => {
    if (!document.hidden) checkDate();
});
setInterval(checkDate, 30000);

async function run(label, action) {
    if (busy || !checkDate()) return;
    busy = main.inert = $('logoutButton').disabled = true;
    status.textContent = label;
    $('retry').hidden = true;
    try {
        await action();
        status.textContent = 'Connected to Supabase';
    } catch (error) {
        if (error.name === 'AuthSessionMissingError') return expired();
        // A database permission error can occur with a valid login. Avoid a redirect loop.
        if (error.status === 401 && !account) return expired();
        status.textContent = message(error);
        $('retry').hidden = false;
    } finally {
        busy = main.inert = $('logoutButton').disabled = false;
    }
}

// Only render confirmed writes. Failed requests leave form input intact.
function change(key, edit, form) {
    return run('Saving…', async () => {
        const draft = structuredClone(state[key]);
        if (edit(draft) === false) return;
        state[key] = await records[key].save(draft);
        form?.reset();
        render();
    });
}

function element(tag, text) {
    const node = document.createElement(tag);
    node.textContent = text;
    return node;
}

function removeButton(collection, item) {
    const key = collection === 'goals' ? 'goals' : 'budget';
    const button = element('button', 'Remove');
    button.className = 'link danger';
    button.setAttribute('aria-label', 'Remove ' + item.name);
    button.onclick = () => {
        if (!confirm('Remove ' + item.name + '?')) return;
        change(key, draft => {
            const current = key === 'goals' ? state.goals : state.budget[collection];
            const index = current.indexOf(item);
            if (index < 0) throw new Error('Reload before removing this item.');
            const list = key === 'goals' ? draft : draft[collection];
            list.splice(index, 1);
        });
    };
    return button;
}

function list(id, rows, empty, build) {
    const container = $(id);
    container.replaceChildren();
    if (!rows.length) container.append(element('p', empty));
    for (const item of rows) {
        const row = element('div', '');
        row.className = 'row';
        build(row, item);
        container.append(row);
    }
}

function renderGoal(row, goal) {
    const saved = paise(goal.saved);
    const target = paise(goal.target);
    const progress = element('progress', '');
    progress.max = target;
    progress.value = saved;
    progress.setAttribute('aria-label', goal.name);
    row.append(element('b', goal.name), element('span', money(saved) + ' / ' + money(target)), progress);
    if (saved < target) {
        const form = document.createElement('form');
        const label = element('label', 'Contribution (₹)');
        const input = document.createElement('input');
        input.inputMode = 'decimal';
        input.required = true;
        label.append(input);
        form.append(label, element('button', 'Add savings'));
        form.onsubmit = event => {
            event.preventDefault();
            change('goals', goals => contribute(goals[state.goals.indexOf(goal)], input.value));
        };
        row.append(form);
    } else row.append(element('span', 'Goal reached'));
    row.append(removeButton('goals', goal));
}

function render() {
    const b = state.budget;
    const t = totals(b, today);
    $('monthLabel').textContent = monthLabel(month);
    $('balance').textContent = money(t.balance);
    $('balance').classList.toggle('danger', t.balance < 0);
    $('totalIncome').textContent = money(paise(b.income));
    $('totalBills').textContent = money(t.bills);
    $('totalSpent').textContent = money(t.spent);
    $('usage').value = b.income ? (t.bills + t.spent + t.saved) / paise(b.income) : Number(t.balance < 0);
    $('allocation').textContent = t.balance < 0
        ? 'Over budget by ' + money(-t.balance)
        : b.income ? Math.round($('usage').value * 100) + '% allocated or spent' : 'Set your monthly income to start.';
    const remaining = t.days - Number(t.closed);
    $('daysRemaining').textContent = remaining + (remaining === 1 ? ' spending day left' : ' spending days left') +
        (t.closed ? ' this month.' : ', including today.');
    $('savingsTotal').textContent = money(t.saved);
    $('dayTitle').textContent = t.closed ? 'Today closed' : 'Left today';
    $('dailyAllowance').textContent = money(t.left);
    const outlook = t.days > 1 ? ' Tomorrow’s plan ' + money(t.next) + '.' : ' Last day of the month.';
    $('forecast').textContent = (t.closed ? 'Spent ' + money(t.today) :
        money(t.today) + ' spent of ' + money(t.target) + (t.today > t.target ? ' · Over target' : '')) + '.' + outlook;
    $('closeDayButton').disabled = t.closed || !b.income;
    $('incomeForm').elements.amount.placeholder = String(b.income);
    list('billList', b.bills, 'No fixed bills.', (row, bill) =>
        row.append(element('b', bill.name), element('span', money(paise(bill.amount))), removeButton('bills', bill)));
    const newest = (a,b) => b.date.localeCompare(a.date);
    list('expenseList', [...b.expenses].sort(newest), 'No purchases this month.', (row, item) => {
        row.append(element('b', item.name), element('span', money(paise(item.amount))),
            element('small', item.date + ' · ' + (item.category || 'Other')));
        if (!b.closedDays.some(day => day.date === item.date)) row.append(removeButton('expenses', item));
    });
    list('savingsList', [...b.savings].sort(newest), 'No savings recorded yet.', (row, item) =>
        row.append(element('span', item.date), element('b', money(paise(item.amount)))));
    list('goalsList', state.goals, 'No goals yet.', renderGoal);
    if (calendarMonth === month) renderCalendar(month, b);
}

function renderCalendar(key, budget) {
    calendarMonth = key;
    $('calendarMonth').textContent = monthLabel(key);
    $('nextMonth').disabled = key >= month;
    $('prevMonth').disabled = key <= '0001-01';
    const grid = $('calendarGrid');
    const details = $('calendarDetails');
    details.textContent = 'Select a day. Underlined dates have expenses.';
    grid.replaceChildren(...'SMTWTFS'.split('').map(letter => element('span', letter)));
    for (let day = 1; day <= monthLength(key); day++) {
        const date = key + '-' + String(day).padStart(2,'0');
        const items = budget.expenses.filter(x => x.date === date);
        const button = element('button', day);
        button.setAttribute('aria-label', date + ' · ' + money(total(items)));
        if (day === 1) button.style.gridColumnStart = new Date(date + 'T12:00:00').getDay() + 1;
        if (items.length) button.className = 'spent';
        if (date === today) button.setAttribute('aria-current','date');
        button.onclick = () => {
            grid.querySelector('[aria-pressed]')?.removeAttribute('aria-pressed');
            button.setAttribute('aria-pressed','true');
            details.replaceChildren(element('b', date + ' · ' + money(total(items))));
            for (const item of items) details.append(element('p', item.name + ' · ' + money(paise(item.amount))));
        };
        grid.append(button);
    }
}

function navigate(delta) {
    run('Loading calendar…', async () => {
        const first = new Date(calendarMonth + '-01T12:00:00');
        first.setMonth(first.getMonth() + delta);
        const key = dateKey(first).slice(0,7);
        renderCalendar(key, key === month ? state.budget : await cloud.budget(key).load());
    });
}
$('prevMonth').onclick = () => navigate(-1);
$('nextMonth').onclick = () => navigate(1);

function bindForm(id, key, edit) {
    const form = $(id);
    form.onsubmit = event => {
        event.preventDefault();
        change(key, draft => {
            const fields = Object.fromEntries(new FormData(form));
            const name = fields.description?.trim();
            if ('description' in fields && !name) throw new Error('Enter a name or description.');
            return edit(draft, {name, id:crypto.randomUUID(), amount:amount(fields.amount, id === 'incomeForm')}, fields);
        }, form);
    };
}

bindForm('incomeForm', 'budget', (b, item) => {
    b.income = item.amount;
    if (totals(b, today).balance < 0) return confirm('This creates a negative balance. Continue?');
});
bindForm('billForm', 'budget', (b, item) => b.bills.push(item));
bindForm('expenseForm', 'budget', (b, item, {category,date}) => addExpense(b, {...item,category,date}, today));
bindForm('goalForm', 'goals', (goals, {name,id,amount}) => goals.push({name,id,target:amount,saved:0}));
const dateInput = $('expenseForm').elements.date;
dateInput.min = month + '-01';
dateInput.max = dateInput.defaultValue = today;
$('closeDayButton').onclick = () => {
    if (confirm('Lock today’s expenses and save the remaining allowance? This cannot be undone.')) {
        change('budget', b => closeDay(b,today));
    }
};

$('exportBackup').onclick = () => run('Preparing export…', async () => {
    const budgets = [];
    let offset = 0;
    while (true) {
        const rows = unwrap(await account.client.from('monthly_budgets').select('month,budget_data')
            .eq('user_id', account.id).order('month').range(offset,offset+99));
        if (!rows.length) break;
        budgets.push(...rows);
        offset += rows.length;
    }
    const goals = await store(account).goals.load();
    const file = new Blob([JSON.stringify({budgets,goals}, null, 2)], {type:'application/json'});
    const link = document.createElement('a');
    link.href = URL.createObjectURL(file);
    link.download = 'managing-money-' + today + '.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
});
$('logoutButton').onclick = () => run('Signing out…', async () => {
    unwrap(await account.client.auth.signOut({ scope:'local' }));
    location.replace('login.html');
});
$('retry').onclick = () => location.reload();

run('Checking session…', async () => {
    account = await authenticate();
    if (!account) return;
    $('logoutButton').hidden = false;
    status.textContent = 'Loading budget…';
    cloud = store(account);
    records = { budget:cloud.budget(month), goals:cloud.goals };
    const [budget, goals] = await Promise.all([records.budget.load(), records.goals.load()]);
    state = {budget, goals};
    render();
    main.hidden = $('nav').hidden = false;
});
