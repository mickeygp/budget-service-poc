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

const apr = { p_actor: 'approver' };
const send = async (l = lines, y = 2026) => {
  const id = await make({ p_year: y });
  await t.rpc('submit_project', args(id, head, l));
  return id;
};
const ok = (id, v = 1) => t.rpc('approve_project', { ...apr, p_project: id, p_version: v, p_note: '' });

test('approval creates the three requests and moves no money', async () => {
  const id = await send(),
    before = await t.snap();
  expect(await ok(id)).toEqual({ id, plan: 'PLN-004', adjustment: 'ADJ-003', transfers: ['TRF-015'] });
  const s = await t.snap(),
    by = 'Siriporn Chaiwat';
  expect(s.ledger).toEqual(before.ledger);
  expect(s.budgets).toEqual(before.budgets);
  expect(s.projects.find((x) => x.id === id)).toMatchObject({ st: 'APPROVED', dBy: 'Wipa Chanpen', vers: [{ st: 'APPROVED' }] });
  expect(s.plans.find((x) => x.id === 'PLN-004')).toMatchObject({
    prj: id,
    st: 'SUBMITTED',
    y: 2026,
    dept: 'MKT',
    by,
    lines: [{ id: 1, name: 'Songkran event', cat: 'Advertising', amt: 500000, reason: id + ': Songkran' }],
    vers: [{ n: 1, by }],
  });
  expect(s.adjs.find((x) => x.id === 'ADJ-003')).toMatchObject({
    prj: id,
    st: 'SUBMITTED',
    by,
    reason: id + ': Songkran',
    lines: [{ b: LAUNCH, from: 950000, amt: 1150000, note: 'More ads' }],
  });
  expect(s.transfers.find((x) => x.id === 'TRF-015')).toMatchObject({
    prj: id,
    st: 'PENDING_APPROVAL',
    from: BRAND,
    to: TRAVEL,
    amt: 100000,
    by,
    reason: id + ': Songkran',
  });
});

test('approving the follow-up requests gives what the project asked for', async () => {
  await ok(await send());
  const was = { launch: await t.bal(LAUNCH, 2026), brand: await t.bal(BRAND, 2026), travel: await t.bal(TRAVEL, 2026) };
  const { created } = await t.rpc('approve_plan', {
    ...acc,
    p_plan: 'PLN-004',
    p_version: 1,
    p_lines: J([{ id: 1, gl: 'Company A|D365BC:10100' }]),
    p_note: '',
  });
  expect(created).toBe(1);
  await t.rpc('approve_adjustment', { ...acc, p_adjustment: 'ADJ-003', p_version: 1, p_lines: '[]', p_note: '' });
  await t.rpc('approve_transfer', { ...apr, p_transfer: 'TRF-015', p_note: '' });
  const made = (await t.snap()).budgets.find((b) => b.name === 'Songkran event');
  expect((await t.bal(made.id, 2026)).amount).toBe(500000);
  expect((await t.bal(LAUNCH, 2026)).amount - was.launch.amount).toBe(200000);
  expect((await t.bal(BRAND, 2026)).amount - was.brand.amount).toBe(-100000);
  expect((await t.bal(TRAVEL, 2026)).amount - was.travel.amount).toBe(100000);
});

test('only the requests that are needed are created', async () => {
  expect(await ok(await send([lines[3]]))).toMatchObject({ plan: null, adjustment: null, transfers: [] });
  // Brand has no amount in 2027 yet, so its change goes into a plan.
  const r = await ok(await send([{ id: 1, act: 'CHANGE', b: BRAND, amt: 300000, note: '' }], 2027));
  expect(r).toMatchObject({ plan: 'PLN-004', adjustment: null });
  expect((await t.snap()).plans.find((x) => x.id === r.plan).lines).toMatchObject([{ id: 1, b: BRAND, amt: 300000 }]);
});

test('a new budget keeps its type, and a line note is added to the reason', async () => {
  const id = await send([{ ...lines[0], type: 'POOL', note: 'Venue unknown' }]);
  await ok(id);
  expect((await t.snap()).plans.find((x) => x.prj === id).lines[0]).toMatchObject({
    type: 'POOL',
    reason: id + ': Songkran. Venue unknown',
  });
});

test('one line that is no longer possible stops everything', async () => {
  const id = await send();
  await t.db.query("select add_entry($1, 2026, 'ADJUST', -200000, 'x', 'x')", [BRAND]);
  await refused('approve_project', { ...apr, p_project: id, p_version: 1, p_note: '' }, 'INSUFFICIENT');
  expect((await project(id)).st).toBe('SUBMITTED');
});

test('a name taken or a year closed in the meantime stops the approval', async () => {
  const id = await send();
  await t.rpc('create_budget', {
    ...acc,
    p_name: 'songkran EVENT',
    p_company: 'Company A',
    p_gl: 'Company A|D365BC:10100',
    p_owners: J([{ t: 'company', n: 'Company A' }]),
    p_attrs: '[]',
    p_year: 2026,
    p_amount: 1,
  });
  await refused('approve_project', { ...apr, p_project: id, p_version: 1, p_note: '' }, 'NAME_TAKEN');
  await close(2026);
  await refused('approve_project', { ...apr, p_project: id, p_version: 1, p_note: '' }, 'YEAR_NOT_OPEN');
  await t.rpc('return_project', { ...apr, p_project: id, p_note: 'Too late' }); // returning still works
});

test('a second approval creates nothing', async () => {
  const id = await send();
  await ok(id);
  await refused('approve_project', { ...apr, p_project: id, p_version: 1, p_note: '' }, 'WRONG_STATUS');
});

test('return needs a comment, and an old version cannot be approved', async () => {
  const id = await send();
  await refused('return_project', { ...apr, p_project: id, p_note: ' ' }, 'INVALID');
  await t.rpc('return_project', { ...apr, p_project: id, p_note: 'Too much' });
  await t.rpc('submit_project', args(id, head, [lines[0]]));
  expect((await project(id)).vers.map((v) => [v.n, v.st, v.lines.length])).toEqual([
    [1, 'RETURNED', 4],
    [2, 'SUBMITTED', 1],
  ]);
  await refused('approve_project', { ...apr, p_project: id, p_version: 1, p_note: '' }, 'STALE');
  await ok(id, 2);
});

test('only the Approver decides', async () => {
  const id = await send();
  for (const a of ['accounting', 'manager-mkt', 'owner', 'viewer']) {
    await refused('approve_project', { p_actor: a, p_project: id, p_version: 1, p_note: '' }, 'FORBIDDEN');
    await refused('return_project', { p_actor: a, p_project: id, p_note: 'x' }, 'FORBIDDEN');
  }
  await refused('create_transfer', { ...mkt, p_from: BRAND, p_to: TRAVEL, p_year: 2026, p_amount: 1, p_reason: 'x' }, 'FORBIDDEN');
});

test('a returned follow-up plan stays linked when it is sent again', async () => {
  const id = await send(),
    { plan } = await ok(id);
  await t.rpc('return_plan', { ...acc, p_plan: plan, p_note: 'Lower' });
  await t.rpc('submit_plan', {
    ...mkt,
    p_plan: plan,
    p_lines: J([{ id: 1, name: 'Songkran event', cat: '', amt: 400000, reason: 'Lower' }]),
  });
  expect((await t.snap()).plans.find((x) => x.id === plan)).toMatchObject({ prj: id, st: 'SUBMITTED', vers: [{}, {}] });
});

test('the longest title and note can still be approved', async () => {
  const id = await make(),
    long = { note: 'n'.repeat(500) };
  await t.rpc(
    'submit_project',
    args(
      id,
      { ...head, title: 'T'.repeat(200) },
      lines.map((l) => ({ ...l, ...long })),
    ),
  );
  const { plan } = await t.rpc('approve_project', { p_actor: 'approver', p_project: id, p_version: 1, p_note: '' });
  const { reason } = (await t.snap()).plans.find((p) => p.id === plan).lines[0];
  expect(reason.length).toBe(500);
  expect(reason).toStartWith(id + ': TTT');
  expect(reason).toEndWith('n…');
});

test('a budget or a new name in a plan that waits cannot be asked for again', async () => {
  const plan = await t.rpc('create_plan', { ...mkt, p_company: 'Company A', p_year: 2026, p_lines: J([]) });
  await t.rpc('submit_plan', {
    ...mkt,
    p_plan: plan.id,
    p_lines: J([
      { id: 1, b: LAUNCH, amt: 950000, reason: '' },
      { id: 2, name: 'Songkran event', cat: '', amt: 1000, reason: 'New' },
    ]),
  });
  const id = await make();
  await refused('submit_project', args(id, head, [lines[1]]), 'IN_USE');
  await refused('submit_project', args(id, head, [{ ...lines[0], name: ' songkran EVENT ' }]), 'IN_USE');
  await t.rpc('return_plan', { ...acc, p_plan: plan.id, p_note: 'x' });
  expect(await t.rpc('submit_project', args(id, head, lines))).toEqual({ id, version: 1 });
});
