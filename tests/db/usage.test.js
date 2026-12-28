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
