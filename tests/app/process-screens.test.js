import { beforeAll, beforeEach, expect, mock, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { freshDb } from '../db/helper.js';

const calls = [];
mock.module('../../src/server/actions.js', () => ({
  callDatabase: async (fn, args) => {
    calls.push([fn, args]);
    return { ok: false };
  },
}));

const EVENT = 'bgt_h6q3w0vn';
let t, App;
beforeAll(async () => {
  t = await freshDb();
  App = (await import('../../src/BudgetApp.jsx')).default;
}, 30000);
beforeEach(() => {
  calls.length = 0;
  return t.reset();
});

const make = async (state) => {
  const app = new App({ snapshot: await t.snap() });
  app.state = { ...app.state, ...state };
  return app;
};
const view = async (state) => (await make(state)).renderVals();
const html = async (state) => renderToStaticMarkup((await make(state)).render());
// Presses a button of the screen and does in the database what it would have sent.
const press = async (run) => {
  run();
  await Bun.sleep(0);
  return t.rpc(...calls.at(-1));
};

test('three menus, and every role reaches Process', async () => {
  for (const role of ['accounting', 'owner', 'approver', 'viewer', 'procurement', 'manager-mkt', 'manager-it']) {
    const { nav } = await view({ role });
    expect(nav.filter((n) => n.group === 'Process').map((n) => n.label)).toEqual([
      'Purchase request (PR)',
      'Purchase order (PO)',
      'Goods receipt (GR)',
    ]);
    for (const screen of ['pr', 'po', 'gr']) expect(await html({ role, screen })).toContain('<h1');
  }
  const { nav } = await view({ role: 'procurement' });
  expect(nav.filter((n) => n.group === 'Budget').map((n) => n.label)).toEqual(['Budget list', 'Budget Summary', 'History']);
  expect((await view({ role: 'accounting' })).nav[0]).toMatchObject({ label: 'Project', group: '' });
});

test('owners see their own requests, managers those of their department', async () => {
  const ids = async (role) => (await view({ role, screen: 'pr' })).pc.rows.map((r) => r.id);
  expect(await ids('owner')).toEqual(['PR-0366']);
  expect(await ids('manager-mkt')).toEqual(['PR-0366']);
  expect(await ids('manager-it')).toEqual(['PR-0402']);
  expect(await ids('viewer')).toEqual(['PR-0402', 'PR-0366']);
  expect((await view({ role: 'manager-it', screen: 'pr', pcId: 'PR-0366' })).pc.one).toBe(undefined);
});

test('the form says what is over budget, line by line', async () => {
  const pcF = (lines, o) => ({ title: 'Event', vendor: 'Vendor A', need: '', note: '', y: 2026, lines, ...o });
  const one = { item: 'Stage', qty: 1, price: 100000, b: EVENT };
  const { form } = (await view({ role: 'owner', screen: 'pr', pcF: pcF([one, one]) })).pc; // 113,700 available
  expect([form.bad, form.total]).toEqual([false, '200,000']);
  expect(form.lines.map((l) => l.over)).toEqual(['', '86,300 over budget']);
  expect(form.budgets.find((b) => b.id === EVENT).label).toBe('Event travel');
  expect(form.lines.map((l) => [l.amt, l.room])).toEqual([
    ['100,000', '113,700'],
    ['100,000', '13,700'],
  ]);
  expect(form.over).toMatchObject({ total: '86,300', rows: [{ id: EVENT, amt: '200,000', av: '113,700', over: '86,300' }] });
  // The summary does not wait for the rest of the form.
  const untitled = pcF([one, one], { title: '' });
  expect((await view({ role: 'owner', screen: 'pr', pcF: untitled })).pc.form).toMatchObject({ bad: true, over: { total: '86,300' } });
  expect(await html({ role: 'owner', screen: 'pr', pcF: untitled })).toContain('aria-label="Over budget"');
  expect((await view({ role: 'owner', screen: 'pr', pcF: pcF([one]) })).pc.form.over).toBeFalsy();
  expect((await view({ role: 'owner', screen: 'pr', pcF: pcF([{ ...one, b: '' }]) })).pc.form.bad).toBe(true);
  const { id, over } = await press(form.go);
  expect([id, over]).toEqual(['PR-0403', 86300]);
  // A form of the owner is not shown to anyone else.
  expect((await view({ role: 'viewer', screen: 'pr', pcF: pcF([one]) })).pc.form).toBe(undefined);
});

test('every step is a button of the right role, and Next follows', async () => {
  const next = async () => (await view({ role: 'viewer', screen: 'pr', pcId: 'PR-0403' })).pc.one.next;
  await t.rpc('submit_purchase_request', {
    p_actor: 'owner',
    p_title: 'Event',
    p_vendor: 'Vendor B',
    p_year: 2026,
    p_needed: null,
    p_note: '',
    p_lines: [{ item: 'Banner', qty: 4, price: 10000, b: EVENT }],
  });
  expect(await next()).toBe('Manager approves or rejects');
  expect((await view({ role: 'manager-mkt' })).nav.find((n) => n.label.includes('PR')).count).toBe('1');
  await press((await view({ role: 'manager-mkt', screen: 'pr', pcId: 'PR-0403' })).pc.one.decide.yes);
  expect(await next()).toBe('Procurement puts it in an order');

  const buy = { role: 'procurement', screen: 'po' };
  const pool = async (pcSel) => (await view({ ...buy, pcSel })).pc.pool.find((g) => g.title === 'Vendor B');
  expect((await pool()).off).toBe(true);
  expect((await pool({ 'PR-0403-1': { qty: 5, price: 10000 } })).off).toBe(true);
  expect((await pool({ 'PR-0403-1': { qty: 4, price: 10001 } })).lines[0].err).toContain('new request');
  await press((await pool({ 'PR-0403-1': { qty: 4, price: 9000 } })).go);
  const at = { pcId: 'PO-0001' };
  expect(await next()).toBe('Procurement sends PO-0001 to the vendor');
  await press((await view({ ...buy, ...at })).pc.one.send);
  expect(await next()).toBe('Requester receives PO-0001');
  const { form } = (await view({ role: 'owner', screen: 'gr', ...at })).pc;
  expect(form.lines[0]).toMatchObject({ max: '4', qty: '4' });
  await press(form.go);
  expect(await next()).toBe('The ERP sends the invoice, then Accounting matches it in Settle');

  const early = (await view({ ...buy, ...at })).pc.one.end;
  expect([early.close.off, early.close.warn, early.cancel]).toEqual([true, ['PR-0403-1: invoices cover 0 of 36,000 received'], false]);
  // Only Accounting gets the invoice button, once for what arrived.
  const books = async () => (await view({ role: 'accounting', screen: 'po', ...at })).pc.one.invoice;
  expect((await view({ ...buy, ...at })).pc.one.invoice).toBe(null);
  expect((await books()).cta).toBe('Simulate ERP invoice, 36,000 THB');
  const { id: stId } = await press((await books()).go);
  expect(calls.at(-1)[1]).toMatchObject({ p_company: 'Company A', p_vendor: 'Vendor B', p_amount: 36000, p_reference: 'PO-0001' });
  expect((await books()).cta).toBe('Match INV-PO-0001-1 in Settle');
  expect(await next()).toBe('Accounting matches INV-PO-0001-1 in Settle');
  await press((await view({ role: 'accounting', screen: 'settle', stId })).st.pick.go);
  expect(await next()).toBe('Procurement closes PO-0001');
  expect(await books()).toBe(false);
  const ready = (await view({ ...buy, ...at })).pc.one.end.close;
  expect([ready.off, ready.warn, ready.msg]).toEqual([false, [], '4,000 goes back to the budget.']);
  expect(await press(ready.go)).toEqual({ id: 'PO-0001', returned: 4000 });
  expect(await next()).toBe('Finished');

  const [m] = (await view({ role: 'viewer', screen: 'po', ...at })).pc.one.map;
  expect([m.budget.title, m.line.title, m.orders[0].po.title, m.orders[0].grs[0].title, m.orders[0].invs[0].title]).toEqual([
    'Event travel',
    'PR-0403-1',
    'PO-0001',
    'GR-0001',
    'INV-PO-0001-1',
  ]);
  for (const [screen, pcId] of [
    ['pr', 'PR-0403'],
    ['po', 'PO-0001'],
    ['gr', ''],
  ])
    // prettier-ignore
    expect(await html({ role: 'procurement', screen, pcId })).toContain('PO-0001');
});

test('the map finds approved projects through the budget', async () => {
  const map = async () => (await view({ role: 'accounting', screen: 'pr', pcId: 'PR-0366' })).pc.one.map[0].projects;
  expect(await map()).toEqual([]);
  const snap = await t.snap(),
    prj = snap.projects.find((p) => p.id === 'PRJ-001');
  const use = (id) => ({ ...prj, id, st: 'APPROVED', lines: [{ id: 1, act: 'USE', b: 'bgt_2tr9e5cd', amt: 1 }] });
  const projects = [use('PRJ-001'), use('PRJ-009'), { ...use('PRJ-010'), y: 2027 }];
  const both = (await view({ role: 'accounting', screen: 'pr', pcId: 'PR-0366', projects })).pc.one.map[0].projects;
  expect(both.map((p) => [p.title, p.shared])).toEqual([
    ['PRJ-001', 'Shared budget'],
    ['PRJ-009', 'Shared budget'],
  ]);
});

test('a reservation of a request is closed in Process only', async () => {
  const { us } = await view({ role: 'owner', screen: 'use', y: 2026, eId: 'RSV-2136' });
  expect(us.rows.find((r) => r.id === 'RSV-2136')).toMatchObject({ canR: false, canE: false, mgd: true });
  expect(us.eOn).toBe(false);
  const { fx } = await view({ role: 'accounting', screen: 'fiscal', y: 2026 });
  expect(fx.list.find((r) => r.id === 'RSV-2136').rel).toBe(null);
});

test('a closed menu hides its pages and shows what waits in them', async () => {
  const at = { role: 'procurement', screen: 'po' };
  const find = async (o) => (await view({ ...at, ...o })).menus.find((m) => m.label === 'Process');
  expect(await find()).toMatchObject({ open: true, cur: false, count: '' });
  expect(await find({ navShut: { Process: true } })).toMatchObject({ open: false, cur: true, count: '2' });
  const page = await html({ ...at, navShut: { Process: true } });
  expect([page.includes('Goods receipt (GR)'), page.includes('Budget list')]).toEqual([false, true]);
});

test('an invoice of another G/L source does not count for the order, and Settle says why', async () => {
  const p = { p_actor: 'procurement' };
  await t.rpc('issue_purchase_order', { ...p, p_lines: [{ l: 'PR-0366-1', qty: 5, price: 30000 }] });
  await t.rpc('send_purchase_order', { ...p, p_order: 'PO-0001' });
  await t.rpc('receive_goods', { ...p, p_order: 'PO-0001', p_note: '', p_lines: [{ l: 'PO-0001-1', qty: 5 }] });
  await t.rpc('receive_invoice', { p_actor: 'accounting', p_provider: 'Peak', p_company: 'Company A', p_external_id: 'x', p_number: 'INV-X', p_vendor: 'Vendor A', p_date: '2026-12-30', p_amount: 150000, p_reference: 'PO-0001' }); // prettier-ignore
  const { one } = (await view({ role: 'accounting', screen: 'po', pcId: 'PO-0001' })).pc;
  expect(one.invoice.cta).toBe('Simulate ERP invoice, 150,000 THB');
  expect(one.invoice.hint).toContain('INV-X (Company A, Peak) cannot be used, because this order is Company A, D365BC.');
  expect(one.map[0].orders[0].invs).toEqual([]);
  const stId = (await t.snap()).invs.at(-1).id;
  expect((await view({ role: 'accounting', screen: 'settle', stId })).st.pick.warn).toBe(
    'PO-0001 is Company A, D365BC, but this invoice is Company A, Peak. It cannot be matched to it.',
  );
});

test('lists split into in progress and finished, and an order says who has to act', async () => {
  const p = { p_actor: 'procurement' };
  const orders = async (role) => (await view({ role, screen: 'po', pcTab: 'orders' })).pc;
  const todo = async (role) => (await orders(role)).rows.map((r) => r.todo);
  const all = async () => Promise.all(['procurement', 'owner', 'accounting', 'viewer'].map(todo));
  await t.rpc('issue_purchase_order', { ...p, p_lines: [{ l: 'PR-0366-1', qty: 5, price: 30000 }] });
  expect(await all()).toEqual([['Send to vendor'], [''], [''], ['']]);
  expect((await orders('procurement')).tabs.map((k) => k.count)).toEqual([0, 1]);
  await t.rpc('send_purchase_order', { ...p, p_order: 'PO-0001' });
  expect(await all()).toEqual([[''], ['Receive goods'], [''], ['']]);
  const { waiting } = (await view({ role: 'viewer', screen: 'gr' })).pc;
  expect(waiting.map((r) => [r.id, r.items, r.pick])).toEqual([['PO-0001', 'Display screen: 0 of 5 received', null]]);
  await t.rpc('receive_goods', { ...p, p_order: 'PO-0001', p_note: '', p_lines: [{ l: 'PO-0001-1', qty: 5 }] });
  expect(await all()).toEqual([[''], [''], ['Simulate ERP invoice'], ['']]);
  expect((await view({ role: 'viewer', screen: 'gr' })).pc.waiting).toEqual([]);
  await press((await view({ role: 'accounting', screen: 'po', pcId: 'PO-0001' })).pc.one.invoice.go);
  expect(await all()).toEqual([[''], [''], ['Match invoice'], ['']]);
  await press((await view({ role: 'accounting', screen: 'settle', stId: (await t.snap()).invs.at(-1).id })).st.pick.go);
  expect(await all()).toEqual([['Close PO'], [''], [''], ['']]);
  expect(await html({ role: 'procurement', screen: 'po', pcTab: 'orders' })).toContain('1 order needs your action');
  await t.rpc('close_purchase_order', { ...p, p_order: 'PO-0001', p_note: '' });
  expect((await orders('procurement')).rows.map((r) => [r.todo, r.done])).toEqual([['', true]]);
  const { rows } = (await view({ role: 'viewer', screen: 'pr' })).pc;
  expect(rows.map((r) => [r.id, r.done])).toEqual([
    ['PR-0402', false],
    ['PR-0366', true],
  ]);
});

test('the map of a budget shows money in, money out and every request', async () => {
  const at = { role: 'accounting', screen: 'detail', y: 2026, tab: 'map' };
  const map = async (o) => (await view({ ...at, ...o })).tab.map;
  const money = (list) => list.map((k) => [k.node.kind, k.node.title, k.node.delta]);
  const m = await map({ bid: EVENT });
  const from = m.into.find((k) => k.node.kind === 'TRF-013, from budget').node;
  expect(from.delta).toBe('+50,000');
  expect(typeof from.open).toBe('function');
  const giver = await map({ bid: 'bgt_2tr9e5cd' });
  expect(money(giver.out)).toEqual([['TRF-013, to budget', m.budget.title, '−50,000'.replace('−', giver.out[0].node.delta[0])]]);
  const line = giver.requests.find((r) => r.line.title === 'PR-0366-1');
  expect(line.line.extra).toBe('RSV-2136 HELD');
  // The amounts of the map add up to the amount of the budget.
  const snap = await t.snap(),
    n = (x) => Number(x.replace(/[^0-9]/g, '')) * (/^[+0-9]/.test(x) ? 1 : -1);
  for (const b of snap.budgets) {
    const k = await map({ bid: b.id });
    const total = [...k.into, ...k.out].reduce((a, x) => a + n(x.node.delta), 0);
    expect(total).toBe(n(k.budget.facts[0][1]));
    expect(k.requests.length).toBe(snap.resv.filter((r) => r.b === b.id && r.y === 2026).length);
    expect(await html({ ...at, bid: b.id })).toContain('aria-label="Map"');
  }
  const projects = snap.projects.map((p) => ({ ...p, st: 'APPROVED' }));
  expect((await map({ bid: EVENT, projects })).into.at(-1).node).toMatchObject({ title: 'PRJ-001', extra: 'Uses it as is' });
  const transfers = snap.transfers.map((x) => (x.id === 'TRF-013' ? { ...x, prj: 'PRJ-001' } : x));
  expect((await map({ bid: EVENT, transfers })).into.find((k) => k.project).project.title).toBe('PRJ-001');
});

test('the chart places every card without overlap, and a branch can be closed', async () => {
  const { budgetRoots, layout } = await import('../../src/chart.js');
  for (const b of (await t.snap()).budgets) {
    const m = (await view({ role: 'accounting', screen: 'detail', y: 2026, tab: 'map', bid: b.id })).tab.map,
      roots = budgetRoots(m);
    const { cards, frames, lines } = layout(roots, () => false);
    const inside = frames.flatMap((f) => cards.filter((c) => c.y === f.y + 40 && c.x >= f.x && c.x + 232 <= f.x + f.w));
    expect(new Set(cards.map((c) => c.id)).size).toBe(cards.length);
    expect(lines.length).toBe(cards.length - 1 + frames.length - inside.length);
    for (const [i, p] of cards.entries())
      for (const q of cards.slice(i + 1)) expect(Math.abs(p.x - q.x) >= 232 || p.y + p.h <= q.y || q.y + q.h <= p.y).toBe(true);
    const shut = layout(roots, (id) => id === roots[0].id || id === roots[0].id + '^');
    expect(shut.cards.length).toBe(1);
  }
});

test('the map frames the items of one request, per budget', async () => {
  const { budgetRoots, itemRoots, layout } = await import('../../src/chart.js');
  const TRAVEL = 'bgt_m0a7x4jp',
    item = (name, b) => ({ item: name, qty: 1, price: 1000, b });
  await t.rpc('submit_purchase_request', {
    p_actor: 'owner',
    p_title: 'Event',
    p_vendor: 'Vendor A',
    p_year: 2026,
    p_needed: null,
    p_note: '',
    p_lines: [item('Stage', EVENT), item('Hotel', TRAVEL), item('Sound', EVENT)],
  });
  const { one } = (await view({ role: 'owner', screen: 'pr', pcId: 'PR-0403' })).pc;
  const { frames, cards, lines } = layout(itemRoots(one.map), () => false);
  expect(frames.map((f) => [f.name, f.title, f.text])).toEqual([
    ['PR-0403', 'Event', '2 of 3 items, 2,000'],
    ['PR-0403', 'Event', '1 of 3 items, 1,000'],
  ]);
  expect(typeof frames[0].open).toBe('function');
  const items = cards.filter((c) => c.node.title?.startsWith('PR-0403-'));
  expect(items.map((c) => c.node.title)).toEqual(['PR-0403-1', 'PR-0403-3', 'PR-0403-2']);
  for (const [i, f] of [0, 0, 1].entries()) {
    const c = items[i],
      box = frames[f];
    expect(c.x >= box.x && c.x + 232 <= box.x + box.w && c.y >= box.y && c.y + c.h <= box.y + box.h).toBe(true);
  }
  // The budget leads to the frame, not to each item.
  expect(lines.filter((l) => l.y1 === 112 && l.y2 === frames[0].y).length).toBe(2);
  const { map } = (await view({ role: 'accounting', screen: 'detail', y: 2026, tab: 'map', bid: EVENT })).tab;
  const all = layout(budgetRoots(map), () => false).frames;
  expect(all.map((f) => [f.name, f.text])).toEqual([['PR-0403', '2 of 3 items, 2,000']]);
  expect(new Set(all.map((f) => f.id)).size).toBe(all.length);
  expect(await html({ role: 'owner', screen: 'pr', pcId: 'PR-0403' })).toContain('aria-label="Open PR-0403"');
});
