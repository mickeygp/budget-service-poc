import { afterEach, beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import { freshDb } from './helper.js';

const TRAVEL = 'bgt_m0a7x4jp'; // Marketing travel: 146,400 available in 2026
const BRAND = 'bgt_5fj0y7ke';
const EVENT = 'bgt_x81bs4mg';
const LAPTOPS = 'bgt_w5n2c7bq'; // never used
const ERP = 'bgt_e3u6r9td'; // no amount in 2026
const OFFICE_B = 'bgt_t6y1s9pe';
const PAKORN = 'Pakorn Wattanakul';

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
const reserve = (o = {}) =>
  t.rpc('reserve_budget', {
    p_actor: 'owner',
    p_requester: PAKORN,
    p_budget: TRAVEL,
    p_year: 2026,
    p_amount: 1000,
    p_source_system: 'Travel Request',
    p_source_ref: 'T-' + ++n,
    ...o,
  });
const reserveCode = (o) =>
  reserve(o).then(
    () => 'NO ERROR',
    (e) => e.detail || e.message,
  );
const close = async (y, to = 'CLOSED') => {
  await t.rpc('set_year_status', { p_actor: 'accounting', p_year: y, p_status: 'CLOSING', p_ack: false });
  if (to === 'CLOSED') await t.rpc('set_year_status', { p_actor: 'accounting', p_year: y, p_status: 'CLOSED', p_ack: true });
};
const resv = async (id) => (await t.snap()).resv.find((r) => r.id === id);
// Runs a call that must fail, and checks that it left no trace.
const refused = async (fn, args, code) => {
  const before = await t.snap();
  expect([fn, await t.code(fn, args)]).toEqual([fn, code]);
  expect(await t.snap()).toEqual(before);
};

describe('reserve', () => {
  test('holds the full amount when it fits', async () => {
    const r = await reserve({ p_amount: 146400 });
    expect(r).toMatchObject({ id: 'RSV-2164', held: 146400, over: 0, duplicate: false });
    expect((await t.bal(TRAVEL, 2026)).available).toBe(0);
    expect((await resv(r.id)).st).toBe('HELD');
  });

  test('holds what is there and sends the rest for approval', async () => {
    const r = await reserve({ p_amount: 200000.5 });
    expect(r).toMatchObject({ held: 146400, over: 53600.5 });
    expect((await t.bal(TRAVEL, 2026)).available).toBe(0);
    expect((await resv(r.id)).st).toBe('PENDING_APPROVAL');
    const next = await reserve({ p_amount: 10 });
    expect(next).toMatchObject({ held: 0, over: 10 });
  });

  test('the same system and reference never reserves twice', async () => {
    const a = await reserve({ p_source_ref: 'SAME' });
    const before = await t.snap();
    expect(await reserve({ p_source_ref: 'SAME', p_amount: 9 })).toEqual({ ...a, duplicate: true });
    expect(await t.snap()).toEqual(before);
    expect((await reserve({ p_source_ref: 'SAME', p_source_system: 'Purchase Request' })).duplicate).toBe(false);
  });

  test('refuses people without the budget, bad amounts and years that are not open', async () => {
    expect(await reserveCode({ p_actor: 'accounting', p_requester: 'Onanong Prommas' })).toBe('NOT_FOUND');
    expect(await reserveCode({ p_requester: 'Onanong Prommas' })).toBe('FORBIDDEN');
    expect(await reserveCode({ p_actor: 'viewer' })).toBe('FORBIDDEN');
    expect(await reserveCode({ p_actor: 'nobody' })).toBe('FORBIDDEN');
    for (const p_amount of [0, -5, null, 'NaN', 1.005, 1e14]) expect(await reserveCode({ p_amount })).toBe('INVALID');
    expect(await reserveCode({ p_source_ref: '  ' })).toBe('INVALID');
    expect(await reserveCode({ p_year: 2025 })).toBe('YEAR_NOT_OPEN');
    expect(await reserveCode({ p_year: 2030 })).toBe('NOT_FOUND');
    expect(await reserveCode({ p_actor: 'accounting', p_requester: 'Teerapat Sukjai', p_budget: ERP })).toBe('INVALID');
    await close(2026, 'CLOSING');
    expect(await reserveCode()).toBe('YEAR_NOT_OPEN');
  });

  test('department and company owners include their people', async () => {
    expect((await reserve({ p_budget: EVENT })).held).toBe(1000);
    expect((await reserve({ p_actor: 'accounting', p_requester: 'Nattaya Boonmee', p_budget: OFFICE_B })).held).toBe(1000);
    expect(await reserveCode({ p_budget: OFFICE_B })).toBe('NOT_FOUND');
  });
});

describe('settle and release', () => {
  test('settle consumes the actual and returns the rest', async () => {
    const { id } = await reserve({ p_amount: 20000 });
    const b0 = await t.bal(TRAVEL, 2026);
    expect(await t.rpc('settle_reservation', { p_actor: 'owner', p_reservation: id, p_actual: 19500.25 })).toMatchObject({
      released: 499.75,
    });
    const b1 = await t.bal(TRAVEL, 2026);
    expect(b1.consumed - b0.consumed).toBe(19500.25);
    expect(b1.available - b0.available).toBeCloseTo(499.75, 2);
    await refused('settle_reservation', { p_actor: 'owner', p_reservation: id, p_actual: 1 }, 'WRONG_STATUS');
    await refused('release_reservation', { p_actor: 'owner', p_reservation: id }, 'WRONG_STATUS');
  });

  test('an actual above the reservation is refused', async () => {
    const { id } = await reserve();
    await refused('settle_reservation', { p_actor: 'accounting', p_reservation: id, p_actual: 1000.01 }, 'INVALID');
  });

  test('CLOSING still takes actuals, CLOSED does not, release always works', async () => {
    const [a, b] = [await reserve(), await reserve()];
    await close(2026, 'CLOSING');
    await t.rpc('settle_reservation', { p_actor: 'accounting', p_reservation: a.id, p_actual: 1000 });
    await t.rpc('set_year_status', { p_actor: 'accounting', p_year: 2026, p_status: 'CLOSED', p_ack: true });
    await refused('settle_reservation', { p_actor: 'accounting', p_reservation: b.id, p_actual: 1 }, 'YEAR_NOT_OPEN');
    expect(await t.rpc('release_reservation', { p_actor: 'accounting', p_reservation: b.id })).toEqual({ id: b.id, released: 1000 });
  });

  test('an owner cannot touch a reservation of someone else', async () => {
    await refused('release_reservation', { p_actor: 'owner', p_reservation: 'RSV-2129' }, 'FORBIDDEN');
    await refused('settle_reservation', { p_actor: 'owner', p_reservation: 'RSV-2129', p_actual: 1 }, 'FORBIDDEN');
    await refused('release_reservation', { p_actor: 'owner', p_reservation: 'RSV-0' }, 'NOT_FOUND');
  });
});

describe('over-budget decisions', () => {
  const RSV = 'RSV-2160'; // Cloud infrastructure: 120,000 held, 60,000 over
  test('approve holds the full amount, even below zero', async () => {
    await t.rpc('approve_over_budget', { p_actor: 'approver', p_reservation: RSV, p_note: '' });
    expect(await resv(RSV)).toMatchObject({ st: 'HELD', held: 180000, over: 0 });
    expect((await t.bal('bgt_c4v8n1rt', 2026)).available).toBe(-60000);
    await refused('approve_over_budget', { p_actor: 'approver', p_reservation: RSV, p_note: '' }, 'WRONG_STATUS');
  });

  test('reject needs a reason and returns what was held', async () => {
    await refused('reject_over_budget', { p_actor: 'approver', p_reservation: RSV, p_note: ' ' }, 'INVALID');
    await t.rpc('reject_over_budget', { p_actor: 'approver', p_reservation: RSV, p_note: 'No' });
    expect(await resv(RSV)).toMatchObject({ st: 'RELEASED', held: 0 });
    expect((await t.bal('bgt_c4v8n1rt', 2026)).available).toBe(120000);
  });

  test('ask for a transfer once, and only when money is missing', async () => {
    await t.rpc('request_transfer_for', { p_actor: 'approver', p_reservation: RSV });
    expect((await resv(RSV)).wait).toBe(true);
    await refused('request_transfer_for', { p_actor: 'approver', p_reservation: RSV }, 'WRONG_STATUS');
    await t.rpc('set_budget_amount', {
      p_actor: 'accounting',
      p_budget: TRAVEL,
      p_year: 2027,
      p_amount: 900000,
      p_expected: 500000,
      p_reason: '',
    });
    await refused('request_transfer_for', { p_actor: 'approver', p_reservation: 'RSV-2163' }, 'INVALID');
  });

  test('a closed year blocks approval but not rejection', async () => {
    await close(2026);
    await refused('approve_over_budget', { p_actor: 'approver', p_reservation: RSV, p_note: '' }, 'YEAR_NOT_OPEN');
    await refused('approve_transfer', { p_actor: 'approver', p_transfer: 'TRF-014', p_note: '' }, 'YEAR_NOT_OPEN');
    await t.rpc('reject_over_budget', { p_actor: 'approver', p_reservation: RSV, p_note: 'Year closed' });
    await t.rpc('reject_transfer', { p_actor: 'approver', p_transfer: 'TRF-014', p_note: 'Year closed' });
  });

  test('only the approver decides', async () => {
    for (const p_actor of ['accounting', 'owner', 'manager-mkt', 'viewer']) {
      await refused('approve_over_budget', { p_actor, p_reservation: RSV, p_note: '' }, 'FORBIDDEN');
      await refused('approve_transfer', { p_actor, p_transfer: 'TRF-014', p_note: '' }, 'FORBIDDEN');
    }
  });
});

describe('transfer', () => {
  const make = (o = {}) => ({ p_actor: 'accounting', p_from: BRAND, p_to: EVENT, p_year: 2026, p_amount: 100000, p_reason: 'test', ...o });

  test('money moves only on approval, on both sides', async () => {
    const [f, to] = [await t.bal(BRAND, 2026), await t.bal(EVENT, 2026)];
    const { id } = await t.rpc('create_transfer', make());
    expect(id).toBe('TRF-015');
    expect((await t.snap()).transfers[0].id).toBe(id);
    expect(await t.bal(BRAND, 2026)).toEqual(f);
    await t.rpc('approve_transfer', { p_actor: 'approver', p_transfer: id, p_note: 'ok' });
    expect((await t.bal(BRAND, 2026)).available).toBe(f.available - 100000);
    expect((await t.bal(EVENT, 2026)).available).toBe(to.available + 100000);
    await refused('approve_transfer', { p_actor: 'approver', p_transfer: id, p_note: '' }, 'WRONG_STATUS');
    await refused('reject_transfer', { p_actor: 'approver', p_transfer: id, p_note: 'x' }, 'WRONG_STATUS');
  });

  test('approval checks the balance again', async () => {
    const { id } = await t.rpc('create_transfer', make({ p_amount: 294500 }));
    await reserve({ p_actor: 'accounting', p_requester: 'Manassawee Thongdee', p_budget: BRAND, p_amount: 1 });
    await refused('approve_transfer', { p_actor: 'approver', p_transfer: id, p_note: '' }, 'INSUFFICIENT');
  });

  test('refuses bad requests', async () => {
    await refused('create_transfer', make({ p_amount: 294500.01 }), 'INSUFFICIENT');
    await refused('create_transfer', make({ p_to: BRAND }), 'INVALID');
    await refused('create_transfer', make({ p_to: OFFICE_B }), 'INVALID');
    await refused('create_transfer', make({ p_to: 'bgt_nope' }), 'NOT_FOUND');
    await refused('create_transfer', make({ p_to: null }), 'NOT_FOUND');
    await refused('create_transfer', make({ p_reason: ' ' }), 'INVALID');
    await refused('create_transfer', make({ p_year: 2025 }), 'YEAR_NOT_OPEN');
    await refused('create_transfer', make({ p_actor: 'owner' }), 'FORBIDDEN');
  });
});

describe('budgets', () => {
  const make = (o = {}) => ({
    p_actor: 'accounting',
    p_name: ' Launch travel ',
    p_company: 'Company A',
    p_gl: 'Company A|D365BC:10200',
    p_owners: [
      { t: 'department', n: 'MKT, Company A' },
      { t: 'person', n: PAKORN },
      { t: 'company', n: 'Company B' },
    ],
    p_attrs: [
      { k: 'department', v: 'MKT' },
      { k: 'category', v: 'Travel' },
      { k: 'project', v: '' },
    ],
    p_year: 2026,
    p_amount: 120000,
    ...o,
  });
  const edit = ({ p_year, p_amount, ...o }) => o;

  test('create stores everything and sets the amount', async () => {
    const { id } = await t.rpc('create_budget', make());
    expect(id).toMatch(/^bgt_[0-9a-z]{8}$/);
    const b = (await t.snap()).budgets.at(-1);
    expect(b).toMatchObject({ id, name: 'Launch travel', co: 'Company A', gl: 'Company A|D365BC:10200', owners: make().p_owners });
    expect(b.attrs.filter((a) => a.v)).toEqual(make().p_attrs.slice(0, 2));
    expect((await t.bal(id, 2026)).amount).toBe(120000);
  });

  test('names are unique per company, not across companies', async () => {
    await refused('create_budget', make({ p_name: 'bRAND ' }), 'NAME_TAKEN');
    await t.rpc('create_budget', make({ p_name: 'Laptops', p_company: 'Company B', p_gl: 'Company B|Peak:400300', p_attrs: [] }));
  });

  test('refuses incomplete or inconsistent details', async () => {
    for (const o of [
      { p_name: ' ' },
      { p_company: 'Company C' },
      { p_gl: 'Company B|D365BC:10200' },
      { p_owners: [] },
      { p_owners: [{ t: 'person', n: 'Nobody' }] },
      { p_attrs: [{ k: 'department', v: 'FIN' }] },
      { p_attrs: [{ k: 'category', v: 'Nope' }] },
      { p_attrs: [{ k: 'nope', v: 'x' }] },
      { p_amount: 0 },
    ])
      await refused('create_budget', make(o), 'INVALID');
    await refused('create_budget', make({ p_year: 2025 }), 'YEAR_NOT_OPEN');
    await refused('create_budget', make({ p_actor: 'manager-mkt' }), 'FORBIDDEN');
  });

  test('a used budget keeps its name, company and account; the rest can change', async () => {
    const used = edit(make({ p_name: 'Marketing travel' }));
    await t.rpc('update_budget', { ...used, p_budget: TRAVEL });
    expect((await t.snap()).budgets.find((b) => b.id === TRAVEL).owners.length).toBe(3);
    await refused('update_budget', { ...used, p_budget: TRAVEL, p_name: 'Other' }, 'LOCKED');
    await refused('update_budget', { ...used, p_budget: TRAVEL, p_gl: 'Company A|D365BC:10100' }, 'LOCKED');
  });

  test('an unused budget can move to another company', async () => {
    await t.rpc('update_budget', {
      ...edit(
        make({ p_name: 'Laptops B', p_company: 'Company B', p_gl: 'Company B|D365BC:10200', p_attrs: [{ k: 'department', v: 'FIN' }] }),
      ),
      p_budget: LAPTOPS,
    });
    expect((await t.snap()).budgets.find((b) => b.id === LAPTOPS)).toMatchObject({ co: 'Company B', name: 'Laptops B' });
  });

  test('changing the amount', async () => {
    const set = (o) => ({ p_actor: 'accounting', p_budget: BRAND, p_year: 2026, p_amount: 500000, p_expected: 700000, p_reason: '', ...o });
    expect(await t.rpc('set_budget_amount', set())).toEqual({ type: 'ADJUST', diff: -200000 });
    await refused('set_budget_amount', set({ p_amount: 600000 }), 'STALE');
    await refused('set_budget_amount', set({ p_amount: 405499, p_expected: 500000 }), 'INSUFFICIENT');
    await refused('set_budget_amount', set({ p_amount: 500000, p_expected: 500000 }), 'INVALID');
    await refused('set_budget_amount', set({ p_year: 2025, p_expected: 650000 }), 'YEAR_NOT_OPEN');
    expect(await t.rpc('set_budget_amount', set({ p_budget: ERP, p_expected: 0 }))).toEqual({ type: 'ALLOCATE', diff: 500000 });
    expect(await t.rpc('set_budget_amount', set({ p_budget: ERP, p_expected: 500000, p_amount: 0 }))).toMatchObject({ diff: -500000 });
  });

  test('ending a budget', async () => {
    await refused('set_budget_end', { p_actor: 'accounting', p_budget: TRAVEL, p_last: 2026 }, 'IN_USE');
    await t.rpc('set_budget_end', { p_actor: 'accounting', p_budget: BRAND, p_last: 2026 });
    const later = { p_actor: 'accounting', p_budget: BRAND, p_year: 2027, p_amount: 1, p_expected: 0, p_reason: '' };
    await refused('set_budget_amount', later, 'INVALID');
    await t.rpc('set_budget_end', { p_actor: 'accounting', p_budget: BRAND, p_last: null });
    await t.rpc('set_budget_amount', later);
  });
});

test('a fiscal year only moves forward and open reservations need a confirmation', async () => {
  const set = (p_status, p_ack = false, p_year = 2026) => ({ p_actor: 'accounting', p_year, p_status, p_ack });
  await refused('set_year_status', set('CLOSED', true), 'WRONG_STATUS');
  await refused('set_year_status', set(null), 'WRONG_STATUS');
  await refused('set_year_status', set('OPEN', true, 2025), 'WRONG_STATUS');
  await t.rpc('set_year_status', set('CLOSING'));
  await refused('set_year_status', set('CLOSED'), 'INVALID');
  expect(await t.rpc('set_year_status', set('CLOSED', true))).toEqual({ year: 2026, status: 'CLOSED' });
  await refused('set_year_status', { ...set('CLOSING', false, 2027), p_actor: 'approver' }, 'FORBIDDEN');
});
