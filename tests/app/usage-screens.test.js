import { beforeAll, beforeEach, expect, mock, test } from 'bun:test';
import { freshDb } from '../db/helper.js';

// The view model of the real app on data from the real database functions.
const calls = [];
mock.module('../../src/server/actions.js', () => ({
  callDatabase: async (fn, args) => {
    calls.push([fn, args]);
    return { ok: false };
  },
}));

const acc = { p_actor: 'accounting' };
let t, App;
beforeAll(async () => {
  t = await freshDb();
  App = (await import('../../src/BudgetApp.jsx')).default;
}, 30000);
beforeEach(() => {
  calls.length = 0;
  return t.reset();
});

const view = async (state) => {
  const app = new App({ snapshot: await t.snap() });
  app.state = { ...app.state, role: 'accounting', ...state };
  return app.renderVals();
};
const history = async (state) => (await view({ screen: 'history', hn: 999, ...state })).hi;
const used = async (state) => (await history(state)).use; // one row for each request
const logged = async (state) => (await history({ hTab: 'log', ...state })).log; // one row for each action

test('the log shows and filters by provider and type', async () => {
  expect((await logged()).find((r) => r.id === 'RSV-2160')).toMatchObject({
    doc: 'Purchase Request · ProcureApp · pr_26_0422',
    note: 'Extra storage',
  });
  const travel = await logged({ hp: 'TravelApp' });
  expect(travel.length).toBeGreaterThan(0);
  expect(travel.every((r) => r.doc.startsWith('Travel Request · TravelApp'))).toBe(true);
  expect(await logged({ hty: 'Travel Request' })).toHaveLength(travel.length);
  expect((await logged({ hq: 'extra storage' })).map((r) => r.id)).toEqual(['RSV-2160']);
});

test('usage has one row for each request with the latest amounts, however often it changed', async () => {
  const change = (p_amount) =>
    t.rpc('update_reservation', { ...acc, p_reservation: 'RSV-2147', p_amount, p_provider: 'ProcureApp', p_note: 'to ' + p_amount });
  await change(50000);
  await change(40000);
  expect(await used({ hq: 'RSV-2147' })).toMatchObject([
    {
      id: 'RSV-2147',
      doc: 'Purchase Request · ProcureApp · pr_26_0391',
      who: 'Onanong Prommas',
      amt: '40,000',
      held: '40,000',
      note: 'to 40000',
    },
  ]);
  expect(await logged({ hq: 'RSV-2147' })).toHaveLength(3);
  expect(await used({ hq: 'RSV-2011' })).toMatchObject([{ amt: '180,000', held: '–', act: '172,000', st: 'SETTLED' }]);
  expect((await used({ he: 'PENDING_APPROVAL', hy: '2026' })).map((r) => r.id)).toEqual(['RSV-2160']);
  const travel = await used({ hp: 'TravelApp' });
  expect(travel.map((r) => r.id)).toEqual((await used({ hty: 'Travel Request' })).map((r) => r.id));
  expect(travel.length).toBeGreaterThan(0);
});

test('usage shows a manager only the budgets of the department', async () => {
  const ids = (await used({ role: 'manager-it' })).map((r) => r.id);
  expect(ids).toContain('RSV-2160');
  expect(ids).not.toContain('RSV-2136'); // marketing
});

test('provider and type do not filter transfers', async () => {
  const { hi } = await view({ screen: 'history', hTab: 'transfer', hp: 'TravelApp', hty: 'x' });
  expect([hi.tr.length > 0, hi.filtered]).toEqual([true, false]);
});

test('a reservation without a type shows no empty parts', async () => {
  await t.rpc('reserve_budget', {
    ...acc,
    p_requester: 'Pakorn Wattanakul',
    p_budget: 'bgt_m0a7x4jp',
    p_year: 2026,
    p_amount: 1,
    p_source_system: 'Old',
    p_source_ref: 'X-1',
  });
  for (const [row] of [await used({ hq: 'X-1' }), await logged({ hq: 'X-1' })]) expect([row.doc, row.note]).toEqual(['Old · X-1', '']);
  const { resv } = await view({ screen: 'detail', bid: 'bgt_m0a7x4jp', y: 2026, tab: 'reservations' });
  expect(resv[0]).toMatchObject({ type: '', memo: '' });
});

test('detail, approval and summary show the same source', async () => {
  const cloud = { bid: 'bgt_c4v8n1rt', y: 2026 };
  const v = await view({ screen: 'detail', tab: 'reservations', ...cloud });
  expect(v.resv.find((r) => r.id === 'RSV-2160')).toMatchObject({ type: 'Purchase Request', sys: 'ProcureApp', memo: 'Extra storage' });
  expect(v.ledger.find((e) => e.ref === 'RSV-2160').note).toBe('Extra storage');
  const { dr } = await view({ screen: 'approval', role: 'approver', openId: 'RSV-2160' });
  expect([dr.ref, dr.memo]).toEqual(['Purchase Request · ProcureApp · pr_26_0422 (RSV-2160)', 'Extra storage']);
  const { log } = (await view({ screen: 'summary', sy: '2026' })).su;
  expect(log.find((e) => e.id === 'RSV-2160')).toMatchObject({
    type: 'Purchase Request',
    prov: 'ProcureApp',
    pid: 'pr_26_0422',
    note: 'Extra storage',
  });
  expect(log.find((e) => e.id === 'FY2026')).toMatchObject({ doc: '', type: '', prov: '', pid: '', note: '' });
});

test('an approval sends the amount that was on the screen', async () => {
  const { dr } = await view({ screen: 'approval', role: 'approver', openId: 'RSV-2160' });
  await dr.ok();
  expect(calls[0]).toMatchObject(['approve_over_budget', { p_reservation: 'RSV-2160', p_expected: 60000 }]);
});
