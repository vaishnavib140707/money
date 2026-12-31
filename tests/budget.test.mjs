import test from 'node:test';
import assert from 'node:assert/strict';
import {amount, addExpense, closeDay, contribute, dateKey, monthLength, readBudget, readGoals, totals} from '../budget.js';

const date = '2024-02-27';
const plan = () => readBudget({income:220, bills:[{name:'Phone', amount:20}], expenses:[]}, '2024-02');
test('Local dates and calendar lengths', () => {
    assert.equal(dateKey(new Date(2025,0,1)), '2025-01-01');
    assert.deepEqual(['2023-02','2024-02','2024-04','2024-12'].map(monthLength), [28,29,30,31]);
});
test('Reject invalid amounts, allow zero only for income', () => {
    for (const x of ['', ' ', '-1','0','0.0001','NaN','Infinity','1e5','1,2','1000000000']) {
        assert.throws(() => amount(x));
    }
    assert.equal(amount('0',true),0);
    assert.equal(amount('1.01'),1.01);
});
test('Stable target, overspending, deficit and final day', () => {
    const b = plan();
    addExpense(b,{date,amount:120},date);
    assert.equal(totals(b,date).target,6666);
    assert.equal(totals(b,date).next,4000);
    closeDay(b,date);
    assert.equal(totals(b,date).saved,0);
    assert.equal(totals(b,'2024-02-29').left,8000);
    b.income = 0;
    assert.equal(totals(b,date).balance,-14000);
    assert.equal(totals(b,date).next,0);
});
test('Closed days save only the remainder and reject duplicate changes', () => {
    const b = plan();
    addExpense(b,{date,amount:0.1},date);
    addExpense(b,{date,amount:0.2},date);
    assert.equal(totals(b,date).today,30);
    closeDay(b,date);
    assert.equal(totals(b,date).saved,6636);
    assert.throws(() => closeDay(b,date));
    assert.throws(() => addExpense(b,{date},date));
    closeDay(b,'2024-02-28');
    closeDay(b,'2024-02-29');
    assert.equal(totals(b,'2024-02-29').balance,0);
});
test('Reject future, impossible and cross-month dates', () => {
    for (const d of ['2024-02-28','2024-01-31','2024-02-30','']) {
        assert.throws(() => addExpense(plan(),{date:d},date));
    }
});
test('Goals reject excess and malformed records fail closed', () => {
    const g = {name:'Trip',saved:0.1,target:0.3};
    contribute(g,'0.20');
    assert.equal(g.saved,0.3);
    assert.throws(() => contribute(g,'1'));
    assert.throws(() => readGoals([{}]));
    assert.throws(() => readBudget({...plan(),bills:[null]},'2024-02'));
});
