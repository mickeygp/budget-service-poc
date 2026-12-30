import { beforeAll, beforeEach, expect, mock, test } from 'bun:test';
import { freshDb } from '../db/helper.js';
import { today } from '../../src/replay.js';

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
const settle = async (state) => (await view({ screen: 'settle', ...state })).st;
const sent = async (run) => {
  run();
  await Bun.sleep(0);
  return calls.at(-1);
};
const match = (p_invoice) =>
  t.rpc('match_invoice', {
    ...acc,
    p_invoice,
    p_parts: [{ r: 'RSV-2129', amt: 100000, held: null }],
  });

test('Accounting works in Settle, the Viewer reads it, others do not see it', async () => {
  for (const [role, sees, acts] of [
    ['accounting', true, true],
    ['viewer', true, false],
    ['approver', false],
    ['owner', false],
    ['manager-it', false],
  ]) {
    const v = await view({ role, screen: 'settle', stId: 'ACT-002' });
    expect([role, v.is.settle, v.nav.some((n) => n.label === 'Settle')]).toEqual([role, sees, sees]);
    if (sees) expect([v.st.canAct, !!v.st.pick]).toEqual([acts, acts]);
  }
});

test('an invoice is offered only open reservations of its company and source, the same reference first', async () => {
  const { pick } = await settle({ stId: 'ACT-002' });
  expect(pick.list.map((r) => r.id).sort()).toEqual(
    ['RSV-2129', 'RSV-2136', 'RSV-2139', 'RSV-2144', 'RSV-2151', 'RSV-2153', 'RSV-2156', 'RSV-2158'].sort(),
  );
  expect([pick.off, pick.list.some((r) => r.on)]).toEqual([true, false]);
  expect((await settle({ stId: 'ACT-005' })).pick.list[0]).toMatchObject({
    id: 'RSV-2144',
    hint: true,
    on: false,
  });
  expect((await settle({ stId: 'ACT-004' })).pick.list.map((r) => r.id)).toEqual(['RSV-2148']);
  expect((await settle({ stId: 'ACT-002', stQ: 'PR_26_0350' })).pick.list.map((r) => r.id)).toEqual(['RSV-2129']);
});

test('the match says what stays reserved and sends what was on the screen', async () => {
  const { pick } = await settle({ stId: 'ACT-002', stP: { 'RSV-2129': 100000 } });
  expect(pick.msg).toBe('100,000 will be used. 100,000 stays reserved until ProcureApp closes the request.');
  expect(await sent(pick.go)).toEqual([
    'match_invoice',
    {
      p_actor: 'accounting',
      p_invoice: 'ACT-002',
      p_parts: [{ r: 'RSV-2129', amt: 100000, held: 200000 }],
    },
  ]);
  const high = (await settle({ stId: 'ACT-005', stP: { 'RSV-2144': 42000 } })).pick;
  expect([high.bad, high.off]).toEqual([true, true]);
});

test('undo needs a reason, says when the request opens again, and is gone in a closed year', async () => {
  await match('ACT-002');
  const at = (o) => settle({ stTab: 'matched', stId: 'ACT-002', ...o });
  expect((await at()).undo).toMatchObject({
    off: true,
    msg: '100,000 goes back to reserved on RSV-2129.',
  });
  expect(await sent((await at({ stWhy: ' Wrong ' })).undo.go)).toMatchObject([
    'unmatch_invoice',
    { p_invoice: 'ACT-002', p_reason: 'Wrong' },
  ]);
  await t.rpc('release_reservation', { ...acc, p_reservation: 'RSV-2129' });
  expect((await at()).undo.msg).toContain('reserves the 100,000 it returned');
  for (const p_status of ['CLOSING', 'CLOSED'])
    await t.rpc('set_year_status', {
      ...acc,
      p_year: 2026,
      p_status,
      p_ack: true,
    });
  expect((await at()).rows.every((r) => r.act === null)).toBe(true);
});

test('used and still reserved show in history, detail and Try a budget', async () => {
  await match('ACT-002');
  const [row] = (await view({ screen: 'history', hq: 'RSV-2129' })).hi.use;
  expect(row).toMatchObject({
    amt: '200,000',
    held: '100,000',
    act: '100,000',
    st: 'HELD',
  });
  const { resv } = await view({
    screen: 'detail',
    bid: 'bgt_c4v8n1rt',
    y: 2026,
    tab: 'reservations',
  });
  expect(resv.find((r) => r.id === 'RSV-2129')).toMatchObject({
    act: '100,000',
    note: '100,000 still reserved',
  });
  const { us } = await view({
    screen: 'use',
    uWho: 'Teerapat Sukjai',
    y: 2026,
    eId: 'RSV-2129',
    eAmt: 90000,
  });
  expect(us.rows.find((r) => r.id === 'RSV-2129').end).toBe('Close');
  expect(us.rows.find((r) => r.id === 'RSV-2151').end).toBe('Release');
  expect([us.eOff, us.eMsg]).toEqual([true, 'Invoices already used 100,000, so the total cannot be lower']);
});

test('the log shows an undo as a negative amount and the summary follows the ledger', async () => {
  await match('ACT-002');
  await t.rpc('unmatch_invoice', {
    ...acc,
    p_invoice: 'ACT-002',
    p_reason: 'Wrong',
  });
  const { log } = (await view({ screen: 'history', hTab: 'log', hq: 'RSV-2129' })).hi;
  expect(log.map((r) => [r.ev, r.amt])).toEqual([
    ['Used', '−100,000'],
    ['Used', '100,000'],
    ['Reserved', '−200,000'],
  ]);
});

test('Accounting sends a test invoice, an owner cannot', async () => {
  const { us } = await view({ screen: 'use', iv: { amt: 500 } });
  expect(await sent(us.inv.go)).toEqual([
    'receive_invoice',
    {
      p_actor: 'accounting',
      p_provider: 'D365BC',
      p_company: 'Company A',
      p_external_id: 'test_inv-test-001',
      p_number: 'INV-TEST-001',
      p_vendor: 'Vendor X',
      p_date: today(),
      p_amount: 500,
      p_reference: '',
    },
  ]);
  expect((await view({ screen: 'use', role: 'owner' })).us.inv).toBe(false);
});

test('Fiscal year warns about invoices that wait', async () => {
  expect((await view({ screen: 'fiscal', y: 2026 })).fx.invs.text).toStartWith('4 invoices are not matched yet');
  expect((await view({ screen: 'fiscal', y: 2025 })).fx.invs).toBe(null);
});

test('an invoice for an order suggests a part for each reservation, and the parts must add up', async () => {
  const p = { p_actor: 'procurement' };
  await t.rpc('issue_purchase_order', {
    ...p,
    p_lines: [
      { l: 'PR-0366-1', qty: 5, price: 30000 },
      { l: 'PR-0402-1', qty: 10, price: 6500 },
    ],
  });
  await t.rpc('receive_invoice', {
    ...acc,
    p_provider: 'D365BC',
    p_company: 'Company A',
    p_external_id: 'x',
    p_number: 'X',
    p_vendor: 'Vendor A',
    p_date: '2026-12-30',
    p_amount: 215000,
    p_reference: 'po-0001',
  });
  const stId = (await t.snap()).invs.at(-1).id,
    { pick } = await settle({ stId });
  expect(pick.list.filter((r) => r.on).map((r) => [r.id, r.amt])).toEqual([
    ['RSV-2136', '150,000'],
    ['RSV-2151', '65,000'],
  ]);
  expect(pick.off).toBe(false);
  expect((await sent(pick.go))[1].p_parts).toEqual([
    { r: 'RSV-2136', amt: 150000, held: 150000 },
    { r: 'RSV-2151', amt: 65000, held: 70000 },
  ]);
  const less = (await settle({ stId, stP: { 'RSV-2136': 150000 } })).pick;
  expect([less.off, less.msg]).toEqual([true, '65,000 of the invoice is not placed yet']);
});
