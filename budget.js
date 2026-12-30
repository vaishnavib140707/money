// Supabase stores rupees. Do arithmetic in whole paise, including legacy fractions.
export const paise = value => Math.round((value + Number.EPSILON) * 100);
const pad = value => String(value).padStart(2, '0');
export const dateKey = date => [date.getFullYear(), pad(date.getMonth()+1), pad(date.getDate())].join('-');
export const monthLength = month => {
    const [year, number] = month.split('-').map(Number);
    return new Date(year, number, 0).getDate();
};

export function amount(input, allowZero = false) {
    if (!/^\d+(\.\d{1,2})?$/.test(input) || Number(input) > 999999999.99 ||
        (!allowZero && Number(input) === 0)) {
        throw new Error('Enter a valid rupee amount with up to two decimal places.');
    }
    return Number(input);
}

export function validDate(date, month) {
    return typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date) &&
        date.startsWith(month + '-') && dateKey(new Date(date + 'T12:00:00')) === date;
}

const money = n => Number.isFinite(n) && n >= 0 && Number.isSafeInteger(paise(n));
const named = item => item && typeof item.name === 'string';
export function readBudget(raw, month) {
    const b = { savings: [], closedDays: [], ...raw };
    const dated = item => item && validDate(item.date, month);
    if (!money(b.income) || ![b.bills,b.expenses,b.savings,b.closedDays].every(Array.isArray) ||
        !b.bills.every(x => named(x) && money(x.amount)) ||
        !b.expenses.every(x => named(x) && dated(x) && money(x.amount)) ||
        !b.savings.every(x => dated(x) && money(x.amount)) ||
        !b.closedDays.every(x => dated(x) && money(x.allowance))) {
        throw new Error('Unexpected budget format. Check the stored record before making changes.');
    }
    return b;
}

export function readGoals(raw) {
    if (!Array.isArray(raw) || !raw.every(g => named(g) && money(g.target) && g.target > 0 && money(g.saved))) {
        throw new Error('Unexpected goals format. Check the stored record.');
    }
    return raw;
}

export const total = rows => rows.reduce((sum, row) => sum + paise(row.amount), 0);
export function totals(b, date) {
    const bills = total(b.bills);
    const spent = total(b.expenses);
    const saved = total(b.savings);
    const balance = paise(b.income) - bills - spent - saved;
    const today = total(b.expenses.filter(x => x.date === date));
    const closed = b.closedDays.some(x => x.date === date);
    const days = monthLength(date.slice(0,7)) - Number(date.slice(-2)) + 1;
    // Today's target stays fixed as purchases arrive. Remainders roll forward.
    const target = closed ? 0 : Math.floor(Math.max(0, balance + today) / days);
    const left = Math.max(0, target - today);
    const next = days > 1 ? Math.floor(Math.max(0, balance - left) / (days - 1)) : 0;
    return { bills, spent, saved, balance, today, closed, days, target, left, next };
}

export function addExpense(b, item, today) {
    if (!validDate(item.date, today.slice(0,7)) || item.date > today) {
        throw new Error('Choose a date this month, up to today.');
    }
    if (b.closedDays.some(day => day.date === item.date)) throw new Error('That day is closed.');
    b.expenses.push(item);
}

export function closeDay(b, date) {
    const {target, left, closed} = totals(b, date);
    if (closed || !b.income) throw new Error('Set income and choose an open day.');
    b.closedDays.push({ date, allowance: target / 100 });
    if (left) b.savings.push({ id: crypto.randomUUID(), date, amount: left / 100 });
}

export function contribute(goal, value) {
    const saved = paise(goal.saved) + paise(amount(value));
    if (saved > paise(goal.target)) throw new Error('Contribution exceeds the remaining goal.');
    goal.saved = saved / 100;
}
