// Turns the maps of processView.js into trees, and places the trees on the canvas of Chart.jsx.
// A tree is {id, node, kids, shut}. A root also has up: what stands above it.

export const CARD = { w: 232, h: 112, root: 180, gap: 24, row: 48 };

const leaf = (id, node) => ({ id, node, kids: [] });
const none = (id, title) => leaf(id, { title, empty: true });

function requestTree(r, id, shut) {
  const at = id + '/' + r.id,
    many = (list, key) => list.map((n, i) => leaf(key + '/' + n.title + '/' + i, n));
  const orders = r.orders.map((o) => {
    const key = at + '/' + o.po.title;
    return {
      id: key,
      node: o.po,
      kids: [
        ...(o.grs.length ? many(o.grs, key) : [none(key + '/gr', 'Nothing received')]),
        ...(o.invs.length ? many(o.invs, key) : o.grs.length ? [none(key + '/inv', 'No invoice with this PO')] : []),
      ],
    };
  });
  const invoices = many(r.direct ? r.invs : r.invs.map((n) => ({ ...n, note: 'Without the PO number' })), at);
  const kids = [...orders, ...invoices];
  return { id: at, node: r.line, shut, kids: kids.length ? kids : [none(at + '/none', r.direct ? r.none : 'No order yet')] };
}

// One root for each budget that the items of a request or an order use.
export function itemRoots(rows) {
  const roots = new Map();
  for (const r of rows) {
    const id = r.budget.title + '|' + r.budget.sub;
    if (!roots.has(id)) roots.set(id, { id, node: r.budget, up: r.projects.map((p) => leaf(id + '^' + p.title, p)), kids: [] });
    roots.get(id).kids.push(requestTree(r, id));
  }
  return [...roots.values()];
}

// A budget with its money in above it. Many requests start closed, so that the first view stays readable.
export function budgetRoots(m) {
  const id = m.budget.title + '|' + m.budget.sub,
    money = (k) => ({ id: id + '/' + k.key, node: k.node, kids: k.project ? [leaf(id + '/' + k.key + '/project', k.project)] : [] });
  return [
    {
      id,
      node: m.budget,
      up: m.into.map((k) => ({ ...money(k), id: id + '^' + k.key })),
      kids: [...m.out.map(money), ...m.requests.map((r) => requestTree(r, id, m.requests.length > 4))],
    },
  ];
}

// isShut(id, startsShut) says what is closed. Returns the cards, the lines between them and the bounds.
export function layout(roots, isShut) {
  const cards = [],
    lines = [];
  const shown = (t) => (isShut(t.id, !!t.shut) ? [] : t.kids);
  const width = (list) => list.reduce((a, t) => a + span(t), 0) + CARD.gap * Math.max(list.length - 1, 0),
    span = (t) => Math.max(CARD.w, width(shown(t)));
  // x: middle of the parent. y: its edge. dir: 1 down, -1 up.
  const place = (list, x, y, dir) => {
    let left = x - width(list) / 2;
    for (const t of list) {
      const mid = left + span(t) / 2,
        near = y + dir * CARD.row,
        far = near + dir * CARD.h;
      lines.push({ id: t.id, x1: x, y1: y, x2: mid, y2: near });
      cards.push({
        id: t.id,
        node: t.node,
        x: mid - CARD.w / 2,
        y: Math.min(near, far),
        h: CARD.h,
        kids: dir > 0 ? t.kids.length : 0,
        shut: isShut(t.id, !!t.shut),
      });
      place(dir > 0 ? shown(t) : t.kids, mid, far, dir);
      left += span(t) + CARD.gap;
    }
  };
  const upWidth = (list) => list.length * CARD.w + CARD.gap * Math.max(list.length - 1, 0);
  let left = 0;
  for (const r of roots) {
    const top = isShut(r.id + '^', false) ? [] : r.up,
      w = Math.max(span(r), upWidth(top)),
      mid = left + w / 2,
      h = r.node.facts ? CARD.root : CARD.h;
    cards.push({
      id: r.id,
      node: r.node,
      x: mid - CARD.w / 2,
      y: 0,
      h,
      root: true,
      kids: r.kids.length,
      shut: isShut(r.id, false),
      up: r.up.length,
      upShut: isShut(r.id + '^', false),
    });
    place(top, mid, 0, -1);
    place(shown(r), mid, h, 1);
    left += w + CARD.gap * 2;
  }
  const x0 = Math.min(...cards.map((k) => k.x)),
    y0 = Math.min(...cards.map((k) => k.y));
  return {
    cards,
    lines,
    x: x0,
    y: y0,
    w: Math.max(...cards.map((k) => k.x + CARD.w)) - x0,
    h: Math.max(...cards.map((k) => k.y + k.h)) - y0,
  };
}

// A line with round corners that turns halfway between two rows.
export function linePath({ x1, y1, x2, y2 }) {
  const dx = x2 - x1,
    mid = (y1 + y2) / 2,
    d = Math.sign(y2 - y1),
    s = Math.sign(dx),
    r = Math.min(10, Math.abs(dx) / 2);
  if (!s) return `M${x1} ${y1}V${y2}`;
  return `M${x1} ${y1}V${mid - d * r}Q${x1} ${mid} ${x1 + s * r} ${mid}H${x2 - s * r}Q${x2} ${mid} ${x2} ${mid + d * r}V${y2}`;
}
