import { beforeAll, beforeEach, expect, test } from 'bun:test';
import { freshDb } from './helper.js';

const mkt = { p_actor: 'manager-mkt' };
const it_ = { p_actor: 'manager-it' };
const acc = { p_actor: 'accounting' };
const J = JSON.stringify;

let t;
beforeAll(async () => {
  t = await freshDb();
}, 30000);
beforeEach(() => t.reset());

const refused = async (fn, args, code) => {
  const before = await t.snap();
  expect([fn, await t.code(fn, args)]).toEqual([fn, code]);
  expect(await t.snap()).toEqual(before);
};
const close = async (y) => {
  await t.rpc('set_year_status', { ...acc, p_year: y, p_status: 'CLOSING', p_ack: false });
  await t.rpc('set_year_status', { ...acc, p_year: y, p_status: 'CLOSED', p_ack: true });
};

const TRAVEL = 'bgt_m0a7x4jp',
  BRAND = 'bgt_5fj0y7ke',
  EVENT = 'bgt_x81bs4mg',
  LAUNCH = 'bgt_2tr9e5cd',
  ETRAVEL = 'bgt_h6q3w0vn';
const LAPTOPS = 'bgt_w5n2c7bq',
  POOL = 'bgt_r8p5k3vd',
  COMPANY = 'bgt_7k2m9qxa';
const head = { title: 'Songkran', desc: 'New customers', start: '2026-03-01', end: '2027-06-30', proj: 3000000, cost: 2000000 };
const lines = [
  { id: 1, act: 'NEW', name: 'Songkran event', cat: 'Advertising', amt: 500000, note: '' },
  { id: 2, act: 'CHANGE', b: LAUNCH, amt: 200000, note: 'More ads' },
  { id: 3, act: 'TRANSFER', from: BRAND, b: TRAVEL, amt: 100000, note: '' },
  { id: 4, act: 'USE', b: ETRAVEL, amt: 50000, note: '' },
];
const make = async (o = {}) => (await t.rpc('create_project', { ...mkt, p_company: 'Company A', p_year: 2026, ...o })).id;
const args = (id, h = head, l = lines) => ({ ...mkt, p_project: id, p_head: J(h), p_lines: J(l) });
const project = async (id) => (await t.snap()).projects.find((x) => x.id === id);

test('draft, saved, sent, locked', async () => {
  const id = await make();
  expect(id).toBe('PRJ-003');
  expect(await project(id)).toMatchObject({
    st: 'DRAFT',
    dept: 'MKT',
    co: 'Company A',
    y: 2026,
    by: 'Siriporn Chaiwat',
    lines: [],
    vers: [],
  });
  await t.rpc('save_project', args(id));
  expect(await project(id)).toMatchObject({ head, lines });
  expect(await t.rpc('submit_project', args(id))).toEqual({ id, version: 1 });
  expect(await project(id)).toMatchObject({ st: 'SUBMITTED', vers: [{ n: 1, st: 'SUBMITTED', head, lines }] });
  await refused('save_project', args(id), 'WRONG_STATUS');
  await refused('delete_project', { ...mkt, p_project: id }, 'WRONG_STATUS');
});

test('a draft may be unfinished, a sent project may not', async () => {
  const id = await make();
  const half = [
    { id: 1, act: 'NEW', name: '', cat: '', amt: 0, note: '' },
    { id: 2, act: 'TRANSFER', from: '', b: '', amt: 0, note: '' },
  ];
  await t.rpc('save_project', args(id, {}, half));
  for (const [h, l] of [
    [{ ...head, title: ' ' }, lines],
    [{ ...head, desc: '' }, lines],
    [{ ...head, end: '2026-02-28' }, lines],
    [head, []],
    ...half.map((x) => [head, [x]]),
    [head, [{ ...lines[1], b: '' }]],
    [head, [{ ...lines[1], amt: 0 }]],
    [head, [{ ...lines[2], b: BRAND }]],
  ])
    await refused('submit_project', args(id, h, l), 'INVALID');
  await t.rpc('submit_project', args(id, { title: 'T', desc: 'D' }, lines)); // dates, projection and cost are optional
});

test('refuses header values that are not valid, also in a draft', async () => {
  const id = await make();
  for (const h of [{ proj: -1 }, { cost: 'x' }, { start: '2026-02-30' }, { title: 'x'.repeat(201) }, { desc: 'x'.repeat(4001) }])
    await refused('save_project', args(id, h), 'INVALID');
});

test('fields of another action are dropped', async () => {
  const id = await make();
  await t.rpc(
    'save_project',
    args(id, head, [{ id: 1, act: 'USE', b: ETRAVEL, from: BRAND, name: 'x', type: 'POOL', cat: 'Travel', gl: 'x', amt: 5, note: '' }]),
  );
  expect((await project(id)).lines).toEqual([{ id: 1, act: 'USE', b: ETRAVEL, amt: 5, note: '' }]);
});

test('only budgets of the own department, for both sides of a transfer', async () => {
  const id = await make();
  for (const l of [
    { ...lines[1], b: LAPTOPS },
    { ...lines[2], from: LAPTOPS },
    { ...lines[2], b: LAPTOPS },
    { ...lines[3], b: COMPANY },
  ])
    await refused('submit_project', args(id, head, [l]), 'INVALID');
});

test('a budget gives or receives, once per action', async () => {
  const id = await make();
  for (const l of [
    [lines[2], { id: 9, act: 'CHANGE', b: BRAND, amt: 1000, note: '' }],
    [lines[2], { id: 9, act: 'CHANGE', b: TRAVEL, amt: -1000, note: '' }],
    [lines[2], { id: 9, act: 'TRANSFER', from: TRAVEL, b: LAUNCH, amt: 1000, note: '' }],
    [lines[1], { ...lines[1], id: 9 }],
    [lines[2], { ...lines[2], id: 9 }],
    [lines[3], { ...lines[3], id: 9 }],
  ])
    await refused('submit_project', args(id, head, l), 'INVALID');
});

test('everything a budget gives must be available together', async () => {
  // Brand has 294,500 available in 2026.
  const id = await make();
  const give = (a, b, c) => [
    { id: 1, act: 'CHANGE', b: BRAND, amt: -a, note: '' },
    { id: 2, act: 'TRANSFER', from: BRAND, b: TRAVEL, amt: b, note: '' },
    { id: 3, act: 'TRANSFER', from: BRAND, b: EVENT, amt: c, note: '' },
  ];
  await refused('submit_project', args(id, head, give(100000, 100000, 94501)), 'INSUFFICIENT');
  await t.rpc('submit_project', args(id, head, give(100000, 100000, 94500)));
});

test('names, pools, pending requests and ended budgets', async () => {
  const id = await make();
  await refused('submit_project', args(id, head, [{ ...lines[0], name: ' brand ' }]), 'NAME_TAKEN');
  await refused('submit_project', args(id, head, [lines[0], { ...lines[0], id: 2, name: 'SONGKRAN EVENT' }]), 'NAME_TAKEN');
  await t.db.query(
    'update budget_owners set department_id = (select department_id from project_requests where id = $1) where budget_id = $2',
    [id, POOL],
  );
  await refused('submit_project', args(id, head, [{ ...lines[3], b: POOL }]), 'INVALID');
  await t.rpc('set_budget_end', { ...acc, p_budget: LAUNCH, p_last: 2027 });
  const late = await make({ p_year: 2028 });
  await refused('submit_project', args(late, head, [lines[1]]), 'INVALID');
  // IT has ADJ-001 waiting with Laptops in 2026.
  const { id: it2 } = await t.rpc('create_project', { ...it_, p_company: 'Company A', p_year: 2026 });
  await refused('submit_project', { ...args(it2, head, [{ ...lines[1], b: LAPTOPS }]), ...it_ }, 'IN_USE');
});

test('using more than is available is allowed, because nothing is held', async () => {
  const id = await make();
  await t.rpc('submit_project', args(id, head, [{ ...lines[3], amt: 99000000 }]));
});

test('a year that does not exist yet only takes new money', async () => {
  const id = await make({ p_year: 2028 });
  await refused('submit_project', args(id, head, [{ ...lines[1], amt: -1 }]), 'INVALID');
  await refused('submit_project', args(id, head, [lines[2]]), 'INVALID');
  await refused('submit_project', args(id, head, [lines[3]]), 'INVALID');
  await t.rpc('submit_project', args(id, head, [lines[0], lines[1]]));
  expect((await t.snap()).years[2028]).toBeUndefined();
});

test('roles, departments and closed years', async () => {
  const id = await make();
  await refused('create_project', { ...it_, p_company: 'Company B', p_year: 2026 }, 'FORBIDDEN');
  for (const a of ['accounting', 'owner', 'approver', 'viewer'])
    await refused('create_project', { p_actor: a, p_company: 'Company A', p_year: 2026 }, 'FORBIDDEN');
  for (const fn of ['save_project', 'submit_project']) await refused(fn, { ...args(id), ...it_ }, 'FORBIDDEN');
  await refused('delete_project', { ...it_, p_project: id }, 'FORBIDDEN');
  await refused('create_project', { ...mkt, p_company: 'Company A', p_year: 2025 }, 'YEAR_NOT_OPEN');
  await close(2026);
  await refused('submit_project', args(id), 'YEAR_NOT_OPEN');
  await t.rpc('delete_project', { ...mkt, p_project: id });
  expect(await project(id)).toBeUndefined();
});

test('a sent version is locked', async () => {
  for (const q of ["update project_request_versions set head = '{}'", 'delete from project_request_versions'])
    expect(
      await t.db.exec(q).then(
        () => 'ok',
        (e) => e.detail,
      ),
    ).toBe('IMMUTABLE');
});
