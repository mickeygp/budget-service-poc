import { beforeAll, beforeEach, expect, mock, test } from 'bun:test';
import { freshDb } from '../db/helper.js';

// The view model of the real app on data from the real database functions.
mock.module('../../src/server/actions.js', () => ({ callDatabase: async () => ({ ok: false }) }));

const J = JSON.stringify;
let t, App;
beforeAll(async () => {
  t = await freshDb();
  App = (await import('../../src/BudgetApp.jsx')).default;
}, 30000);
beforeEach(() => t.reset());

const view = async (state) => {
  const app = new App({ snapshot: await t.snap() });
  app.state = { ...app.state, role: 'accounting', ...state };
  return app.renderVals();
};
const nav = (v) => v.nav.map((n) => n.label);

test('managers, Accounting and the Approver have the menu', async () => {
  for (const role of ['manager-mkt', 'accounting', 'approver']) expect(nav(await view({ role }))).toContain('Project Request');
  for (const role of ['owner', 'viewer']) expect(nav(await view({ role }))).not.toContain('Project Request');
});

test('everyone sees the right projects', async () => {
  const ids = async (role) => (await view({ role, screen: 'project' })).pq.rows.map((r) => r.id);
  expect(await ids('manager-mkt')).toEqual(['PRJ-001']);
  expect(await ids('manager-it')).toEqual(['PRJ-002']);
  expect(await ids('approver')).toEqual(['PRJ-002', 'PRJ-001']);
  const { id } = await t.rpc('create_project', { p_actor: 'manager-it', p_company: 'Company A', p_year: 2026 });
  expect(await ids('accounting')).not.toContain(id); // drafts stay with the manager
});

test('the mode follows the role and the status', async () => {
  const mode = async (role, pqId) => (await view({ role, screen: 'project', pqId })).pq.mode;
  expect(await mode('manager-it', 'PRJ-002')).toBe('edit');
  expect(await mode('manager-mkt', 'PRJ-001')).toBe('view');
  expect(await mode('approver', 'PRJ-001')).toBe('review');
  expect(await mode('approver', 'PRJ-002')).toBe('view');
  expect(await mode('accounting', 'PRJ-001')).toBe('view');
});

test('the page shows totals, targets and margin', async () => {
  const { pq } = await view({ role: 'approver', screen: 'project', pqId: 'PRJ-001' });
  expect(pq.totals).toMatchObject({ fresh: '300,000', moved: '60,000', have: '50,000', uses: '410,000', reduced: '' });
  expect(pq.margin).toBe('600,000');
  expect(pq.lines.map((l) => [l.budget, l.amt, l.creates])).toEqual([
    ['Roadshow venues', '+200,000', 'Plan'],
    ['Product A launch', '+100,000', 'Adjust'],
    ['Marketing travel', '+60,000', 'Transfer'],
    ['Event travel', '50,000', '–'],
  ]);
  expect(pq.lines[2].from).toBe('Brand');
});

test('a manager only picks budgets of the department, and never a pool to use as is', async () => {
  const { pq } = await view({ role: 'manager-it', screen: 'project', pqId: 'PRJ-002' });
  expect(pq.lines[0].budgets.map((b) => b.name).sort()).toEqual(['Cloud infrastructure', 'ERP upgrade', 'Laptops', 'Software licenses']);
});

test('changing the action keeps the amount and drops fields of the old one', async () => {
  const app = new App({ snapshot: await t.snap() });
  app.state = { ...app.state, role: 'manager-it', screen: 'project', pqId: 'PRJ-002' };
  app.setState = (o) => (app.state = { ...app.state, ...(typeof o === 'function' ? o(app.state) : o) });
  const line = () => app.state.projects.find((p) => p.id === 'PRJ-002').lines[0];
  const pick = (value) => app.renderVals().pq.lines[0].setAct({ target: { value } });
  pick('CHANGE');
  expect(line()).toEqual({ id: 1, act: 'CHANGE', b: '', amt: 800000, note: '' });
  app.renderVals().pq.lines[0].setAmt(-5000);
  pick('USE');
  expect(line()).toEqual({ id: 1, act: 'USE', b: '', amt: 5000, note: '' });
  app.dropDraft();
});

test('a project of a manager opens with errors only after the first try to send', async () => {
  const state = { role: 'manager-it', screen: 'project', pqId: 'PRJ-002' };
  await t.rpc('save_project', { p_actor: 'manager-it', p_project: 'PRJ-002', p_head: J({}), p_lines: J([]) });
  expect((await view(state)).pq.errors.title).toBe('');
  expect((await view({ ...state, pqTry: true })).pq.errors.title).toBe('Enter a title');
});
