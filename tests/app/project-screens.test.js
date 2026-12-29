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

const approve = () => t.rpc('approve_project', { p_actor: 'approver', p_project: 'PRJ-001', p_version: 1, p_note: '' });

test('a waiting project is in the inbox and counted', async () => {
  const v = await view({ role: 'approver', screen: 'approval' });
  expect(v.inbox.find((r) => r.id === 'PRJ-001')).toMatchObject({ kind: 'Project', name: 'Year-end roadshow', amt: '410,000' });
  expect(v.nav.find((n) => n.label === 'Approval inbox').count).toBe(String(v.inbox.length));
  const only = await view({ role: 'approver', screen: 'approval', atype: 'project' });
  expect(only.inbox.map((r) => r.id)).toEqual(['PRJ-001']);
});

test('an approved project lists what it created', async () => {
  await approve();
  const at = async (role) => (await view({ role, screen: 'project', pqId: 'PRJ-001' })).pq.created;
  expect((await at('accounting')).map((c) => [c.kind, c.st, c.asked, c.now])).toEqual([
    ['Plan', 'SUBMITTED', '+200,000', '+200,000'],
    ['Adjust', 'SUBMITTED', '+100,000', '+100,000'],
    ['Transfer', 'PENDING_APPROVAL', '60,000', '60,000'],
  ]);
  // A link only where the role can open the page.
  expect((await at('accounting')).map((c) => !!c.open)).toEqual([true, true, true]);
  expect((await at('approver')).map((c) => !!c.open)).toEqual([false, false, true]);
  expect((await at('manager-mkt')).map((c) => !!c.open)).toEqual([true, true, false]);
});

test('follow-up requests name their project', async () => {
  await approve();
  const text = 'PRJ-001 Year-end roadshow';
  expect((await view({ screen: 'plan' })).pl.rows.find((r) => r.id === 'PLN-004').project.text).toBe(text);
  expect((await view({ screen: 'adjust' })).ad.rows.find((r) => r.id === 'ADJ-003').project.text).toBe(text);
  const tr = (await view({ screen: 'transfer' })).transfers;
  expect(tr.find((r) => r.id === 'TRF-015').project.text).toBe(text);
  expect(tr.find((r) => r.id === 'TRF-014').project).toBeUndefined();
});

test('versions compare the header and the lines', async () => {
  const { head, lines } = (await t.snap()).projects.find((p) => p.id === 'PRJ-002');
  await t.rpc('submit_project', {
    p_actor: 'manager-it',
    p_project: 'PRJ-002',
    p_head: J({ ...head, title: 'Second site' }),
    p_lines: J([{ ...lines[0], amt: 700000 }]),
  });
  const { vc } = await view({ role: 'approver', screen: 'project', pqId: 'PRJ-002' });
  expect(vc.reason).toBe('Title: Backup site → Second site');
  expect(vc.diff).toMatchObject([{ name: 'Backup site', tag: 'Changed', a: '800,000', b: '700,000', d: '−100,000' }]);
  expect(vc.rows[0].out).toBe('Waiting for the Approver');
});

test('restoring a version brings back the header and every line, transfers included', async () => {
  const sent = (await t.snap()).projects.find((p) => p.id === 'PRJ-001');
  await t.rpc('return_project', { p_actor: 'approver', p_project: 'PRJ-001', p_note: 'x' });
  await t.rpc('save_project', { p_actor: 'manager-mkt', p_project: 'PRJ-001', p_head: J({ title: 'New' }), p_lines: J([]) });
  const app = new App({ snapshot: await t.snap() });
  app.state = { ...app.state, role: 'manager-mkt', screen: 'project', pqId: 'PRJ-001', vcAsk: true };
  app.setState = (o) => (app.state = { ...app.state, ...(typeof o === 'function' ? o(app.state) : o) });
  app.renderVals().vc.restore();
  expect(app.state.projects.find((p) => p.id === 'PRJ-001')).toMatchObject({ head: sent.head, lines: sent.lines });
  app.dropDraft();
});

test('the project is a link only for roles that have the menu', async () => {
  await approve();
  const badge = async (role) => (await view({ role, screen: 'history', hTab: 'transfer' })).hi.tr.find((r) => r.id === 'TRF-015').project;
  for (const role of ['accounting', 'approver', 'manager-mkt']) expect(!!(await badge(role)).open).toBe(true);
  for (const role of ['viewer', 'owner']) expect(await badge(role)).toEqual({ text: 'PRJ-001 Year-end roadshow' });
});
