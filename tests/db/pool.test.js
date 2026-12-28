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
  const args = { ...acc, p_name: 'X', p_company: 'Company A', p_owners: J(OPS), p_attrs: '[]', p_year: 2026, p_amount: 1 };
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
  const args = { ...acc, p_budget: id, p_company: 'Company A', p_owners: J(OPS), p_attrs: '[]' };
  await t.rpc('update_budget', { ...args, p_name: 'Project Y', p_gl: '' });
  expect((await budget(id)).name).toBe('Project Y');
  await refused('update_budget', { ...args, p_name: 'Project Y', p_gl: FREIGHT }, 'INVALID');
});
