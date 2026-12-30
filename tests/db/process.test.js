import { afterEach, beforeAll, beforeEach, expect, test } from 'bun:test';
import { freshDb } from './helper.js';

const EVENT = 'bgt_h6q3w0vn'; // Company A, D365BC, 113,700 available, Pakorn
const LAUNCH = 'bgt_2tr9e5cd'; // Company A, D365BC, 199,000 available, Pakorn
const [MKT, IT] = ['PR-0366-1', 'PR-0402-1']; // approved: 5 x 30,000 on RSV-2136, 10 x 7,000 on RSV-2151, both Vendor A
const buyer = { p_actor: 'procurement' };

let t;
beforeAll(async () => {
  t = await freshDb();
}, 30000);
beforeEach(() => t.reset());

// After every test the ledger and the reservations must tell the same story.
afterEach(async () => {
  const s = await t.snap();
  for (const b of s.budgets) {
    const bal = await t.bal(b.id, 2026),
      sum = (f) => s.resv.filter((r) => r.b === b.id && r.y === 2026).reduce((a, r) => a + (f(r) || 0), 0);
    expect([b.name, bal.reserved, bal.consumed]).toEqual([b.name, sum((r) => r.held), sum((r) => r.act)]);
  }
});

const line = (o = {}) => ({ item: 'Banner', qty: 4, price: 10000, b: EVENT, ...o });
const request = (o = {}) => ({
  p_actor: 'owner',
  p_title: 'Event',
  p_vendor: 'Vendor A',
  p_year: 2026,
  p_needed: '2027-01-15',
  p_note: null,
  p_lines: [line()],
  ...o,
});
const submit = async (o) => (await t.rpc('submit_purchase_request', request(o))).id;
const approve = (p_request) => t.rpc('approve_purchase_request', { p_actor: 'manager-mkt', p_request, p_note: null });
const issue = async (...p_lines) => (await t.rpc('issue_purchase_order', { ...buyer, p_lines })).id;
const send = (p_order) => t.rpc('send_purchase_order', { ...buyer, p_order });
const receive = (p_order, ...qtys) =>
  t.rpc('receive_goods', { ...buyer, p_order, p_note: null, p_lines: qtys.map((qty, i) => ({ l: `${p_order}-${i + 1}`, qty })) });
const close = (p_order, p_note = null) => t.rpc('close_purchase_order', { ...buyer, p_order, p_note });
const resvOf = async (id) => (await t.snap()).resv.find((r) => r.ref === id);
const pay = async (p_number, ...parts) => {
  const { id } = await t.rpc('receive_invoice', {
    p_actor: 'accounting',
    p_provider: 'D365BC',
    p_company: 'Company A',
    p_external_id: p_number,
    p_number,
    p_vendor: 'Vendor A',
    p_date: '2026-12-30',
    p_amount: parts.reduce((a, [, amt]) => a + amt, 0),
    p_reference: null,
  });
  const p_parts = await Promise.all(parts.map(async ([l, amt]) => ({ r: (await resvOf(l)).id, amt, held: null })));
  await t.rpc('match_invoice', { p_actor: 'accounting', p_invoice: id, p_parts });
  return id;
};
const refused = async (fn, a, code) => {
  const before = await t.snap();
  expect([fn, await t.code(fn, a)]).toEqual([fn, code]);
  expect(await t.snap()).toEqual(before);
};

test('from request to close: the budget holds the request until the order is closed', async () => {
  const pr = await submit();
  expect(pr).toBe('PR-0403');
  const l = pr + '-1';
  expect(await resvOf(l)).toMatchObject({ st: 'HELD', held: 40000, mgd: true, sys: 'ProcureApp', by: 'Pakorn Wattanakul' });
  await approve(pr);
  const po = await issue({ l, qty: 4, price: 9500 });
  expect(await resvOf(l)).toMatchObject({ held: 40000, refs: [{ ref: po, amt: 38000 }] });
  await send(po);
  expect(await receive(po, 4)).toEqual({ id: 'GR-0001', full: true });
  await pay('I1', [l, 20000]);
  await refused('close_purchase_order', { ...buyer, p_order: po, p_note: '' }, 'INVALID'); // 18,000 not invoiced
  await pay('I2', [l, 18000]);
  expect(await resvOf(l)).toMatchObject({ st: 'HELD', held: 2000, act: 38000 });
  expect(await close(po)).toEqual({ id: po, returned: 2000 });
  expect(await resvOf(l)).toMatchObject({ st: 'SETTLED', held: 0, act: 38000 });
  expect((await t.bal(EVENT, 2026)).available).toBe(113700 - 38000);
});

test('every line is reserved or none is', async () => {
  const bad = (p_lines, code, o) => refused('submit_purchase_request', request({ p_lines, ...o }), code);
  await bad([line(), line({ b: 'bgt_c4v8n1rt' })], 'NOT_FOUND'); // not a budget of this person
  await bad([line(), line({ qty: 1.5 })], 'INVALID');
  await bad([line({ qty: 0 })], 'INVALID');
  await bad([line({ qty: '4' })], 'INVALID');
  await bad([line({ price: -1 })], 'INVALID');
  await bad([line({ item: ' ' })], 'INVALID');
  await bad([], 'INVALID');
  await bad([line()], 'INVALID', { p_vendor: '' });
  await bad([line()], 'YEAR_NOT_OPEN', { p_year: 2025 });
  for (const p_actor of ['accounting', 'manager-mkt', 'procurement', 'viewer', 'approver']) await bad([line()], 'FORBIDDEN', { p_actor });
  const pr = await submit({ p_lines: [line({ b: LAUNCH }), line({ item: 'Travel' })] });
  const [saved] = (await t.snap()).prs;
  expect(saved.lines.map((l) => [l.id, l.item, l.b])).toEqual([[pr + '-1', 'Banner', LAUNCH], [pr + '-2', 'Travel', EVENT]]); // prettier-ignore
  for (const l of saved.lines) expect(await resvOf(l.id)).toMatchObject({ id: l.r, b: l.b });
});

test('only the manager of the department decides, and rejecting returns everything', async () => {
  const pr = await submit({ p_lines: [line(), line({ b: LAUNCH, qty: 30 })] }); // the second is over the budget
  const p = { p_request: pr, p_note: 'No' };
  for (const p_actor of ['manager-it', 'owner', 'approver', 'procurement', 'accounting'])
    await refused('approve_purchase_request', { ...p, p_actor }, 'FORBIDDEN');
  await refused('reject_purchase_request', { ...p, p_actor: 'manager-mkt', p_note: ' ' }, 'INVALID');
  await t.rpc('reject_purchase_request', { ...p, p_actor: 'manager-mkt' });
  expect([(await resvOf(pr + '-1')).st, (await resvOf(pr + '-2')).st]).toEqual(['RELEASED', 'RELEASED']);
  expect((await t.bal(EVENT, 2026)).available).toBe(113700);
  await refused('approve_purchase_request', { ...p, p_actor: 'manager-mkt' }, 'WRONG_STATUS');
});

test('a line goes to an order only when it is approved and fully reserved', async () => {
  const pr = await submit({ p_lines: [line({ b: LAUNCH, qty: 30 })] }); // 300,000 of 199,000
  const p = { ...buyer, p_lines: [{ l: pr + '-1', qty: 1, price: 10000 }] };
  await refused('issue_purchase_order', p, 'WRONG_STATUS');
  await approve(pr);
  await refused('issue_purchase_order', p, 'WRONG_STATUS');
  const r = await resvOf(pr + '-1');
  await t.rpc('approve_over_budget', {
    p_actor: 'approver',
    p_reservation: r.id,
    p_note: '',
    p_expected: r.over,
    p_expected_amount: r.amt,
  });
  expect((await t.rpc('issue_purchase_order', p)).id).toMatch(/^PO-\d{4}$/);
});

test('an order cannot go over the request or mix vendors and sources', async () => {
  const bad = (p_lines, code = 'INVALID', o = buyer) => refused('issue_purchase_order', { ...o, p_lines }, code);
  await bad([{ l: MKT, qty: 6, price: 30000 }]);
  await bad([{ l: MKT, qty: 5, price: 30001 }]);
  await bad([{ l: MKT, qty: 1, price: 1 }, { l: MKT, qty: 1, price: 1 }]); // prettier-ignore
  await bad([{ l: 'PR-1-1', qty: 1, price: 1 }], 'NOT_FOUND');
  await bad([{ l: MKT, qty: 1, price: 1 }], 'FORBIDDEN', { p_actor: 'accounting' });
  const other = await submit({ p_vendor: 'Vendor B' });
  await approve(other);
  await bad([{ l: MKT, qty: 1, price: 1 }, { l: other + '-1', qty: 1, price: 1 }]); // prettier-ignore
});

test('one order for two requests and one invoice for both', async () => {
  const po = await issue({ l: MKT, qty: 5, price: 30000 }, { l: IT, qty: 10, price: 6500 });
  await send(po);
  await receive(po, 5, 10);
  await pay('I1', [MKT, 150000], [IT, 65000]);
  expect(await close(po)).toEqual({ id: po, returned: 5000 });
  expect([(await resvOf(MKT)).st, (await resvOf(IT)).st]).toEqual(['SETTLED', 'SETTLED']);
});

test('a line on two orders returns its budget when the last one closes', async () => {
  const a = await issue({ l: MKT, qty: 2, price: 29000 }),
    b = await issue({ l: MKT, qty: 3, price: 30000 });
  await refused('issue_purchase_order', { ...buyer, p_lines: [{ l: MKT, qty: 1, price: 1 }] }, 'INVALID');
  for (const [po, n] of [[a, 2], [b, 3]]) { await send(po); await receive(po, n); } // prettier-ignore
  await pay('I1', [MKT, 148000]);
  expect((await close(a)).returned).toBe(0);
  expect(await resvOf(MKT)).toMatchObject({ st: 'HELD', held: 2000 });
  expect((await close(b)).returned).toBe(2000);
});

test('cancel returns the lines to order and keeps the reservation', async () => {
  const po = await issue({ l: MKT, qty: 5, price: 30000 });
  await refused('cancel_purchase_order', { ...buyer, p_order: po, p_note: '' }, 'INVALID');
  await t.rpc('cancel_purchase_order', { ...buyer, p_order: po, p_note: 'Wrong price' });
  const r = await resvOf(MKT);
  expect([r.st, r.held, r.refs]).toEqual(['HELD', 150000, undefined]);
  const again = await issue({ l: MKT, qty: 5, price: 30000 });
  await send(again);
  await receive(again, 1);
  await refused('cancel_purchase_order', { ...buyer, p_order: again, p_note: 'x' }, 'WRONG_STATUS');
});

test('receiving: only after sending, never too much, and an owner only their own lines', async () => {
  const po = await issue({ l: MKT, qty: 5, price: 30000 }, { l: IT, qty: 10, price: 7000 });
  const p = (l, qty, p_actor = 'owner') => ({ p_actor, p_order: po, p_note: null, p_lines: [{ l: `${po}-${l}`, qty }] });
  await refused('receive_goods', p(1, 1), 'WRONG_STATUS');
  await send(po);
  await refused('receive_goods', p(2, 1), 'FORBIDDEN');
  await refused('receive_goods', p(1, 6), 'INVALID');
  await refused('receive_goods', { ...p(1, 3), p_lines: [{ l: po + '-1', qty: 3 }, { l: po + '-1', qty: 3 }] }, 'INVALID'); // prettier-ignore
  await refused('receive_goods', p(1, 1, 'viewer'), 'FORBIDDEN');
  expect((await t.rpc('receive_goods', p(1, 5))).full).toBe(false);
  await refused('receive_goods', p(1, 1), 'INVALID');
  expect((await t.rpc('receive_goods', p(2, 10, 'procurement'))).full).toBe(true);
});

test('closing early needs a reason and does not bring the rest back to order', async () => {
  const po = await issue({ l: MKT, qty: 5, price: 30000 });
  await send(po);
  await receive(po, 2);
  await pay('I1', [MKT, 60000]);
  await refused('close_purchase_order', { ...buyer, p_order: po, p_note: null }, 'INVALID');
  expect((await close(po, 'Out of stock')).returned).toBe(90000);
  await refused('issue_purchase_order', { ...buyer, p_lines: [{ l: MKT, qty: 1, price: 1 }] }, 'WRONG_STATUS');
});

test('an undone match opens the request again, and Procurement can return the budget again', async () => {
  const po = await issue({ l: MKT, qty: 5, price: 29000 });
  await send(po);
  await receive(po, 5);
  const inv = await pay('I1', [MKT, 145000]);
  await close(po);
  const p = { ...buyer, p_line: MKT, p_note: 'Finished' };
  await refused('drop_purchase_line', p, 'WRONG_STATUS');
  await t.rpc('unmatch_invoice', { p_actor: 'accounting', p_invoice: inv, p_reason: 'Wrong' });
  expect(await resvOf(MKT)).toMatchObject({ st: 'HELD', held: 150000 });
  expect(await t.rpc('drop_purchase_line', p)).toEqual({ id: MKT, dropped: 0, returned: 150000 });
});

test('cancelling the rest of a line returns the budget once its orders are closed', async () => {
  expect(await t.rpc('drop_purchase_line', { ...buyer, p_line: IT, p_note: 'Not needed' })).toEqual({
    id: IT,
    dropped: 10,
    returned: 70000,
  });
  const po = await issue({ l: MKT, qty: 2, price: 30000 });
  expect((await t.rpc('drop_purchase_line', { ...buyer, p_line: MKT, p_note: 'Enough' })).returned).toBe(0);
  await send(po);
  await receive(po, 2);
  await pay('I1', [MKT, 60000]);
  expect((await close(po)).returned).toBe(90000);
});

test('nobody else changes a reservation that procureApp manages', async () => {
  for (const p_actor of ['accounting', 'owner']) {
    await refused('release_reservation', { p_actor, p_reservation: 'RSV-2136' }, 'FORBIDDEN');
    await refused('update_reservation', { p_actor, p_reservation: 'RSV-2136', p_amount: 1 }, 'FORBIDDEN');
  }
});
