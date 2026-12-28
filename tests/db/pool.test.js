import { beforeAll, beforeEach, expect, test } from 'bun:test';
import { freshDb } from './helper.js';

const acc = { p_actor: 'accounting' };
const OPS = [{ t: 'department', n: 'OPS, Company A' }];
const FREIGHT = 'Company A|Peak:400100';
const J = JSON.stringify;

let t;
beforeAll(async () => {
  t = await freshDb();
}, 30000);
beforeEach(() => t.reset());

const make = async (o = {}) =>
  (
    await t.rpc('create_budget', {
      ...acc,
      p_name: 'Project X',
      p_company: 'Company A',
      p_gl: null,
      p_owners: J(OPS),
      p_attrs: '[]',
      p_year: 2026,
      p_amount: 1000000,
      p_type: 'POOL',
      ...o,
    })
  ).id;
const budget = async (id) => (await t.snap()).budgets.find((b) => b.id === id);
// Runs a call that must fail, and checks that it left no trace.
const refused = async (fn, args, code) => {
  const before = await t.snap();
  expect([fn, await t.code(fn, args)]).toEqual([fn, code]);
  expect(await t.snap()).toEqual(before);
};

test('a pool has an amount and no G/L account', async () => {
  const b = await budget(await make());
  expect(b.type).toBe('POOL');
  expect(b.gl).toBeUndefined();
  expect((await t.bal(b.id, 2026)).available).toBe(1000000);
});

test('the type and the G/L account must match', async () => {
  const args = {
    ...acc,
    p_name: 'X',
    p_company: 'Company A',
    p_owners: J(OPS),
    p_attrs: '[]',
    p_year: 2026,
    p_amount: 1,
  };
  await refused('create_budget', { ...args, p_gl: null, p_type: 'STANDARD' }, 'INVALID');
  await refused('create_budget', { ...args, p_gl: null, p_type: null }, 'INVALID');
  await refused('create_budget', { ...args, p_gl: FREIGHT, p_type: 'POOL' }, 'INVALID');
  await refused('create_budget', { ...args, p_gl: FREIGHT, p_type: 'OTHER' }, 'INVALID');
});

test('create_budget still works without p_type', async () => {
  const { id } = await t.rpc('create_budget', {
    ...acc,
    p_name: 'Plain',
    p_company: 'Company A',
    p_gl: FREIGHT,
    p_owners: J(OPS),
    p_attrs: '[]',
    p_year: 2026,
    p_amount: 1,
  });
  expect(await budget(id)).toMatchObject({ name: 'Plain', gl: FREIGHT });
  expect((await budget(id)).type).toBeUndefined();
});

test('an owner cannot reserve from a pool', async () => {
  const id = await make();
  await refused(
    'reserve_budget',
    {
      ...acc,
      p_requester: 'Kitti Saengthong',
      p_budget: id,
      p_year: 2026,
      p_amount: 1,
      p_source_system: 'Test',
      p_source_ref: 'P-1',
    },
    'INVALID',
  );
});

test('a pool can be edited but never gets a G/L account', async () => {
  const id = await make();
  const args = {
    ...acc,
    p_budget: id,
    p_company: 'Company A',
    p_owners: J(OPS),
    p_attrs: '[]',
  };
  await t.rpc('update_budget', { ...args, p_name: 'Project Y', p_gl: '' });
  expect((await budget(id)).name).toBe('Project Y');
  await refused('update_budget', { ...args, p_name: 'Project Y', p_gl: FREIGHT }, 'INVALID');
});

const line = (name, amt, o = {}) => ({
  name,
  gl: FREIGHT,
  owners: OPS,
  amt,
  ...o,
});
const split = (id, lines, o = {}) => ({
  ...acc,
  p_budget: id,
  p_year: 2026,
  p_lines: J(lines),
  p_note: '',
  ...o,
});

test('a split creates budgets, moves the money and keeps the total', async () => {
  const id = await make({ p_attrs: J([{ k: 'costType', v: 'OPEX' }]) });
  const r = await t.rpc(
    'split_pool',
    split(id, [line('Movers', 300000), line('Storage', 250000)], {
      p_note: 'Quotes in',
    }),
  );
  expect(r.id).toMatch(/^SPL-\d{3,}$/);
  expect(r.total).toBe(550000);
  expect((await t.bal(id, 2026)).available).toBe(450000);
  expect((await t.bal(r.budgets[0], 2026)).available).toBe(300000);
  expect((await t.bal(r.budgets[1], 2026)).available).toBe(250000);
  const s = await t.snap();
  expect(s.splits[0]).toMatchObject({
    id: r.id,
    b: id,
    y: 2026,
    by: 'Natcha Srisuk',
    note: 'Quotes in',
    lines: [
      { b: r.budgets[0], amt: 300000 },
      { b: r.budgets[1], amt: 250000 },
    ],
  });
  expect(await budget(r.budgets[0])).toMatchObject({
    name: 'Movers',
    co: 'Company A',
    gl: FREIGHT,
    owners: OPS,
  });
  expect((await budget(r.budgets[0])).attrs).toContainEqual({
    k: 'costType',
    v: 'OPEX',
  });
  expect(
    s.ledger
      .filter((e) => e.ref === r.id)
      .map((e) => e.t)
      .sort(),
  ).toEqual(['TRANSFER_IN', 'TRANSFER_IN', 'TRANSFER_OUT', 'TRANSFER_OUT']);
});

test('a new budget can be used at once', async () => {
  const r = await t.rpc('split_pool', split(await make(), [line('Movers', 100)]));
  expect(
    await t.rpc('reserve_budget', {
      ...acc,
      p_requester: 'Kitti Saengthong',
      p_budget: r.budgets[0],
      p_year: 2026,
      p_amount: 100,
      p_source_system: 'Test',
      p_source_ref: 'P-2',
    }),
  ).toMatchObject({ held: 100, over: 0 });
});

test('a refused split leaves no trace', async () => {
  const id = await make();
  const bad = [
    [split(id, [line('A', 600000), line('B', 400001)]), 'INSUFFICIENT'],
    [split(id, []), 'INVALID'],
    [split(id, [line('A', 0)]), 'INVALID'],
    [split(id, [line('A', 1, { gl: '' })]), 'INVALID'],
    [split(id, [line('A', 1, { gl: 'Company B|Peak:400100' })]), 'INVALID'],
    [split(id, [line('A', 1, { owners: [] })]), 'INVALID'],
    [split(id, [line('A', 1), line(' a ', 1)]), 'NAME_TAKEN'],
    [split(id, [line('Project X', 1)]), 'NAME_TAKEN'],
    [split('bgt_m0a7x4jp', [line('A', 1)]), 'INVALID'], // not a pool
    [split(id, [line('A', 1)], { p_year: 2025 }), 'YEAR_NOT_OPEN'],
  ];
  for (const [args, code] of bad) await refused('split_pool', args, code);
  for (const p_actor of ['manager-mkt', 'owner', 'approver', 'viewer'])
    await refused('split_pool', split(id, [line('A', 1)], { p_actor }), 'FORBIDDEN');
});

test('the same split sent twice moves the money once', async () => {
  const id = await make();
  await t.rpc('split_pool', split(id, [line('Movers', 100)]));
  await refused('split_pool', split(id, [line('Movers', 100)]), 'NAME_TAKEN');
});

test('satang add up exactly', async () => {
  const id = await make({ p_amount: 0.3 });
  await t.rpc('split_pool', split(id, [line('A', 0.1), line('B', 0.2)]));
  expect((await t.bal(id, 2026)).available).toBe(0);
  await refused('split_pool', split(id, [line('C', 0.01)]), 'INSUFFICIENT');
});

test('a split uses only the money of its year', async () => {
  const id = await make({ p_amount: 100 });
  await t.rpc('set_budget_amount', {
    ...acc,
    p_budget: id,
    p_year: 2027,
    p_amount: 900,
    p_expected: 0,
    p_reason: '',
  });
  await refused('split_pool', split(id, [line('A', 101)]), 'INSUFFICIENT');
});

test('a pending transfer cannot take money that was split meanwhile', async () => {
  const id = await make({ p_amount: 100 });
  const tr = await t.rpc('create_transfer', {
    ...acc,
    p_from: id,
    p_to: 'bgt_m0a7x4jp',
    p_year: 2026,
    p_amount: 60,
    p_reason: 'x',
  });
  await t.rpc('split_pool', split(id, [line('A', 50)]));
  await refused('approve_transfer', { p_actor: 'approver', p_transfer: tr.id, p_note: '' }, 'INSUFFICIENT');
});

test('after a split the pool keeps its name, company and used amount', async () => {
  const id = await make();
  await t.rpc('split_pool', split(id, [line('A', 600000)]));
  const args = { ...acc, p_budget: id, p_gl: '', p_attrs: '[]' };
  await refused('update_budget', { ...args, p_name: 'Other', p_company: 'Company A', p_owners: J(OPS) }, 'LOCKED');
  await t.rpc('update_budget', {
    ...args,
    p_name: 'Project X',
    p_company: 'Company A',
    p_owners: J([{ t: 'company', n: 'Company A' }]),
  });
  await refused(
    'set_budget_amount',
    {
      ...acc,
      p_budget: id,
      p_year: 2026,
      p_amount: 599999,
      p_expected: 1000000,
      p_reason: '',
    },
    'INSUFFICIENT',
  );
});

const request = async (over) => {
  const lines = J([{ id: 1, name: 'Expo 2027', cat: 'Advertising', amt: 500000, reason: 'Not detailed yet', ...over }]);
  const { id } = await t.rpc('create_plan', { p_actor: 'manager-mkt', p_company: 'Company A', p_year: 2027, p_lines: lines });
  await t.rpc('submit_plan', { p_actor: 'manager-mkt', p_plan: id, p_lines: lines });
  return id;
};
const planLine = async (id) => (await t.snap()).plans.find((p) => p.id === id).lines[0];

test('the requester chooses a pool, and Accounting approves it without a G/L account', async () => {
  const id = await request({ type: 'POOL' });
  expect((await planLine(id)).type).toBe('POOL');
  await t.rpc('approve_plan', { ...acc, p_plan: id, p_version: 1, p_note: '', p_lines: J([{ id: 1 }]) });
  expect((await t.snap()).budgets.at(-1)).toMatchObject({ name: 'Expo 2027', type: 'POOL' });
  expect((await planLine(id)).type).toBe('POOL');
});

test('Accounting cannot change the type the requester chose', async () => {
  const id = await request({});
  await refused('approve_plan', { ...acc, p_plan: id, p_version: 1, p_note: '', p_lines: J([{ id: 1, type: 'POOL' }]) }, 'INVALID');
});

test('a plan refuses an unknown type', async () => {
  const p_lines = J([{ id: 1, name: 'X', cat: '', type: 'OTHER', amt: 1, reason: '' }]);
  await refused('create_plan', { p_actor: 'manager-mkt', p_company: 'Company A', p_year: 2027, p_lines }, 'INVALID');
});

test('only Accounting sets the cost type of a planned budget', async () => {
  const id = await request({ cost: 'OPEX' });
  expect((await planLine(id)).cost).toBeUndefined();
  const a = { ...acc, p_plan: id, p_version: 1, p_note: '' };
  const pick = (cost) => J([{ id: 1, gl: 'Company A|D365BC:10100', cost }]);
  await refused('approve_plan', { ...a, p_lines: pick('OTHER') }, 'INVALID');
  await t.rpc('approve_plan', { ...a, p_lines: pick('CAPEX') });
  expect((await t.snap()).budgets.at(-1).attrs).toContainEqual({ k: 'costType', v: 'CAPEX' });
  expect((await planLine(id)).cost).toBe('CAPEX');
});

test('prepare next year sets a pool amount', async () => {
  const id = await make();
  await t.rpc('prepare_year', { ...acc, p_year: 2027, p_amounts: { [id]: 5 }, p_end: [] });
  expect((await t.bal(id, 2027)).available).toBe(5);
});

test('an adjustment changes what is left in a pool, never below zero', async () => {
  const id = await make({ p_owners: J([{ t: 'department', n: 'MKT, Company A' }]) });
  await t.rpc('split_pool', split(id, [line('A', 600000)]));
  const m = { p_actor: 'manager-mkt' };
  const x = await t.rpc('create_adjustment', { ...m, p_company: 'Company A', p_year: 2026 });
  const p_lines = J([{ b: id, amt: 100000, note: '' }]);
  await t.rpc('submit_adjustment', { ...m, p_adjustment: x.id, p_lines, p_reason: 'Smaller office' });
  const a = { ...acc, p_adjustment: x.id, p_version: 1, p_note: '' };
  await refused('approve_adjustment', { ...a, p_lines: J([{ b: id, appr: -1 }]) }, 'INVALID');
  await t.rpc('approve_adjustment', { ...a, p_lines: '[]' });
  expect((await t.bal(id, 2026)).available).toBe(100000);
});

test('a manager can adjust a budget in the year it was split out', async () => {
  const MKT = [{ t: 'department', n: 'MKT, Company A' }];
  const { budgets } = await t.rpc('split_pool', split(await make({ p_owners: J(MKT) }), [line('T1', 300000, { owners: MKT })]));
  const m = { p_actor: 'manager-mkt' };
  const x = await t.rpc('create_adjustment', { ...m, p_company: 'Company A', p_year: 2026 });
  const lines = (amt) => J([{ b: budgets[0], amt, note: '' }]);
  await t.rpc('submit_adjustment', { ...m, p_adjustment: x.id, p_lines: lines(200000), p_reason: 'Cheaper' });
  await t.rpc('approve_adjustment', { ...acc, p_adjustment: x.id, p_version: 1, p_lines: '[]', p_note: '' });
  expect((await t.bal(budgets[0], 2026)).available).toBe(200000);
});

test('the amount of a split budget includes what it got from the pool', async () => {
  const { budgets } = await t.rpc('split_pool', split(await make(), [line('T1', 300000)]));
  const a = { ...acc, p_budget: budgets[0], p_year: 2026, p_reason: '' };
  await refused('set_budget_amount', { ...a, p_amount: 400000, p_expected: 0 }, 'STALE');
  await t.rpc('set_budget_amount', { ...a, p_amount: 400000, p_expected: 300000 });
  expect((await t.bal(budgets[0], 2026)).available).toBe(400000);
  await t.rpc('set_budget_amount', { ...a, p_amount: 100000, p_expected: 400000 });
  expect((await t.bal(budgets[0], 2026)).available).toBe(100000);
  await refused('set_budget_amount', { ...a, p_amount: -1, p_expected: 100000 }, 'INVALID');
  await t.rpc('set_budget_amount', { ...a, p_amount: 0, p_expected: 100000 });
  expect((await t.bal(budgets[0], 2026)).available).toBe(0);
});
