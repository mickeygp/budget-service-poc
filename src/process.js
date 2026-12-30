// Purchase requests, orders and receipts: what the screen shows and checks. The database decides.

export const VENDORS = ['Vendor A', 'Vendor B', 'Vendor C', 'Vendor D', 'Vendor X']; // sample until a vendor list is connected

const cents = (n) => Math.round(n * 100) / 100;
export const sum = (xs, f) => cents(xs.reduce((a, x) => a + f(x), 0));
export const total = (lines) => sum(lines, (l) => l.qty * l.price);

// Request lines against what their budgets have available ({budget: amount}), in line order as the database reserves them.
// room: what is left for the line, null without a budget. budgets: only those that are over.
export function checkBudgets(lines, available) {
  const room = Object.fromEntries(Object.entries(available).map(([b, av]) => [b, Math.max(av, 0)])),
    totals = new Map();
  const checked = lines.map(({ b, qty, price }) => {
    const amt = cents(qty * price);
    if (!(b in room)) return { amt, room: null, over: 0 };
    const left = room[b],
      over = cents(Math.max(amt - left, 0)),
      t = totals.get(b) || { b, amt: 0, av: left, over: 0 };
    room[b] = cents(left - amt + over);
    totals.set(b, { ...t, amt: cents(t.amt + amt), over: cents(t.over + over) });
    return { amt, room: left, over };
  });
  return { lines: checked, budgets: [...totals.values()].filter((t) => t.over) };
}

const isOpen = (r) => r.st === 'HELD' || r.st === 'PENDING_APPROVAL';
export const same = (a, b) => !!a && !!b && a.toLowerCase() === b.toLowerCase();

// Who has to do something next with a request line, in the order of the process.
export const STEP = { APPROVE: 0, OVER: 1, ORDER: 2, SEND: 3, RECEIVE: 4, INVOICE: 5, CLOSE: 6, RETURN: 7, END: 9 };

export function processIndex(S) {
  const lines = new Map(),
    resv = new Map(S.resv.map((r) => [r.id, r])),
    got = {},
    orders = {};
  S.prs.forEach((p) => p.lines.forEach((l) => lines.set(l.id, { l, p, r: resv.get(l.r) })));
  S.grs.forEach((g) => g.lines.forEach((x) => (got[x.l] = (got[x.l] || 0) + x.qty)));
  S.pos.forEach((o) => o.lines.forEach((x) => (orders[x.l] ||= []).push({ o, x })));

  const received = (id) => got[id] || 0,
    line = (id) => lines.get(id),
    ordersOf = (id) => orders[id] || [],
    active = (o) => o.st === 'ISSUED' || o.st === 'SENT',
    ordered = (id) =>
      sum(
        ordersOf(id).filter((k) => k.o.st !== 'CANCELLED'),
        (k) => k.x.qty,
      ),
    left = (l) => l.qty - (l.drop || 0) - ordered(l.id),
    // Invoices are known for a request line, not for an order.
    due = (id) => sum(ordersOf(id), (k) => received(k.x.id) * k.x.price),
    used = (id) => line(id).r.act || 0,
    // Invoices that name this order. One of another company or G/L source cannot be matched to it.
    named = (o) => S.invs.filter((i) => same(i.ref, o.id)),
    fits = (o) => (i) => i.co === o.co && i.sys === o.src,
    invoicesOf = (o) => named(o).filter(fits(o)),
    misfits = (o) => named(o).filter((i) => !i.m && !fits(o)(i)),
    // What arrived but is on no invoice yet.
    toInvoice = (o) =>
      o.lines.every((x) => used(x.l) >= due(x.l))
        ? 0
        : Math.max(cents(sum(o.lines, (x) => received(x.id) * x.price) - sum(invoicesOf(o), (i) => i.amt)), 0),
    invoiceNext = (os) => {
      const i = os.flatMap(invoicesOf).find((k) => !k.m);
      return i ? 'Accounting matches ' + i.no + ' in Settle' : 'The ERP sends the invoice, then Accounting matches it in Settle';
    },
    full = (o) => o.lines.every((x) => received(x.id) === x.qty),
    complete = (o) => full(o) && o.lines.every((x) => used(x.l) >= due(x.l));

  // What closing this order gives back: lines with nothing left to order and no other active order.
  const returns = (o) =>
    sum(o.lines, (x) => {
      const { l, r } = line(x.l);
      return left(l) === 0 && isOpen(r) && !ordersOf(l.id).some((k) => k.o.id !== o.id && active(k.o)) ? r.held : 0;
    });

  const step = ({ l, p, r }) => {
    if (p.st === 'SUBMITTED') return [STEP.APPROVE, 'Manager approves or rejects'];
    if (p.st === 'REJECTED') return [STEP.END, 'Rejected, the budget was returned'];
    if (!isOpen(r)) return [STEP.END, left(l) > 0 ? 'The amount over budget was rejected. Send a new request.' : 'Finished'];
    if (r.st === 'PENDING_APPROVAL') return [STEP.OVER, 'Approver decides the amount over budget'];
    if (left(l) > 0) return [STEP.ORDER, 'Procurement puts it in an order'];
    const now = ordersOf(l.id).filter((k) => active(k.o)),
      issued = now.find((k) => k.o.st === 'ISSUED'),
      waits = now.find((k) => received(k.x.id) < k.x.qty);
    if (!now.length) return [STEP.RETURN, 'Procurement returns the budget'];
    if (issued) return [STEP.SEND, 'Procurement sends ' + issued.o.id + ' to the vendor'];
    if (waits) return [STEP.RECEIVE, 'Requester receives ' + waits.o.id];
    if (used(l.id) < due(l.id)) return [STEP.INVOICE, invoiceNext(now.map((k) => k.o))];
    return [STEP.CLOSE, 'Procurement closes ' + now[0].o.id];
  };
  // The earliest step of the lines.
  const next = (ids) => ids.map((id) => step(line(id))).reduce((a, b) => (b[0] < a[0] ? b : a));

  const orderNext = (o) =>
    o.st === 'CLOSED'
      ? 'Closed'
      : o.st === 'CANCELLED'
        ? 'Cancelled, the lines went back to To order'
        : o.st === 'ISSUED'
          ? 'Procurement sends it to the vendor'
          : !full(o)
            ? 'Requester receives the goods'
            : !complete(o)
              ? invoiceNext([o])
              : 'Procurement closes it';

  // Lines that can go to an order now, in groups that fit in one order.
  const pool = () => {
    const groups = new Map();
    for (const k of lines.values()) {
      if (k.p.st !== 'APPROVED' || k.r.st !== 'HELD' || left(k.l) <= 0) continue;
      const key = [k.p.vendor, k.l.co, k.l.src].join('|');
      if (!groups.has(key)) groups.set(key, { key, vendor: k.p.vendor, co: k.l.co, src: k.l.src, lines: [] });
      groups.get(key).lines.push(k);
    }
    return [...groups.values()].sort((a, b) => a.key.localeCompare(b.key));
  };
  return {
    invoicesOf,
    misfits,
    toInvoice,
    line,
    received,
    ordersOf,
    ordered,
    left,
    due,
    used,
    full,
    complete,
    returns,
    step,
    next,
    orderNext,
    pool,
    isOpen,
  };
}

// Approved projects that got money for this budget in this year, or planned to use it as it is.
export function projectsOf(S, budget, year) {
  const gave = (xs, fits) => (p) => xs.some((x) => x.prj === p.id && x.st === 'APPROVED' && fits(x));
  const tests = [
    gave(S.plans, (x) => x.lines.some((l) => l.b === budget && l.ok !== false)),
    gave(S.adjs, (x) => x.lines.some((l) => l.b === budget && l.done !== 0)),
    gave(S.transfers, (x) => x.to === budget),
    (p) => p.lines.some((l) => l.act === 'USE' && l.b === budget),
  ];
  return S.projects.filter((p) => p.st === 'APPROVED' && p.y === year && tests.some((t) => t(p)));
}

// Where the amount of a budget comes from and where it was moved to, from the ledger of one year.
// {ref, amt, kind, project, others: [{b, amt}]}. amt < 0 went out. others: the budgets on the other side.
export function moneyMap(S, budget, year) {
  const refs = new Map(),
    sign = { ALLOCATE: 1, ADJUST: 1, TRANSFER_IN: 1, TRANSFER_OUT: -1 };
  S.ledger
    .filter((e) => e.b === budget && e.y === year && sign[e.t])
    .forEach((e) => refs.set(e.ref, cents((refs.get(e.ref) || 0) + sign[e.t] * e.amt)));
  return [...refs]
    .filter(([, amt]) => amt)
    .map(([ref, amt]) => {
      const is = (x) => x.id === ref,
        t = S.transfers.find(is),
        s = S.splits.find(is),
        doc = t || S.plans.find(is) || S.adjs.find(is);
      return {
        ref,
        amt,
        kind: t ? 'Transfer' : s ? 'Split' : S.plans.some(is) ? 'Plan' : S.adjs.some(is) ? 'Adjustment' : 'Set by Accounting',
        project: (doc?.prj && S.projects.find((p) => p.id === doc.prj)) || null,
        others: t
          ? [{ b: amt < 0 ? t.to : t.from, amt }]
          : s
            ? amt < 0
              ? s.lines.map((l) => ({ b: l.b, amt: -l.amt }))
              : [{ b: s.b, amt }]
            : [],
      };
    });
}

// The path of each request line: projects, budget, request, orders with receipts, invoices.
export function lineMap(S, ix, ids) {
  return ids.map((id) => {
    const { l, p, r } = ix.line(id),
      own = ix.ordersOf(id);
    const invs = S.invs.flatMap((i) => (i.m || []).filter((m) => m.r === l.r).map((m) => ({ i, amt: m.amt })));
    const at = (o) => (k) => same(k.i.ref, o.id);
    return {
      l,
      p,
      r,
      projects: projectsOf(S, l.b, p.y),
      orders: own.map(({ o, x }) => ({
        o,
        x,
        grs: S.grs.flatMap((g) => g.lines.filter((k) => k.l === x.id).map((k) => ({ g, qty: k.qty }))),
        invs: invs.filter(at(o)),
        waiting: ix.invoicesOf(o).filter((i) => !i.m),
      })),
      // The reference does not name an order of this line, so only the line is certain.
      invs: invs.filter((k) => !own.some(({ o }) => at(o)(k))),
    };
  });
}
