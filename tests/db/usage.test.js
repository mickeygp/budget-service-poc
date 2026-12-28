import { afterEach, beforeAll, beforeEach, expect, test } from 'bun:test';
import { freshDb } from './helper.js';

const TRAVEL = 'bgt_m0a7x4jp'; // Marketing travel: 146,400 available in 2026
const acc = { p_actor: 'accounting' };

let t;
beforeAll(async () => {
  t = await freshDb();
}, 30000);
beforeEach(() => t.reset());

// After every test: the ledger and the reservations must tell the same story.
afterEach(async () => {
  const s = await t.snap();
  for (const b of s.budgets)
    for (const y of Object.keys(s.years).map(Number)) {
      const held = s.resv
        .filter((r) => r.b === b.id && r.y === y && ['HELD', 'PENDING_APPROVAL'].includes(r.st))
        .reduce((a, r) => a + r.held, 0);
      expect([b.name, y, (await t.bal(b.id, y)).reserved]).toEqual([b.name, y, held]);
    }
});

let n = 0;
const args = (o = {}) => ({
  p_actor: 'owner',
  p_requester: 'Pakorn Wattanakul',
  p_budget: TRAVEL,
  p_year: 2026,
  p_amount: 1000,
  p_source_system: 'ProcureApp',
  p_source_ref: 'pr_' + ++n,
  p_type: 'Purchase Request',
  p_note: 'Urgent',
  ...o,
});
const reserve = (o = {}) => t.rpc('reserve_budget', args(o));
const resv = async (id) => (await t.snap()).resv.find((r) => r.id === id);
const entries = async (id) => (await t.snap()).ledger.filter((e) => e.ref === id).map((e) => [e.t, e.amt, e.by, e.note]);
// Runs a call that must fail, and checks that it left no trace.
const refused = async (fn, a, code) => {
  const before = await t.snap();
  expect([fn, await t.code(fn, a)]).toEqual([fn, code]);
  expect(await t.snap()).toEqual(before);
};

test('type and note are kept', async () => {
  const { id } = await reserve();
  expect(await resv(id)).toMatchObject({ sys: 'ProcureApp', type: 'Purchase Request', note: 'Urgent' });
  expect(await entries(id)).toEqual([['RESERVE', 1000, 'ProcureApp', 'Urgent']]);
});

test('the database takes any type, and none', async () => {
  expect(await resv((await reserve({ p_type: 'Anything' })).id)).toMatchObject({ type: 'Anything' });
  const { p_type, p_note, ...old } = args();
  const r = await resv((await t.rpc('reserve_budget', old)).id);
  expect(r).not.toHaveProperty('type');
  expect(r).not.toHaveProperty('note');
});

test('a retry reserves once, a different request with the same ID is refused', async () => {
  const a = await reserve({ p_source_ref: 'pr_same' });
  expect(await reserve({ p_source_ref: 'pr_same', p_note: 'other' })).toEqual({ ...a, duplicate: true });
  await refused('reserve_budget', args({ p_source_ref: 'pr_same', p_amount: 9 }), 'CONFLICT');
  await refused('reserve_budget', args({ p_source_ref: 'pr_same', p_year: 2027 }), 'CONFLICT');
  await refused('reserve_budget', args({ p_source_ref: 'pr_same', p_budget: 'bgt_2tr9e5cd' }), 'CONFLICT');
});

test('a retry after a release says so and reserves nothing', async () => {
  const { id } = await reserve({ p_source_ref: 'pr_gone' });
  await t.rpc('release_reservation', { ...acc, p_reservation: id });
  expect(await reserve({ p_source_ref: 'pr_gone' })).toEqual({ id, held: 0, over: 0, status: 'RELEASED', duplicate: true });
});

test('settle and release name the provider that sent them', async () => {
  const a = await reserve();
  await t.rpc('settle_reservation', { ...acc, p_reservation: a.id, p_actual: 900, p_provider: 'D365BC', p_note: 'INV-1' });
  expect((await entries(a.id)).slice(1)).toEqual([
    ['CONSUME', 900, 'D365BC', 'INV-1'],
    ['RELEASE', 100, 'D365BC', 'INV-1'],
  ]);
  const b = await reserve();
  await t.rpc('release_reservation', { ...acc, p_reservation: b.id });
  expect((await entries(b.id))[1].slice(0, 3)).toEqual(['RELEASE', 1000, 'Natcha Srisuk']);
  expect((await resv(b.id)).note).toBe('Urgent'); // no new note: the last one stays
});

test('the note of a release that held nothing is kept', async () => {
  await reserve({ p_amount: 146400 });
  const { id } = await reserve({ p_amount: 10 });
  await t.rpc('release_reservation', { ...acc, p_reservation: id, p_provider: 'ProcureApp', p_note: 'Cancelled' });
  expect(await entries(id)).toEqual([]);
  expect((await resv(id)).note).toBe('Cancelled');
});

test('a note has at most 500 characters', () => refused('reserve_budget', args({ p_note: 'x'.repeat(501) }), 'INVALID'));

/* ---------- update ---------- */

const CLOUD = 'RSV-2160'; // 120,000 held, 60,000 waiting for approval
const update = (id, p_amount, o = {}) =>
  t.rpc('update_reservation', { ...acc, p_reservation: id, p_amount, p_provider: 'ProcureApp', p_note: null, ...o });

test('the new total holds or returns only the difference', async () => {
  const { id } = await reserve({ p_amount: 100000 });
  const steps = [
    [140000, 140000, 0, 'HELD', 6400],
    [200000, 146400, 53600, 'PENDING_APPROVAL', 0],
    [160000, 146400, 13600, 'PENDING_APPROVAL', 0],
    [120000, 120000, 0, 'HELD', 26400],
    [120000, 120000, 0, 'HELD', 26400], // sent twice
  ];
  for (const [amount, held, over, st, available] of steps) {
    expect(await update(id, amount)).toEqual({ id, held, over });
    expect(await resv(id)).toMatchObject({ amt: amount, held, over, st });
    expect((await t.bal(TRAVEL, 2026)).available).toBe(available);
  }
  expect((await entries(id)).map((e) => e.slice(0, 3))).toEqual([
    ['RESERVE', 100000, 'ProcureApp'],
    ['RESERVE', 40000, 'ProcureApp'],
    ['RESERVE', 6400, 'ProcureApp'],
    ['RELEASE', 26400, 'ProcureApp'],
  ]);
});

test('a note alone changes no money', async () => {
  const { id } = await reserve();
  await update(id, 1000, { p_note: 'Added a file' });
  expect((await resv(id)).note).toBe('Added a file');
  expect((await entries(id)).length).toBe(1);
});

test('nothing waits any more: the transfer request is gone too', async () => {
  await t.rpc('request_transfer_for', { p_actor: 'approver', p_reservation: CLOUD });
  await update(CLOUD, 120000);
  expect(await resv(CLOUD)).not.toHaveProperty('wait');
});

test('an approval never covers more than the approver saw', async () => {
  await update(CLOUD, 500000);
  await refused('approve_over_budget', { p_actor: 'approver', p_reservation: CLOUD, p_note: '', p_expected: 60000 }, 'STALE');
  await t.rpc('approve_over_budget', { p_actor: 'approver', p_reservation: CLOUD, p_note: '', p_expected: 380000 });
  expect(await resv(CLOUD)).toMatchObject({ st: 'HELD', held: 500000, over: 0 });
});

test('finished reservations, bad amounts and other people are refused', async () => {
  const { id } = await reserve();
  for (const p_amount of [0, -1, 1.001, null]) await refused('update_reservation', { ...acc, p_reservation: id, p_amount }, 'INVALID');
  await refused('update_reservation', { p_actor: 'owner', p_reservation: 'RSV-2129', p_amount: 1 }, 'FORBIDDEN');
  await refused('update_reservation', { p_actor: 'viewer', p_reservation: id, p_amount: 1 }, 'FORBIDDEN');
  await t.rpc('release_reservation', { ...acc, p_reservation: id });
  await refused('update_reservation', { ...acc, p_reservation: id, p_amount: 1 }, 'WRONG_STATUS');
  await refused('update_reservation', { ...acc, p_reservation: 'RSV-2011', p_amount: 1 }, 'WRONG_STATUS'); // settled
});

test('CLOSING takes a lower amount only, CLOSED takes nothing', async () => {
  const { id } = await reserve();
  const year = (p_status) => t.rpc('set_year_status', { ...acc, p_year: 2026, p_status, p_ack: true });
  await year('CLOSING');
  await refused('update_reservation', { ...acc, p_reservation: id, p_amount: 1001 }, 'YEAR_NOT_OPEN');
  await update(id, 900);
  await year('CLOSED');
  await refused('update_reservation', { ...acc, p_reservation: id, p_amount: 800 }, 'YEAR_NOT_OPEN');
});

test('an approval is refused when the raise was held at once, so only the total changed', async () => {
  const amount = (p_amount, p_expected) =>
    t.rpc('set_budget_amount', { ...acc, p_budget: 'bgt_c4v8n1rt', p_year: 2026, p_amount, p_expected, p_reason: '' });
  const { rows } = await t.db.query("select base from budget_balance('bgt_c4v8n1rt', 2026)");
  await amount(Number(rows[0].base) + 60000, Number(rows[0].base));
  await update(CLOUD, 240000);
  expect(await resv(CLOUD)).toMatchObject({ held: 180000, over: 60000 });
  const approve = { p_actor: 'approver', p_reservation: CLOUD, p_note: '', p_expected: 60000 };
  await refused('approve_over_budget', { ...approve, p_expected_amount: 180000 }, 'STALE');
  await t.rpc('approve_over_budget', { ...approve, p_expected_amount: 240000 });
});

test('someone who lost the budget can lower a reservation but not raise it', async () => {
  const { id } = await reserve();
  const b = (await t.snap()).budgets.find((x) => x.id === TRAVEL);
  await t.rpc('update_budget', {
    ...acc,
    p_budget: TRAVEL,
    p_name: b.name,
    p_company: b.co,
    p_gl: b.gl,
    p_owners: JSON.stringify([{ t: 'person', n: 'Teerapat Sukjai' }]),
    p_attrs: JSON.stringify(b.attrs),
  });
  await refused('update_reservation', { ...acc, p_reservation: id, p_amount: 1001 }, 'NOT_FOUND');
  await update(id, 1000, { p_note: 'Still fine' });
  await update(id, 900);
  await t.rpc('release_reservation', { ...acc, p_reservation: id });
});
