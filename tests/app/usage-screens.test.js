import { beforeAll, beforeEach, expect, mock, test } from 'bun:test';
import { freshDb } from '../db/helper.js';
import { sourceError } from '../../src/sources.js';

// The view model of the real app on data from the real database functions.
const calls = [];
let answer = { ok: false };
mock.module('../../src/server/actions.js', () => ({
  callDatabase: async (fn, args) => {
    calls.push([fn, args]);
    return answer;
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
  answer = { ok: false };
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
  expect(calls[0]).toMatchObject(['approve_over_budget', { p_reservation: 'RSV-2160', p_expected: 60000, p_expected_amount: 180000 }]);
});

/* ---------- try a budget ---------- */

const ONANONG = { screen: 'use', uWho: 'Onanong Prommas', y: 2026 }; // RSV-2147: 60,000 held of a Peak budget
const sent = async (run) => {
  run();
  await Bun.sleep(0);
  return calls[0];
};

test('reserve sends the provider, the type and the note', async () => {
  const { us } = await view({ ...ONANONG, uAmt: 1000, uRef: 'pr_9', uNote: ' Urgent ' });
  expect(await sent(us.go)).toMatchObject([
    'reserve_budget',
    { p_source_system: 'ProcureApp', p_source_ref: 'pr_9', p_type: 'Purchase Request', p_note: 'Urgent' },
  ]);
});

test('only an unfinished reservation in a year that is not closed can be updated', async () => {
  const canE = async (uWho, y = 2026) => Object.fromEntries((await view({ screen: 'use', uWho, y })).us.rows.map((r) => [r.id, r.canE]));
  expect(await canE('Teerapat Sukjai')).toMatchObject({ 'RSV-2160': true, 'RSV-2129': true, 'RSV-2015': false });
  await t.rpc('release_reservation', { ...acc, p_reservation: 'RSV-2129' });
  const year = (p_status) => t.rpc('set_year_status', { ...acc, p_year: 2026, p_status, p_ack: true });
  await year('CLOSING');
  expect(await canE('Teerapat Sukjai')).toMatchObject({ 'RSV-2160': true, 'RSV-2129': false });
  await year('CLOSED');
  expect(await canE('Teerapat Sukjai')).toMatchObject({ 'RSV-2160': false });
});

test('update sends the new total and says what will happen', async () => {
  const at = async (eAmt, o = {}) => (await view({ ...ONANONG, eId: 'RSV-2147', eAmt, ...o })).us;
  const av = (await t.bal('bgt_7k2m9qxa', 2026)).available;
  const fmt = (n) => n.toLocaleString('en-US');
  expect((await at(60500)).eMsg).toBe('500 more will be held');
  expect((await at(59500)).eMsg).toBe('500 will be returned');
  expect((await at(60000 + av + 200)).eMsg).toBe(fmt(av) + ' more will be held, 200 goes to the approver');
  const same = await at(60000);
  expect([same.eMsg, same.eOff]).toEqual(['The amount stays the same', true]);
  expect((await at(60000, { eNote: 'x' })).eOff).toBe(false);
  expect(await sent((await at(60500, { eNote: 'More seats' })).eGo)).toMatchObject([
    'update_reservation',
    { p_reservation: 'RSV-2147', p_amount: 60500, p_provider: 'ProcureApp', p_note: 'More seats' },
  ]);
  await t.rpc('set_year_status', { ...acc, p_year: 2026, p_status: 'CLOSING', p_ack: true });
  const closing = await at(60500);
  expect([closing.eMsg, closing.eOff]).toEqual(['2026 is CLOSING, so the amount can only go down', true]);
  expect((await at(100)).eOff).toBe(false);
});

test('an update of a waiting reservation takes away what waits first', async () => {
  const at = async (eAmt) => (await view({ screen: 'use', uWho: 'Teerapat Sukjai', y: 2026, eId: 'RSV-2160', eAmt })).us.eMsg;
  expect(await at(170000)).toBe('10,000 less waits for approval');
  expect(await at(100000)).toBe('60,000 less waits for approval, 20,000 will be returned');
});

test('settle names the G/L source of the budget, release the provider or nobody', async () => {
  const { us } = await view({ ...ONANONG, sId: 'RSV-2147', sAmt: 100 });
  expect(await sent(us.sGo)).toMatchObject(['settle_reservation', { p_provider: 'Peak' }]);
  calls.length = 0;
  expect(await sent(us.rows.find((r) => r.id === 'RSV-2147').rel)).toMatchObject(['release_reservation', { p_provider: 'ProcureApp' }]);
  calls.length = 0;
  const { fx } = await view({ screen: 'fiscal', y: 2026 });
  const [, args] = await sent(fx.list.find((r) => r.id === 'RSV-2147').rel);
  expect(args.p_provider).toBeUndefined();
});

test('rows from before the providers existed can still be updated and released', async () => {
  const { id } = await t.rpc('reserve_budget', {
    ...acc,
    p_requester: 'Onanong Prommas',
    p_budget: 'bgt_7k2m9qxa',
    p_year: 2026,
    p_amount: 100,
    p_source_system: 'Purchase Request',
    p_source_ref: 'PR-OLD',
  });
  const { us } = await view({ ...ONANONG, eId: id, eAmt: 90 });
  for (const run of [us.eGo, us.rows.find((r) => r.id === id).rel]) {
    calls.length = 0;
    expect(sourceError(...(await sent(run)))).toBe('');
  }
});

test('the approver is told when the request is gone, and when its amount changed', async () => {
  const decide = async () => {
    const app = new App({ snapshot: await t.snap() });
    app.state = { ...app.state, role: 'approver', screen: 'approval', openId: 'RSV-2160' };
    app.setState = (o) => Object.assign(app.state, typeof o === 'function' ? o(app.state) : o);
    const { dr } = app.renderVals();
    await t.rpc('update_reservation', { ...acc, p_reservation: 'RSV-2160', p_amount: amount });
    answer = { ok: false, message: 'No', snapshot: await t.snap() };
    await dr.ok();
    return app;
  };
  let amount = 200000;
  let app = await decide();
  expect([app.state.dErr, app.renderVals().dr.show]).toEqual(['No', true]);
  amount = 100000; // nothing waits any more
  app = await decide();
  expect([app.state.toast, app.state.openId, app.renderVals().dr.show]).toEqual(['No', '', false]);
});
