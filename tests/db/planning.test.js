import { beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import { freshDb } from './helper.js';

const TRAVEL = 'bgt_m0a7x4jp';
const BRAND = 'bgt_5fj0y7ke';
const EVENT = 'bgt_x81bs4mg';
const CLOUD = 'bgt_c4v8n1rt';
const LAPTOPS = 'bgt_w5n2c7bq';
const LICENSES = 'bgt_p93dz6hw';
const GL = 'Company A|D365BC:10300';
const mkt = { p_actor: 'manager-mkt' };
const it_ = { p_actor: 'manager-it' };
const acc = { p_actor: 'accounting' };

let t;
beforeAll(async () => {
  t = await freshDb();
}, 30000);
beforeEach(() => t.reset());

const plan = async (id) => (await t.snap()).plans.find((x) => x.id === id);
const adj = async (id) => (await t.snap()).adjs.find((x) => x.id === id);
const J = JSON.stringify;
const refused = async (fn, args, code) => {
  const before = await t.snap();
  expect([fn, await t.code(fn, args)]).toEqual([fn, code]);
  expect(await t.snap()).toEqual(before);
};
const close = async (y) => {
  await t.rpc('set_year_status', { ...acc, p_year: y, p_status: 'CLOSING', p_ack: false });
  await t.rpc('set_year_status', { ...acc, p_year: y, p_status: 'CLOSED', p_ack: true });
};

describe('plan', () => {
  const lines = [
    { id: 1, b: BRAND, amt: 735000, reason: '' },
    { id: 2, name: 'Influencers', cat: 'Advertising', cost: 'OPEX', amt: 300000, reason: 'New channel' },
  ];
  const make = (l = lines, y = 2027) => t.rpc('create_plan', { ...mkt, p_company: 'Company A', p_year: y, p_lines: J(l) });

  test('draft, sent, returned, sent again, approved', async () => {
    const { id } = await make();
    expect(id).toBe('PLN-004');
    expect(await plan(id)).toMatchObject({ st: 'DRAFT', dept: 'MKT', co: 'Company A', by: 'Siriporn Chaiwat', lines, vers: [] });
    expect(await t.rpc('submit_plan', { ...mkt, p_plan: id, p_lines: J(lines) })).toEqual({ id, version: 1 });
    await refused('save_plan', { ...mkt, p_plan: id, p_lines: J(lines) }, 'WRONG_STATUS');
    await refused('delete_plan', { ...mkt, p_plan: id }, 'WRONG_STATUS');
    await refused('return_plan', { ...acc, p_plan: id, p_note: '' }, 'INVALID');
    await t.rpc('return_plan', { ...acc, p_plan: id, p_note: 'Too high' });
    expect(await plan(id)).toMatchObject({ st: 'RETURNED', note: 'Too high' });

    const lower = [{ ...lines[0], amt: 700000 }, lines[1]];
    await t.rpc('save_plan', { ...mkt, p_plan: id, p_lines: J(lower) });
    expect((await t.rpc('submit_plan', { ...mkt, p_plan: id, p_lines: J(lower) })).version).toBe(2);
    let p = await plan(id);
    expect(p.dBy).toBeUndefined();
    expect(p.vers.map((v) => [v.n, v.st, v.lines[0].amt])).toEqual([
      [1, 'RETURNED', 735000],
      [2, 'SUBMITTED', 700000],
    ]);

    const review = J([{ id: 2, gl: GL, src: 'D365BC', appr: 250000 }]);
    await refused('approve_plan', { ...acc, p_plan: id, p_version: 1, p_lines: review, p_note: '' }, 'STALE');
    expect(await t.rpc('approve_plan', { ...acc, p_plan: id, p_version: 2, p_lines: review, p_note: '' })).toEqual({
      id,
      created: 1,
      updated: 1,
      total: 950000,
    });
    p = await plan(id);
    expect(p.st).toBe('APPROVED');
    expect(p.vers[1]).toMatchObject({ st: 'APPROVED', lines: lower });
    const s = await t.snap();
    const b = s.budgets.at(-1);
    expect(b).toMatchObject({ name: 'Influencers', gl: GL, owners: [{ t: 'department', n: 'MKT, Company A' }] });
    expect(b.attrs.filter((a) => a.v)).toEqual([
      { k: 'category', v: 'Advertising' },
      { k: 'costType', v: 'OPEX' },
    ]);
    expect(p.lines[1]).toMatchObject({ b: b.id, ok: true, appr: 250000, wasNew: true });
    expect((await t.bal(b.id, 2027)).amount).toBe(250000);
    expect((await t.bal(BRAND, 2027)).amount).toBe(700000);
  });

  test('partial approval needs a comment and at least one approved item', async () => {
    const no = (ids) =>
      J([...ids.map((id) => ({ id, ok: false })), ...[3, 4].filter((i) => !ids.includes(i)).map((id) => ({ id, gl: GL }))]);
    const a = { ...acc, p_plan: 'PLN-002', p_version: 2 };
    await refused('approve_plan', { ...a, p_lines: no([4]), p_note: ' ' }, 'INVALID');
    await refused('approve_plan', { ...a, p_lines: no([1, 2, 3, 4]), p_note: 'x' }, 'INVALID');
    await refused('approve_plan', { ...a, p_lines: '[]', p_note: '' }, 'INVALID'); // no G/L account chosen
    await refused(
      'approve_plan',
      {
        ...a,
        p_lines: J([
          { id: 3, gl: 'Company B|D365BC:10100' },
          { id: 4, ok: false },
        ]),
        p_note: 'x',
      },
      'INVALID',
    );
    expect(await t.rpc('approve_plan', { ...a, p_lines: no([4]), p_note: 'Later' })).toMatchObject({
      created: 1,
      updated: 2,
      total: 1800000,
    });
    expect((await plan('PLN-002')).lines[3]).toMatchObject({ id: 4, ok: false });
    expect((await t.snap()).budgets.some((b) => b.name === 'Monitoring tools')).toBe(false);
  });

  test('an amount set in the meantime is replaced, but not below what is used', async () => {
    const own = [{ id: 1, b: TRAVEL, amt: 499999, reason: '' }]; // 500,000 is held in 2027
    const { id } = await make(own);
    await t.rpc('submit_plan', { ...mkt, p_plan: id, p_lines: J(own) });
    await refused('approve_plan', { ...acc, p_plan: id, p_version: 1, p_lines: '[]', p_note: '' }, 'INSUFFICIENT');
    await t.rpc('approve_plan', { ...acc, p_plan: id, p_version: 1, p_lines: J([{ id: 1, appr: 600000 }]), p_note: '' });
    expect((await t.bal(TRAVEL, 2027)).amount).toBe(600000);
    expect((await t.snap()).ledger.at(-1)).toMatchObject({ t: 'ADJUST', amt: 100000, ref: id });
  });

  test('a new year opens when its first plan is approved', async () => {
    const { id } = await make(lines.slice(0, 1), 2028);
    await t.rpc('submit_plan', { ...mkt, p_plan: id, p_lines: J(lines.slice(0, 1)) });
    expect((await t.snap()).years[2028]).toBeUndefined();
    await t.rpc('approve_plan', { ...acc, p_plan: id, p_version: 1, p_lines: '[]', p_note: '' });
    expect((await t.snap()).years[2028]).toBe('OPEN');
    await refused('create_plan', { ...mkt, p_company: 'Company A', p_year: 2030, p_lines: '[]' }, 'INVALID');
    await refused('create_plan', { ...mkt, p_company: 'Company A', p_year: 2025, p_lines: '[]' }, 'YEAR_NOT_OPEN');
  });

  test('a draft may be unfinished, a sent plan may not', async () => {
    const { id } = await make([{ id: 1, name: '', cat: '', cost: 'OPEX', amt: 0, reason: '' }]);
    const send = (l) => ({ ...mkt, p_plan: id, p_lines: J(l) });
    const nw = lines[1];
    await refused('submit_plan', send([]), 'INVALID');
    await refused('submit_plan', send([{ ...nw, name: ' ' }]), 'INVALID');
    await refused('submit_plan', send([{ ...nw, amt: 0 }]), 'INVALID');
    await refused('submit_plan', send([{ ...nw, reason: '' }]), 'INVALID');
    await refused('submit_plan', send([{ ...nw, name: 'brand' }]), 'NAME_TAKEN');
    await refused('submit_plan', send([nw, { ...nw, id: 9, name: 'INFLUENCERS ' }]), 'NAME_TAKEN');
    for (const bad of [
      [{ ...nw, amt: '5' }],
      [{ ...nw, amt: -5 }],
      [{ ...nw, amt: 1.001 }],
      [{ ...nw, cat: 'Nope' }],
      [nw, nw],
      [lines[0], { ...lines[0], id: 7 }],
      [{ id: 1, b: CLOUD, amt: 5, reason: '' }], // IT budget
      ['x'],
    ])
      await refused('save_plan', send(bad), 'INVALID');
    await refused('save_plan', { ...mkt, p_plan: id, p_lines: '{}' }, 'INVALID');
    await t.rpc('delete_plan', { ...mkt, p_plan: id });
    expect(await plan(id)).toBeUndefined();
  });

  test('the browser cannot smuggle in decisions', async () => {
    const { id } = await make([{ ...lines[1], ok: true, appr: 9, gl: GL, wasNew: true, x: 1 }]);
    expect((await plan(id)).lines).toEqual([lines[1]]);
  });

  test('roles and departments', async () => {
    await refused('create_plan', { ...it_, p_company: 'Company B', p_year: 2027, p_lines: '[]' }, 'FORBIDDEN');
    await refused('create_plan', { ...acc, p_company: 'Company A', p_year: 2027, p_lines: '[]' }, 'FORBIDDEN');
    await refused('save_plan', { ...it_, p_plan: 'PLN-003', p_lines: '[]' }, 'FORBIDDEN');
    await refused('submit_plan', { ...it_, p_plan: 'PLN-003', p_lines: J(lines) }, 'FORBIDDEN');
    await refused('approve_plan', { ...it_, p_plan: 'PLN-002', p_version: 2, p_lines: '[]', p_note: '' }, 'FORBIDDEN');
    await refused('return_plan', { ...acc, p_plan: 'PLN-003', p_note: 'x' }, 'WRONG_STATUS');
    await refused('return_plan', { ...acc, p_plan: 'PLN-999', p_note: 'x' }, 'NOT_FOUND');
  });

  test('a budget is in one sent plan per year', async () => {
    const own = [{ id: 1, b: LAPTOPS, amt: 5, reason: '' }];
    const { id } = await t.rpc('create_plan', { ...it_, p_company: 'Company A', p_year: 2027, p_lines: J(own) });
    await refused('submit_plan', { ...it_, p_plan: id, p_lines: J(own) }, 'IN_USE');
  });
});

describe('adjustment', () => {
  const sum = async () => (await adj('ADJ-001')).vers.at(-1);

  test('return keeps "from", and a new line gets one', async () => {
    await t.rpc('return_adjustment', { ...acc, p_adjustment: 'ADJ-001', p_note: 'Why?' });
    let x = await adj('ADJ-001');
    expect(x.st).toBe('RETURNED');
    expect(x.lines.map((l) => l.from)).toEqual([1200000, 600000, 800000]);
    const { id } = await t.rpc('create_adjustment', { ...mkt, p_company: 'Company A', p_year: 2026 });
    await t.rpc('save_adjustment', {
      ...mkt,
      p_adjustment: id,
      p_lines: J([{ b: EVENT, amt: 0, note: '', from: 1, done: 5 }]),
      p_reason: '',
    });
    expect((await adj(id)).lines).toEqual([{ b: EVENT, from: 400000, amt: 0, note: '' }]);
  });

  test('approval applies the difference to the latest amount', async () => {
    await t.rpc('set_budget_amount', { ...acc, p_budget: CLOUD, p_year: 2026, p_amount: 1250000, p_expected: 1200000, p_reason: '' });
    const v1 = await sum();
    expect(await t.rpc('approve_adjustment', { ...acc, p_adjustment: 'ADJ-001', p_version: 1, p_lines: '[]', p_note: '' })).toEqual({
      id: 'ADJ-001',
      changed: 3,
      net: 0,
    });
    expect((await t.bal(CLOUD, 2026)).amount).toBe(1350000);
    expect((await t.bal(LAPTOPS, 2026)).amount).toBe(450000);
    expect((await adj('ADJ-001')).lines.map((l) => l.done)).toEqual([100000, -150000, 50000]);
    expect((await sum()).lines).toEqual(v1.lines);
    await refused('approve_adjustment', { ...acc, p_adjustment: 'ADJ-001', p_version: 1, p_lines: '[]', p_note: '' }, 'WRONG_STATUS');
  });

  test('Accounting may change or reject single budgets', async () => {
    const a = { ...acc, p_adjustment: 'ADJ-001', p_version: 1 };
    const l = J([
      { b: CLOUD, appr: 1210000 },
      { b: LICENSES, ok: false },
    ]);
    await refused('approve_adjustment', { ...a, p_lines: l, p_note: '' }, 'INVALID');
    await refused('approve_adjustment', { ...a, p_version: 0, p_lines: l, p_note: 'x' }, 'STALE');
    await refused('approve_adjustment', { ...a, p_lines: J([{ b: CLOUD, appr: 1199999 }]), p_note: '' }, 'INSUFFICIENT');
    expect(await t.rpc('approve_adjustment', { ...a, p_lines: l, p_note: 'Enough seats' })).toMatchObject({ changed: 2, net: -140000 });
    expect((await t.bal(LICENSES, 2026)).amount).toBe(800000);
    expect((await adj('ADJ-001')).lines[2]).toMatchObject({ ok: false, done: 0 });
  });

  test('sending again makes version 2 with fresh "from" and drops unchanged budgets', async () => {
    await t.rpc('set_budget_amount', { ...acc, p_budget: BRAND, p_year: 2026, p_amount: 650000, p_expected: 700000, p_reason: '' });
    const l = [
      { b: BRAND, amt: 600000, note: '' },
      { b: EVENT, amt: 400000, note: 'same' },
    ];
    const r = await t.rpc('submit_adjustment', { ...mkt, p_adjustment: 'ADJ-002', p_lines: J(l), p_reason: 'Events' });
    expect(r.version).toBe(2);
    const x = await adj('ADJ-002');
    expect(x.lines).toEqual([{ b: BRAND, from: 650000, amt: 600000, note: '' }]);
    expect(x.vers[0]).toMatchObject({ st: 'RETURNED', reason: 'Brand campaign finished early' });
    expect(x.vers[0].lines.length).toBe(3);
  });

  test('refuses bad requests', async () => {
    const send = (o) => ({ ...mkt, p_adjustment: 'ADJ-002', p_lines: J([{ b: BRAND, amt: 600000, note: '' }]), p_reason: 'r', ...o });
    await refused('submit_adjustment', send({ p_reason: ' ' }), 'INVALID');
    await refused('submit_adjustment', send({ p_lines: '[]' }), 'INVALID');
    await refused('submit_adjustment', send({ p_lines: J([{ b: BRAND, amt: 405499, note: '' }]) }), 'INSUFFICIENT');
    await refused('submit_adjustment', send({ p_lines: J([{ b: CLOUD, amt: 5, note: '' }]) }), 'INVALID');
    await refused('submit_adjustment', send({ p_lines: J([{ amt: 5, note: '' }]) }), 'NOT_FOUND');
    await refused('submit_adjustment', send({ p_actor: 'manager-it' }), 'FORBIDDEN');
    await refused('delete_adjustment', { ...mkt, p_adjustment: 'ADJ-002' }, 'WRONG_STATUS');
    await refused('create_adjustment', { ...mkt, p_company: 'Company A', p_year: 2025 }, 'YEAR_NOT_OPEN');
  });

  test('a budget is in one sent request per year', async () => {
    const { id } = await t.rpc('create_adjustment', { ...it_, p_company: 'Company A', p_year: 2026 });
    const l = J([{ b: LAPTOPS, amt: 500000, note: '' }]);
    await refused('submit_adjustment', { ...it_, p_adjustment: id, p_lines: l, p_reason: 'r' }, 'IN_USE');
    await t.rpc('return_adjustment', { ...acc, p_adjustment: 'ADJ-001', p_note: 'x' });
    await t.rpc('submit_adjustment', { ...it_, p_adjustment: id, p_lines: l, p_reason: 'r' });
  });

  test('a closed year stops sending and applying, not returning', async () => {
    await close(2026);
    await refused('approve_adjustment', { ...acc, p_adjustment: 'ADJ-001', p_version: 1, p_lines: '[]', p_note: '' }, 'YEAR_NOT_OPEN');
    const l = J([{ b: BRAND, amt: 600000, note: '' }]);
    await refused('submit_adjustment', { ...mkt, p_adjustment: 'ADJ-002', p_lines: l, p_reason: 'r' }, 'YEAR_NOT_OPEN');
    await t.rpc('return_adjustment', { ...acc, p_adjustment: 'ADJ-001', p_note: 'Year closed' });
  });
});

describe('prepare year', () => {
  const go = (amounts, end = [], y = 2027) => ({ ...acc, p_year: y, p_amounts: amounts, p_end: end });

  test('sets and ends budgets in one step', async () => {
    expect(await t.rpc('prepare_year', go({ [BRAND]: 700000, [LAPTOPS]: 1.5 }, [EVENT]))).toEqual({ year: 2027, set: 2, ended: 1 });
    expect((await t.bal(LAPTOPS, 2027)).amount).toBe(1.5);
    expect((await t.snap()).budgets.find((b) => b.id === EVENT).last).toBe(2026);
    await refused('prepare_year', go({ [EVENT]: 5 }), 'INVALID');
  });

  test('is all or nothing', async () => {
    await refused('prepare_year', go({ [BRAND]: 700000, [TRAVEL]: 5 }), 'STALE');
    await refused('prepare_year', go({ [BRAND]: 700000, [LAPTOPS]: 0 }), 'INVALID');
    await refused('prepare_year', go({ [BRAND]: 700000 }, [BRAND]), 'INVALID');
    await refused('prepare_year', go({ [BRAND]: 700000 }, [TRAVEL]), 'STALE');
    await refused('prepare_year', go({ bgt_nope: 1 }), 'NOT_FOUND');
    await refused('prepare_year', go({}), 'INVALID');
    await refused('prepare_year', go({ [BRAND]: 1 }, [], 2029), 'INVALID');
    await refused('prepare_year', go({ [BRAND]: 1 }, [], 2025), 'YEAR_NOT_OPEN');
    await refused('prepare_year', { ...go({ [BRAND]: 1 }), ...mkt }, 'FORBIDDEN');
  });

  test('opens the next new year', async () => {
    await t.rpc('prepare_year', go({ [BRAND]: 1 }, [], 2028));
    expect((await t.snap()).years[2028]).toBe('OPEN');
  });
});

test('the owners decide which department manager can plan a budget', async () => {
  const owned = async (co, ...owners) => {
    const { id } = await t.rpc('create_budget', {
      ...acc,
      p_name: 'Owned ' + Math.random(),
      p_company: co,
      p_gl: co + '|D365BC:10100',
      p_owners: J(owners),
      p_attrs: J([]),
      p_year: 2026,
      p_amount: 1000,
    });
    return id;
  };
  const plans = async (actor, co, b) => {
    const args = { p_actor: actor, p_company: co, p_year: 2027, p_lines: J([{ id: 1, b, amt: 5, reason: '' }]) };
    const r = await t.code('create_plan', args);
    return r === 'NO ERROR' ? true : r;
  };
  const dep = (n) => ({ t: 'department', n });
  const person = { t: 'person', n: 'Pakorn Wattanakul' }; // MKT, Company A

  const byPerson = await owned('Company A', person);
  expect(await plans('manager-mkt', 'Company A', byPerson)).toBe(true);
  expect(await plans('manager-it', 'Company A', byPerson)).toBe('INVALID');

  const shared = await owned('Company A', dep('IT, Company A'), dep('MKT, Company A'));
  expect(await plans('manager-mkt', 'Company A', shared)).toBe(true);
  expect(await plans('manager-it', 'Company A', shared)).toBe(true);

  const whole = await owned('Company A', { t: 'company', n: 'Company A' });
  expect(await plans('manager-mkt', 'Company A', whole)).toBe('INVALID');

  // Used by a department of another company: it stays out of that manager's requests.
  const other = await owned('Company B', dep('MKT, Company A'));
  expect(await plans('manager-mkt', 'Company A', other)).toBe('INVALID');
  expect(await plans('manager-mkt', 'Company B', other)).toBe('INVALID');
});

describe('attributes', () => {
  const save = (p_key, p_definition, o = acc) => ({ ...o, p_key, p_definition });
  const region = { k: 'region', type: 'list', opts: ['TH', 'SG'] };
  const cats = ['Advertising', 'Cloud', 'Equipment', 'Logistics', 'Software', 'Training', 'Travel'];

  test('create, rename, use, protect, remove', async () => {
    await t.rpc('save_attribute', save(null, { k: 'channel', type: 'text', opts: ['ignored'] }));
    expect((await t.snap()).adefs.at(-1)).toEqual({ k: 'channel', type: 'text', opts: [] });
    await t.rpc('save_attribute', save('region', { ...region, k: 'area' }));
    const b = (await t.snap()).budgets.find((x) => x.id === LAPTOPS);
    await t.rpc('update_budget', {
      ...acc,
      p_budget: b.id,
      p_name: b.name,
      p_company: b.co,
      p_gl: b.gl,
      p_owners: J(b.owners),
      p_attrs: J([...b.attrs, { k: 'area', v: 'TH' }]),
    });
    await refused('save_attribute', save('area', region), 'LOCKED');
    await refused('save_attribute', save('area', { k: 'area', type: 'list', opts: ['SG'] }), 'IN_USE');
    await refused('remove_attribute', { ...acc, p_key: 'area' }, 'IN_USE');
    await t.rpc('save_attribute', save('area', { k: 'area', type: 'list', opts: ['TH', 'VN'] }));
    await t.rpc('remove_attribute', { ...acc, p_key: 'channel' });
  });

  test('default attributes keep their name, type and used options', async () => {
    await t.rpc('save_attribute', save('category', { k: 'category', type: 'list', opts: [...cats, 'Events'] }));
    await refused('save_attribute', save('category', { k: 'cat', type: 'list', opts: cats }), 'LOCKED');
    await refused('save_attribute', save('category', { k: 'category', type: 'list', opts: cats.slice(1) }), 'IN_USE');
    await refused('remove_attribute', { ...acc, p_key: 'costType' }, 'LOCKED');
  });

  test('refuses bad definitions', async () => {
    await refused('save_attribute', save(null, { ...region, k: 'Region' }), 'NAME_TAKEN');
    await refused('save_attribute', save(null, { ...region, k: '1x' }), 'INVALID');
    await refused('save_attribute', save(null, { ...region, k: 'x', opts: [] }), 'INVALID');
    await refused('save_attribute', save(null, { ...region, k: 'x', opts: ['A', 'a '] }), 'INVALID');
    await refused('save_attribute', save(null, { k: 'x', type: 'number' }), 'INVALID');
    await refused('save_attribute', save('nope', region), 'NOT_FOUND');
    await refused('save_attribute', save(null, { ...region, k: 'x' }, mkt), 'FORBIDDEN');
  });
});
