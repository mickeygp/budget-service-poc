// Project requests: what the screen shows and checks. project_check() in the database decides.

export const ACTIONS = [
  ['NEW', 'New budget'],
  ['CHANGE', 'Change amount'],
  ['TRANSFER', 'Transfer in'],
  ['USE', 'Use as is'],
];

const norm = (name) => (name || '').trim().toLowerCase();
const cents = (n) => Math.round(n * 100) / 100;
const sum = (xs, f) => cents(xs.reduce((a, x) => a + (f(x) || 0), 0));

// The change of an amount, as typed or pasted. A minus counts wherever it is, and so do brackets: (50,000).
export function parseSigned(text) {
  const s = String(text ?? '').trim(),
    n = Number(s.replace(/[^0-9]/g, ''));
  return n && /[-−–]|^\(.*\)$/.test(s) ? -n : n;
}

export const margin = (head) => (head.proj == null || head.cost == null ? null : cents(head.proj - head.cost));

export function projectTotals(lines) {
  const of = (act, f) =>
    sum(
      lines.filter((l) => l.act === act),
      f,
    );
  const fresh = cents(of('NEW', (l) => l.amt) + of('CHANGE', (l) => Math.max(l.amt, 0))),
    moved = of('TRANSFER', (l) => l.amt),
    have = of('USE', (l) => l.amt);
  return { fresh, moved, have, uses: cents(fresh + moved + have), reduced: of('CHANGE', (l) => Math.max(-l.amt, 0)) };
}

// The request that an approved line goes into. inPlan(id): the budget has no amount of its own in that year.
export const targetOf = (l, inPlan) =>
  l.act === 'NEW' ? 'Plan' : l.act === 'CHANGE' ? (inPlan(l.b) ? 'Plan' : 'Adjust') : l.act === 'TRANSFER' ? 'Transfer' : '';

const giver = (l) => (l.act === 'TRANSFER' ? l.from : l.act === 'CHANGE' && l.amt < 0 ? l.b : '');
const taker = (l) => (l.act === 'TRANSFER' || (l.act === 'CHANGE' && l.amt > 0) ? l.b : '');

// ctx: {balance(id) → {al, av}, inPlan(id), taken(name), yearExists}
export function projectErrors(head, lines, ctx) {
  const gives = (id) =>
    sum(
      lines.filter((l) => giver(l) === id),
      (l) => Math.abs(l.amt),
    );
  const line = (l, i) => {
    const before = lines.slice(0, i),
      out = giver(l),
      into = taker(l);
    if (l.act === 'NEW') {
      if (!norm(l.name)) return 'Enter a name';
      if (ctx.taken(l.name)) return 'This name is already used in the company';
      if (before.some((x) => x.act === 'NEW' && norm(x.name) === norm(l.name))) return 'This name is already used in this project';
      return l.amt ? '' : 'Enter an amount';
    }
    if (l.act === 'TRANSFER' && !l.from) return 'Select a source budget';
    if (!l.b) return 'Select a budget';
    if (l.act === 'TRANSFER' && l.from === l.b) return 'Source and target must be different';
    if (!l.amt) return 'Enter an amount';
    if (!ctx.yearExists && !(l.act === 'CHANGE' && l.amt > 0)) return 'Only new money can be requested for this year';
    if (before.some((x) => x.act === l.act && x.b === l.b && (x.from || '') === (l.from || '')))
      return 'This budget is already in the list with the same action';
    if (lines.some((x) => (out && taker(x) === out) || (into && giver(x) === into)))
      return 'A budget cannot give and receive money in the same project';
    if (l.act === 'CHANGE' && l.amt < 0) {
      if (ctx.inPlan(l.b)) return 'This budget has no amount in this year';
      if (ctx.balance(l.b).al + l.amt <= 0) return 'The new amount must be more than 0';
    }
    if (out && gives(out) > ctx.balance(out).av)
      return l.act === 'TRANSFER' ? 'The source does not have enough available' : 'This budget does not have enough available';
    return '';
  };
  const errors = {
    title: (head.title || '').trim() ? '' : 'Enter a title',
    desc: (head.desc || '').trim() ? '' : 'Describe why this project is needed',
    dates: head.start && head.end && head.end < head.start ? 'The end date is before the start date' : '',
    lines: lines.map(line),
  };
  return { ...errors, ok: lines.length > 0 && !errors.title && !errors.desc && !errors.dates && errors.lines.every((e) => !e) };
}

// The requests that an approved project created: what each asked for first, and what it is now.
export function followUps(state, project) {
  const mine = (x) => x.prj === project.id,
    name = (id) => (state.budgets.find((b) => b.id === id) || {}).name || 'Unknown budget';
  const build = (x, kind, key, label, asked, now) => {
    const first = x.vers?.length ? x.vers[0].lines : x.lines,
      ids = [...new Set([...first, ...x.lines].map((l) => l[key]))];
    const lines = ids.map((id) => {
      const a = first.find((l) => l[key] === id),
        b = x.lines.find((l) => l[key] === id);
      return { name: label(b || a), asked: a ? cents(asked(a)) : 0, now: b ? cents(now(b)) : 0 };
    });
    return { id: x.id, kind, st: x.st, asked: sum(lines, (l) => l.asked), now: sum(lines, (l) => l.now), lines };
  };
  return [
    ...state.plans.filter(mine).map((x) =>
      build(
        x,
        'Plan',
        'id',
        (l) => l.name || name(l.b),
        (l) => l.amt,
        (l) => (x.st !== 'APPROVED' ? l.amt : l.ok === false ? 0 : (l.appr ?? l.amt)),
      ),
    ),
    ...state.adjs.filter(mine).map((x) =>
      build(
        x,
        'Adjust',
        'b',
        (l) => name(l.b),
        (l) => l.amt - l.from,
        (l) => (x.st === 'APPROVED' ? l.done : l.amt - l.from),
      ),
    ),
    ...state.transfers.filter(mine).map((x) => {
      const now = x.st === 'REJECTED' ? 0 : x.amt;
      return {
        id: x.id,
        kind: 'Transfer',
        st: x.st,
        asked: x.amt,
        now,
        lines: [{ name: name(x.to) + ' from ' + name(x.from), asked: x.amt, now }],
      };
    }),
  ];
}
