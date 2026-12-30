import { afterEach, beforeAll, beforeEach, expect, test } from 'bun:test';
import { freshDb } from './helper.js';

const CLOUD = 'bgt_c4v8n1rt'; // Company A, D365BC
const PR = 'RSV-2129'; // 200,000 held of it
const OVER = 'RSV-2160'; // 120,000 held of it, 60,000 waiting for approval
const [FIRST, LAST, OTHER, HIGH] = ['ACT-002', 'ACT-003', 'ACT-004', 'ACT-005']; // 100,000, 95,000, Company B Peak, 42,000
const acc = { p_actor: 'accounting' };

let t;
beforeAll(async () => {
  t = await freshDb();
}, 30000);
beforeEach(() => t.reset());

// After every test: the ledger, the reservations and the invoices must tell the same story.
afterEach(async () => {
  const s = await t.snap();
  for (const b of s.budgets)
    for (const y of Object.keys(s.years).map(Number)) {
      const mine = s.resv.filter((r) => r.b === b.id && r.y === y),
        bal = await t.bal(b.id, y);
      const sum = (f) => mine.reduce((a, r) => a + (f(r) || 0), 0);
      expect([b.name, y, bal.reserved, bal.consumed]).toEqual([b.name, y, sum((r) => r.held), sum((r) => r.act)]);
    }
  for (const r of s.resv) if (['HELD', 'PENDING_APPROVAL'].includes(r.st)) expect(r.amt).toBe(r.held + r.over + (r.act || 0));
});

const resv = async (id = PR) => (await t.snap()).resv.find((r) => r.id === id);
const invoice = async (id) => (await t.snap()).invs.find((i) => i.id === id);
// The whole invoice on one reservation.
const parts = async (p_invoice, r = PR, held = null) => ({
  p_invoice,
  p_parts: [{ r, amt: (await invoice(p_invoice))?.amt ?? 1, held }],
});
const match = async (p_invoice, p_reservation = PR, p_expected = null) =>
  t.rpc('match_invoice', { ...acc, ...(await parts(p_invoice, p_reservation, p_expected)) });
const undo = (p_invoice, p_reason = 'Wrong request') => t.rpc('unmatch_invoice', { ...acc, p_invoice, p_reason });
const close = (p_reservation = PR) =>
  t.rpc('release_reservation', {
    ...acc,
    p_reservation,
    p_provider: 'ProcureApp',
  });
const year = (p_status) => t.rpc('set_year_status', { ...acc, p_year: 2026, p_status, p_ack: true });
const available = async () => (await t.bal(CLOUD, 2026)).available;
const refused = async (fn, a, code) => {
  const before = await t.snap();
  expect([fn, await t.code(fn, { ...acc, ...a })]).toEqual([fn, code]);
  expect(await t.snap()).toEqual(before);
};
const sent = (o = {}) => ({
  ...acc,
  p_provider: 'D365BC',
  p_company: 'Company A',
  p_external_id: 'bc_1',
  p_number: 'INV-1',
  p_vendor: 'Vendor X',
  p_date: '2026-12-29',
  p_amount: 100.5,
  p_reference: null,
  ...o,
});

test('two invoices use the request, and the rest returns only when the provider closes it', async () => {
  const start = await available();
  expect(await match(FIRST)).toEqual({
    id: FIRST,
    parts: [{ r: PR, used: 100000, held: 100000 }],
  });
  expect(await resv()).toMatchObject({
    st: 'HELD',
    amt: 200000,
    held: 100000,
    act: 100000,
  });
  await match(LAST, PR, 100000);
  expect(await resv()).toMatchObject({ st: 'HELD', held: 5000, act: 195000 });
  expect(await available()).toBe(start);
  expect(await close()).toEqual({ id: PR, released: 5000, status: 'SETTLED' });
  expect(await resv()).toMatchObject({
    st: 'SETTLED',
    amt: 200000,
    held: 0,
    act: 195000,
  });
  expect(await available()).toBe(start + 5000);
  const log = (await t.snap()).ledger.filter((e) => e.ref === PR).map((e) => [e.t, e.amt, e.by, e.note]);
  expect(log.slice(1)).toEqual([
    ['CONSUME', 100000, 'D365BC', 'Invoice INV-2201'],
    ['CONSUME', 95000, 'D365BC', 'Invoice INV-2264'],
    ['RELEASE', 5000, 'ProcureApp', undefined],
  ]);
  expect(await invoice(FIRST)).toMatchObject({ m: [{ r: PR, amt: 100000 }], by: 'Natcha Srisuk' });
});

test('an invoice arrives once and moves no money', async () => {
  const before = await t.bal(CLOUD, 2026);
  const a = await t.rpc('receive_invoice', sent());
  expect(await invoice(a.id)).toEqual({
    id: a.id,
    co: 'Company A',
    sys: 'D365BC',
    ext: 'bc_1',
    no: 'INV-1',
    vendor: 'Vendor X',
    on: '2026-12-29',
    amt: 100.5,
  });
  expect(await t.rpc('receive_invoice', sent())).toEqual({
    id: a.id,
    duplicate: true,
  });
  await refused('receive_invoice', sent({ p_amount: 101 }), 'CONFLICT');
  // The same ID in another company or ERP is another invoice.
  expect((await t.rpc('receive_invoice', sent({ p_company: 'Company B' }))).duplicate).toBe(false);
  expect((await t.rpc('receive_invoice', sent({ p_provider: 'Peak' }))).duplicate).toBe(false);
  expect(await t.bal(CLOUD, 2026)).toEqual(before);
});

test('an incomplete invoice is refused', async () => {
  for (const o of [
    { p_company: 'x' },
    { p_date: null },
    { p_amount: 0 },
    { p_amount: 1.001 },
    { p_number: ' ' },
    { p_vendor: '' },
    { p_external_id: '' },
  ])
    await refused('receive_invoice', sent(o), 'INVALID');
});

test('a match that does not fit changes nothing', async () => {
  await refused('match_invoice', await parts(HIGH, 'RSV-2144'), 'INVALID'); // more than is reserved
  await refused('match_invoice', await parts(OTHER), 'INVALID'); // another company
  const { id } = await t.rpc('receive_invoice', sent({ p_provider: 'Peak' }));
  await refused('match_invoice', await parts(id), 'INVALID'); // same company, another G/L source
  await refused('match_invoice', await parts(FIRST, OVER), 'WRONG_STATUS');
  await refused('match_invoice', await parts(FIRST, 'RSV-2015'), 'WRONG_STATUS'); // settled
  await refused('match_invoice', await parts(FIRST, PR, 199999), 'STALE');
  await refused('match_invoice', await parts('ACT-0'), 'NOT_FOUND');
  await refused('match_invoice', await parts(FIRST, 'RSV-0'), 'NOT_FOUND');
  await match(FIRST);
  await refused('match_invoice', await parts(FIRST), 'WRONG_STATUS'); // twice
});

test('only Accounting handles invoices', async () => {
  await match(FIRST);
  for (const p_actor of ['owner', 'viewer', 'approver', 'manager-it']) {
    await refused('receive_invoice', sent({ p_actor }), 'FORBIDDEN');
    await refused('match_invoice', { ...(await parts(LAST)), p_actor }, 'FORBIDDEN');
    await refused('unmatch_invoice', { p_actor, p_invoice: FIRST, p_reason: 'x' }, 'FORBIDDEN');
  }
});

test('undo on an open request reserves the amount again', async () => {
  const before = [await resv(), await t.bal(CLOUD, 2026)];
  await match(FIRST);
  await undo(FIRST);
  expect([await resv(), await t.bal(CLOUD, 2026)]).toEqual(before);
  expect(await invoice(FIRST)).not.toHaveProperty('m');
  expect((await t.snap()).ledger.at(-1)).toMatchObject({
    t: 'CONSUME',
    amt: -100000,
    by: 'Natcha Srisuk',
    note: 'Undo invoice INV-2201: Wrong request',
  });
  await refused('unmatch_invoice', { p_invoice: FIRST, p_reason: 'x' }, 'WRONG_STATUS');
  await match(FIRST); // and it can be matched again
});

test('undo opens a closed request with what it returned', async () => {
  await match(FIRST);
  await match(LAST);
  await close();
  await refused('unmatch_invoice', { p_invoice: LAST, p_reason: '' }, 'INVALID');
  await undo(LAST);
  expect(await resv()).toMatchObject({
    st: 'HELD',
    amt: 200000,
    held: 100000,
    act: 100000,
  });
});

test('undo is refused when the returned money is used', async () => {
  await match(FIRST);
  await close();
  await t.rpc('approve_over_budget', {
    p_actor: 'approver',
    p_reservation: OVER,
    p_note: '',
  });
  await t.rpc('update_reservation', {
    ...acc,
    p_reservation: OVER,
    p_amount: 230000,
  });
  await refused('unmatch_invoice', { p_invoice: FIRST, p_reason: 'x' }, 'INSUFFICIENT');
});

test('CLOSING takes matches and undo, CLOSED does not', async () => {
  await year('CLOSING');
  await match(FIRST);
  await undo(FIRST);
  await match(FIRST);
  await year('CLOSED');
  await refused('match_invoice', await parts(LAST), 'YEAR_NOT_OPEN');
  await refused('unmatch_invoice', { p_invoice: FIRST, p_reason: 'x' }, 'YEAR_NOT_OPEN');
});

test('the total can change after an invoice, but not below what was used', async () => {
  const update = (p_amount) => t.rpc('update_reservation', { ...acc, p_reservation: PR, p_amount });
  await match(FIRST);
  await refused('update_reservation', { p_reservation: PR, p_amount: 99999 }, 'INVALID');
  expect(await update(150000)).toEqual({ id: PR, held: 50000, over: 0 });
  expect(await update(100000)).toEqual({ id: PR, held: 0, over: 0 });
  expect(await resv()).toMatchObject({ st: 'HELD', held: 0, act: 100000 });
  expect(await close()).toEqual({ id: PR, released: 0, status: 'SETTLED' });
});

test('more money after an invoice: approve keeps what was used, reject settles it', async () => {
  const raise = async () => {
    await match(FIRST);
    await t.rpc('update_reservation', {
      ...acc,
      p_reservation: PR,
      p_amount: 250000,
    });
    const r = await resv();
    expect(r).toMatchObject({ st: 'PENDING_APPROVAL', act: 100000 });
    return r;
  };
  const r = await raise();
  await t.rpc('approve_over_budget', {
    p_actor: 'approver',
    p_reservation: PR,
    p_note: '',
    p_expected: r.over,
    p_expected_amount: 250000,
  });
  expect(await resv()).toMatchObject({
    st: 'HELD',
    held: 150000,
    over: 0,
    act: 100000,
  });
  await t.reset();
  const { over } = await raise();
  await t.rpc('reject_over_budget', {
    p_actor: 'approver',
    p_reservation: PR,
    p_note: 'No',
  });
  expect(await resv()).toMatchObject({
    st: 'SETTLED',
    amt: 250000 - over,
    held: 0,
    over: 0,
    act: 100000,
  });
  await undo(FIRST); // opens with what was held, not with what was refused
  expect(await resv()).toMatchObject({ st: 'HELD', held: 250000 - over });
});

test('a request without an invoice is still released', async () => {
  expect(await close()).toEqual({
    id: PR,
    released: 200000,
    status: 'RELEASED',
  });
});

test('one invoice can use several reservations, all or nothing', async () => {
  const other = 'RSV-2136'; // 150,000 held, Company A, D365BC
  const both = (a, b) => ({ p_invoice: FIRST, p_parts: [{ r: PR, amt: a, held: 200000 }, { r: other, amt: b, held: 150000 }] }); // prettier-ignore
  await refused('match_invoice', both(60000, 30000), 'INVALID'); // less than the invoice
  await refused('match_invoice', both(60000, 50000), 'INVALID'); // more
  await refused('match_invoice', both(100000, 0), 'INVALID');
  await refused('match_invoice', { p_invoice: FIRST, p_parts: [] }, 'INVALID');
  await refused('match_invoice', { p_invoice: FIRST, p_parts: [{ r: PR, amt: 50000 }, { r: PR, amt: 50000 }] }, 'INVALID'); // prettier-ignore
  const before = [await resv(), await resv(other)];
  await t.rpc('match_invoice', { ...acc, ...both(60000, 40000) });
  expect([await resv(), await resv(other)]).toMatchObject([
    { held: 140000, act: 60000 },
    { held: 110000, act: 40000 },
  ]);
  expect((await invoice(FIRST)).m).toEqual([{ r: PR, amt: 60000 }, { r: other, amt: 40000 }]); // prettier-ignore
  await undo(FIRST);
  expect([await resv(), await resv(other)]).toEqual(before);
});
