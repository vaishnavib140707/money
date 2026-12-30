import { unwrap } from './client.js';
import { readBudget, readGoals } from './budget.js';

// Retain the existing JSON documents and their composite ownership keys.
export function store({client, id}) {
    function documentStore(table, column, match, empty, validate) {
        let original;
        const read = async () => unwrap(await client.from(table).select(column).match(match).maybeSingle());
        return {
            async load() {
                original = await read();
                return validate(original ? original[column] : empty);
            },
            async save(value) {
                validate(value);
                // Catch stale tabs without putting financial JSON in a URL filter.
                const latest = await read();
                if (JSON.stringify(latest) !== JSON.stringify(original)) {
                    throw new Error('Data changed elsewhere. Reload before editing.');
                }
                const tableQuery = client.from(table);
                const write = original
                    ? tableQuery.update({[column]: value}).match(match)
                    : tableQuery.insert({...match, [column]: value});
                const row = unwrap(await write.select(column).single());
                original = row;
                return validate(row[column]);
            }
        };
    }
    return {
        budget: month => documentStore('monthly_budgets', 'budget_data', {user_id:id, month},
            {income:0, bills:[], expenses:[]}, data => readBudget(data, month)),
        goals: documentStore('savings_goals', 'goals_data', {user_id:id}, [], readGoals)
    };
}
