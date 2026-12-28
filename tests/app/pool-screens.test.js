import { beforeAll, beforeEach, expect, mock, test } from 'bun:test';
import { freshDb } from '../db/helper.js';

// The view model of the real app on data from the real database functions.
mock.module('../../src/server/actions.js', () => ({ callDatabase: async () => ({ ok: false }) }));

const acc = { p_actor: 'accounting' };
const OPS = [{ t: 'department', n: 'OPS, Company A' }];
const J = JSON.stringify;
let t, App;
beforeAll(async () => {
  t = await freshDb();
  App = (await import('../../src/BudgetApp.jsx')).default;
}, 30000);
beforeEach(() => t.reset());

const pool = async (year, amount, parts) => {
  const { id } = await t.rpc('create_budget', {
    ...acc,
    p_name: 'Project X',
    p_company: 'Company A',
    p_gl: null,
    p_owners: J(OPS),
    p_attrs: '[]',
    p_year: year,
    p_amount: amount,
    p_type: 'POOL',
  });
  const lines = parts.map((amt, i) => ({ name: 'Part ' + (i + 1), gl: 'Company A|Peak:400100', owners: OPS, amt }));
  const { budgets } = await t.rpc('split_pool', { ...acc, p_budget: id, p_year: year, p_lines: J(lines), p_note: '' });
  return { id, budgets };
};
const view = async (state) => {
  const app = new App({ snapshot: await t.snap() });
  app.state = { ...app.state, role: 'accounting', ...state };
  return app.renderVals();
};
const prep = async (name) => (await view({ screen: 'prep', prepY: 2027 })).pr.rows.find((r) => r.name === name);

test('prepare next year does not count a split of that year twice', async () => {
  await pool(2027, 1000000, [400000]);
  expect((await prep('Project X')).shown).toBe('600,000');
  expect((await prep('Part 1')).shown).toBe('400,000');
});

test('prepare next year shows the whole amount of a split budget that was raised', async () => {
  const { budgets } = await pool(2027, 1000000, [400000]);
  await t.db.query("select add_entry($1, 2027, 'ADJUST', 50000, 'x', 'x')", [budgets[0]]);
  expect((await prep('Part 1')).shown).toBe('450,000');
});

test('a pool that was split completely is skipped next year unless someone continues it', async () => {
  await pool(2026, 1000000, [1000000]);
  expect((await prep('Project X')).act).toBe('skip');
  expect((await prep('Part 1')).act).toBe('go');
});

test('a split budget lowered below its split amount can still be adjusted', async () => {
  const { budgets } = await pool(2026, 1000000, [400000]);
  await t.db.query("select add_entry($1, 2026, 'ADJUST', -200000, 'x', 'x')", [budgets[0]]);
  const { al } = await view({ screen: 'detail', bid: budgets[0], y: 2026 });
  expect([al.now, al.amt]).toEqual(['200,000', '200,000']);
});

test('the amount form of a split budget starts from what it has', async () => {
  const { budgets } = await pool(2026, 1000000, [300000]);
  const { al } = await view({ screen: 'detail', bid: budgets[0], y: 2026, aAmt: 400000 });
  expect([al.now, al.diff, al.after]).toEqual(['300,000', '+100,000', '400,000']);
});

test('the fiscal year page names the pools that still have money', async () => {
  await pool(2026, 1000000, [400000]);
  const { pools } = (await view({ screen: 'fiscal', y: 2026 })).fx;
  expect(pools.list).toEqual([
    { name: 'Office relocation', co: 'Company A', left: '700,000' },
    { name: 'Project X', co: 'Company A', left: '600,000' },
  ]);
  expect(pools.text).toContain('2 pools still have 1,300,000 THB');
});
