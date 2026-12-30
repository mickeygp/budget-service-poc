// View model of the Process screens (PR, PO, GR). c: what BudgetApp.renderVals() already worked out.
import { today } from './replay.js';
import { sameRef } from './match.js';
import { STEP, VENDORS, checkBudgets, lineMap, moneyMap, processIndex, projectsOf, same, sum, total } from './process.js';

const CLS = { SUBMITTED: 'amber', APPROVED: 'blue', REJECTED: 'red', ISSUED: 'amber', SENT: 'blue', CLOSED: 'green', CANCELLED: 'grey' };
const blank = () => ({ item: '', qty: 1, price: 0, b: '' });

export function processScreens(c) {
  const { S, set, go, act, role, me, mine, fmt, inp, num, bal, canUse, byId, isPool, live, resvCls, signed, chg } = c,
    ix = processIndex(S),
    buyer = role === 'procurement';
  const sees = (p) => (role === 'owner' ? p.by === me : role === 'manager' ? mine(p) : true),
    prs = S.prs.filter(sees),
    seen = new Set(prs.flatMap((p) => p.lines.map((l) => l.id))),
    pos = S.pos.filter((o) => o.lines.some((x) => seen.has(x.l))),
    grs = S.grs.filter((g) => pos.some((o) => o.id === g.po));
  const budget = (id) => byId(id).name,
    openPr = (id) => () => go('pr', { pcId: id }),
    openPo = (id) => () => go('po', { pcId: id }),
    why = (S.pcWhy || '').trim(),
    setWhy = (e) => set({ pcWhy: e.target.value }),
    done = (o) => ({ pcWhy: '', pcDrop: '', ...o });
  // What this person receives: a requester only their own lines, Procurement everything.
  const canReceive = (x) => (buyer || (role === 'owner' && ix.line(x.l).p.by === me)) && ix.received(x.id) < x.qty,
    toReceive = pos.filter((o) => o.st === 'SENT' && o.lines.some(canReceive));
  const pool = ix.pool();
  // What an order needs from this person now, or ''. Receiving is asked of the requester, though Procurement may do it too.
  const todo = (o) => {
    if (buyer) return o.st === 'ISSUED' ? 'Send to vendor' : o.st === 'SENT' && ix.complete(o) ? 'Close PO' : '';
    if (role === 'owner') return toReceive.includes(o) ? 'Receive goods' : '';
    if (role !== 'accounting' || o.st !== 'SENT') return '';
    return ix.invoicesOf(o).some((i) => !i.m) ? 'Match invoice' : ix.toInvoice(o) > 0 ? 'Simulate ERP invoice' : '';
  };
  const mineToDo = pos.filter(todo).length;

  const counts = {
    pr:
      role === 'manager'
        ? prs.filter((p) => p.st === 'SUBMITTED').length
        : buyer
          ? prs.filter((p) => p.lines.some((l) => ix.step(ix.line(l.id))[0] === STEP.RETURN)).length
          : 0,
    po: buyer ? pool.reduce((a, g) => a + g.lines.length, 0) + mineToDo : 0,
    gr: buyer || role === 'owner' ? toReceive.length : 0,
  };

  /* map of the items */
  const node = (kind, title, sub, open, o) => ({ kind, title, sub, open, ...o }),
    inv = ({ i, amt }) => node('Invoice', i.no, fmt(amt) + (amt < i.amt ? ' of ' + fmt(i.amt) : '')),
    waits = (i) => node('Invoice', i.no, fmt(i.amt), null, { extra: 'Waiting in Settle', cls: 'amber' }),
    project = (p, o) => node('Project', p.id, p.head.title, c.openProject(p), o);
  // The request around its items of one budget. shown: the items on the map, all without it.
  const requestOf = ({ l, p }, shown) => {
    const own = p.lines.filter((k) => k.b === l.b && (!shown || shown.includes(k.id)));
    return {
      name: p.id,
      title: p.title,
      at: p.lines.indexOf(l),
      text: (own.length < p.lines.length ? own.length + ' of ' + p.lines.length + ' items, ' : '') + fmt(total(own)),
      open: sees(p) ? openPr(p.id) : null,
    };
  };
  // A request line and what follows it.
  const path = (m, shown) => ({
    id: m.l.id,
    pr: requestOf(m, shown),
    line: node('Request', m.l.id, m.l.item + ', ' + fmt(m.l.qty * m.l.price), sees(m.p) ? openPr(m.p.id) : null, {
      extra: m.r.id + ' ' + m.r.st,
      cls: resvCls[m.r.st],
    }),
    orders: m.orders.map(({ o, x, grs: gs, invs, waiting }) => ({
      po: node('Order', o.id, x.qty + ' × ' + fmt(x.price), pos.includes(o) ? openPo(o.id) : null, { extra: o.st, cls: CLS[o.st] }),
      grs: gs.map(({ g, qty }) => node('Receipt', g.id, qty + ' received')),
      invs: [...invs.map(inv), ...waiting.map(waits)],
    })),
    invs: m.invs.map(inv),
  });
  const map = (ids) =>
    lineMap(S, ix, ids).map((m) => ({
      ...path(m, ids),
      projects: m.projects.map((p) => project(p, { shared: m.projects.length > 1 ? 'Shared budget' : '' })),
      budget: node('Budget', budget(m.l.b), m.p.y + ', ' + byId(m.l.b).co, c.openBudget(m.l.b, m.p.y)),
    }));

  /* map of one budget in one year: money in, the budget, money moved out and requests */
  const budgetMap = (id, y) => {
    const b = byId(id),
      s = bal(id, y),
      money = moneyMap(S, id, y),
      lineOf = new Map(S.prs.flatMap((p) => p.lines.map((l) => [l.r, l.id])));
    const nodes = (k) =>
      k.others.length
        ? k.others.map((o) =>
            node(
              k.ref + (k.amt < 0 ? ', to ' : ', from ') + (isPool(byId(o.b)) ? 'pool' : 'budget'),
              budget(o.b),
              '',
              c.openBudget(o.b, y),
              {
                key: k.ref + o.b,
                delta: signed(o.amt),
                dc: chg(o.amt),
              },
            ),
          )
        : [node(k.kind, k.ref, '', null, { key: k.ref, delta: signed(k.amt), dc: chg(k.amt) })];
    const side = (list) => list.flatMap((k) => nodes(k).map((n) => ({ key: n.key, node: n, project: k.project && project(k.project) })));
    const given = new Set(money.map((k) => k.project?.id));
    const requests = S.resv
      .filter((r) => r.b === id && r.y === y)
      .reverse()
      .map((r) => {
        if (lineOf.has(r.id)) return path(lineMap(S, ix, [lineOf.get(r.id)])[0]);
        return {
          id: r.id,
          line: node(r.type || 'Request', r.ref, r.sys + ', ' + fmt(r.amt), null, { extra: r.id + ' ' + r.st, cls: resvCls[r.st] }),
          orders: [],
          direct: true,
          none: r.act ? fmt(r.act) + ' used, no invoice on record' : ix.isOpen(r) ? 'No invoice yet' : 'Closed without an invoice',
          invs: [
            ...S.invs.flatMap((i) => (i.m || []).filter((m) => m.r === r.id).map((m) => inv({ i, amt: m.amt }))),
            ...S.invs.filter((i) => !i.m && ix.isOpen(r) && i.co === b.co && b.gl?.includes('|' + i.sys + ':') && sameRef(i, r)).map(waits),
          ],
        };
      });
    return {
      key: id + y,
      into: [
        ...side(money.filter((k) => k.amt > 0)),
        // Projects that use the budget as it is brought no money.
        ...projectsOf(S, id, y)
          .filter((p) => !given.has(p.id))
          .map((p) => ({ key: p.id, node: project(p, { extra: 'Uses it as is', cls: 'grey' }) })),
      ],
      budget: node(isPool(b) ? 'Pool' : 'Budget', b.name, y + ', ' + b.co, null, {
        facts: [
          ['Amount', fmt(s.al)],
          ['Reserved', fmt(s.res)],
          ['Consumed', fmt(s.con)],
          ['Available', fmt(s.av)],
        ],
      }),
      out: side(money.filter((k) => k.amt < 0)),
      requests,
    };
  };

  /* purchase requests */
  const P = prs.find((p) => p.id === S.pcId),
    F = role === 'owner' && !P && S.pcF;
  const prScreen = () => {
    if (F) return { form: requestForm() };
    if (P) return { one: request(P) };
    return {
      canNew: role === 'owner',
      create: () => set({ pcF: { title: '', vendor: VENDORS[0], need: '', note: '', y: c.y, lines: [blank()] }, toast: '' }),
      rows: prs.map((p) => ({
        id: p.id,
        title: p.title,
        by: p.by,
        dept: p.dept + ', ' + p.co,
        at: p.at,
        vendor: p.vendor,
        amt: fmt(total(p.lines)),
        st: p.st,
        cls: CLS[p.st],
        next: ix.next(p.lines.map((l) => l.id))[1],
        done: ix.next(p.lines.map((l) => l.id))[0] === STEP.END,
        open: openPr(p.id),
      })),
    };
  };

  const requestForm = () => {
    const sf = (o) => set({ pcF: { ...F, ...o } }),
      sl = (i, o) => sf({ lines: F.lines.map((l, k) => (k === i ? { ...l, ...o } : l)) });
    const y = Number(F.y),
      usable = S.budgets.filter((b) => !isPool(b) && live(b, y) && canUse(me, b)).map((b) => ({ b, s: bal(b.id, y) })),
      room = Object.fromEntries(usable.map((k) => [k.b.id, k.s.av]));
    const check = checkBudgets(F.lines, room),
      over = sum(check.budgets, (k) => k.over);
    const lines = F.lines.map((l, i) => {
      const k = check.lines[i];
      return {
        item: l.item,
        setItem: (e) => sl(i, { item: e.target.value }),
        qty: inp(l.qty),
        setQty: (e) => sl(i, { qty: num(e.target.value) }),
        price: inp(l.price),
        setPrice: (e) => sl(i, { price: num(e.target.value) }),
        b: l.b,
        setB: (e) => sl(i, { b: e.target.value }),
        amt: fmt(k.amt),
        room: k.room === null ? '' : fmt(k.room),
        over: k.over ? fmt(k.over) + ' over budget' : '',
        remove: F.lines.length > 1 ? () => sf({ lines: F.lines.filter((_, k) => k !== i) }) : null,
      };
    });
    const bad = !F.title.trim()
      ? 'Enter a title'
      : F.lines.some((l) => !l.item.trim() || !l.qty || !l.price || !(l.b in room))
        ? 'Every line needs an item, a quantity, a price and a budget'
        : '';
    return {
      title: F.title,
      setTitle: (e) => sf({ title: e.target.value }),
      vendor: F.vendor,
      setVendor: (e) => sf({ vendor: e.target.value }),
      vendors: VENDORS,
      need: F.need,
      setNeed: (e) => sf({ need: e.target.value }),
      note: F.note,
      setNote: (e) => sf({ note: e.target.value }),
      y: String(F.y),
      // Another year can have other budgets.
      setY: (e) => sf({ y: Number(e.target.value), lines: F.lines.map((l) => ({ ...l, b: '' })) }),
      years: Object.keys(S.years).filter((k) => S.years[k] === 'OPEN'),
      // Two companies can use the same name, then the company tells them apart.
      budgets: usable
        .filter((k) => k.s.al)
        .map(({ b }, _, all) => ({ id: b.id, label: b.name + (all.some((k) => k.b !== b && same(k.b.name, b.name)) ? ', ' + b.co : '') })),
      lines,
      add: () => sf({ lines: [...F.lines, { ...blank(), b: F.lines.at(-1).b }] }),
      total: fmt(total(F.lines)),
      bad: !!bad,
      over: over && {
        total: fmt(over),
        rows: check.budgets.map((k) => ({
          id: k.b,
          name: budget(k.b),
          co: byId(k.b).co,
          amt: fmt(k.amt),
          av: fmt(k.av),
          over: fmt(k.over),
        })),
      },
      msg: bad || (over ? '' : 'The full amount is reserved now.'),
      cancel: () => set({ pcF: null }),
      go: () =>
        act(
          'submit_purchase_request',
          {
            p_title: F.title.trim(),
            p_vendor: F.vendor,
            p_year: y,
            p_needed: F.need || null,
            p_note: F.note.trim(),
            p_lines: F.lines.map((l) => ({ ...l, item: l.item.trim() })),
          },
          ({ id, over: o }) =>
            go('pr', {
              pcF: null,
              pcId: id,
              toast: id + ' submitted and the budget is reserved' + (o ? '. ' + fmt(o) + ' waits for the Approver' : '') + '.',
            }),
        ),
    };
  };

  const request = (p) => {
    const decide = role === 'manager' && p.st === 'SUBMITTED',
      ids = p.lines.map((l) => l.id);
    return {
      id: p.id,
      title: p.title,
      st: p.st,
      cls: CLS[p.st],
      next: ix.next(ids)[1],
      facts: [
        ['Requested by', p.by + ', ' + p.dept],
        ['Vendor', p.vendor],
        ['Budget year', String(p.y)],
        ['Needed on', p.need || '–'],
        ['Submitted', p.at],
        [p.st === 'REJECTED' ? 'Rejected by' : 'Approved by', p.dBy ? p.dBy + ', ' + p.dAt : '–'],
        ...(p.note ? [['Note', p.note]] : []),
        ...(p.dNote ? [['Decision note', p.dNote]] : []),
      ],
      total: fmt(total(p.lines)),
      lines: p.lines.map((l) => {
        const { r } = ix.line(l.id),
          left = ix.left(l),
          s = ix.step(ix.line(l.id));
        const drop = buyer && p.st === 'APPROVED' && ix.isOpen(r) && (left > 0 || s[0] === STEP.RETURN);
        return {
          id: l.id,
          item: l.item,
          qty: fmt(l.qty),
          price: fmt(l.price),
          amt: fmt(l.qty * l.price),
          budget: budget(l.b),
          rsv: r.id,
          st: r.st,
          cls: resvCls[r.st],
          over: r.st === 'PENDING_APPROVAL' ? fmt(r.over) + ' over budget' : '',
          used: fmt(r.act || 0),
          held: fmt(ix.isOpen(r) ? r.held : 0),
          ordered: fmt(ix.ordered(l.id)),
          got: fmt(ix.ordersOf(l.id).reduce((a, k) => a + ix.received(k.x.id), 0)),
          drop: l.drop ? fmt(l.drop) + ' cancelled: ' + l.why : '',
          next: s[1],
          cut: drop ? () => set({ pcDrop: l.id, pcWhy: '', toast: '' }) : null,
          cutText: left > 0 ? 'Cancel ' + (ix.ordered(l.id) ? 'the rest' : 'item') : 'Return budget',
        };
      }),
      decide: decide && {
        why: S.pcWhy || '',
        setWhy,
        noOff: !why,
        yes: () =>
          act('approve_purchase_request', { p_request: p.id, p_note: why }, () =>
            set(done({ toast: p.id + ' approved. Procurement can order it now.' })),
          ),
        no: () =>
          act('reject_purchase_request', { p_request: p.id, p_note: why }, ({ returned }) =>
            set(done({ toast: p.id + ' rejected, ' + fmt(returned) + ' returned to the budget' })),
          ),
      },
      drop: buyer &&
        ids.includes(S.pcDrop) && {
          id: S.pcDrop,
          why: S.pcWhy || '',
          setWhy,
          off: !why,
          back: () => set(done()),
          go: () =>
            act('drop_purchase_line', { p_line: S.pcDrop, p_note: why }, ({ id, returned }) =>
              set(
                done({
                  toast:
                    id +
                    (returned
                      ? ': ' + fmt(returned) + ' returned to the budget'
                      : ': the rest is cancelled. The budget returns when its orders are closed.'),
                }),
              ),
            ),
        },
      order: buyer && ix.next(ids)[0] === STEP.ORDER ? () => go('po', { pcTab: 'pool' }) : null,
      map: map(ids),
      back: () => go('pr'),
    };
  };

  /* purchase orders */
  const O = pos.find((o) => o.id === S.pcId);
  const poScreen = () => {
    if (O) return { one: order(O) };
    const onPool = (S.pcTab || (buyer ? 'pool' : 'orders')) === 'pool' && !['owner', 'manager'].includes(role),
      waiting = pool.reduce((a, g) => a + g.lines.length, 0);
    return {
      tabs: [
        ...(['owner', 'manager'].includes(role) ? [] : [['pool', 'To order (' + waiting + ')']]),
        ['orders', 'Orders (' + pos.length + ')'],
      ].map(([k, label]) => ({
        label,
        count: k === 'orders' && mineToDo ? mineToDo : 0,
        on: onPool === (k === 'pool'),
        go: () => set({ pcTab: k, toast: '' }),
      })),
      pool: onPool ? poolView() : null,
      needs: mineToDo,
      // What this person has to do comes first.
      rows: [...pos.filter(todo), ...pos.filter((o) => !todo(o))].map((o) => ({
        id: o.id,
        vendor: o.vendor,
        co: o.co,
        src: o.src,
        from: [...new Set(o.lines.map((x) => ix.line(x.l).p.id))].join(', '),
        at: o.at,
        amt: fmt(total(o.lines)),
        st: o.st,
        cls: CLS[o.st],
        next: ix.orderNext(o),
        todo: todo(o),
        done: o.st === 'CLOSED' || o.st === 'CANCELLED',
        open: openPo(o.id),
      })),
    };
  };

  const poolView = () => {
    const all = S.pcSel || {};
    return pool.map((g) => {
      // One order takes lines of one group, so each group has its own selection and button.
      const picked = g.lines.filter((k) => all[k.l.id]),
        sel = (id, o) => set({ pcSel: { ...all, [id]: o }, toast: '' });
      const errOf = (k) => {
        const s = all[k.l.id];
        return !s
          ? ''
          : !s.qty || s.qty > ix.left(k.l)
            ? 'Order 1 to ' + fmt(ix.left(k.l))
            : !s.price
              ? 'Enter a price'
              : s.price > k.l.price
                ? 'Higher than the request. Cancel the item and send a new request.'
                : '';
      };
      const lines = picked.map((k) => ({ l: k.l.id, ...all[k.l.id] })),
        fresh = (k) => ({ qty: ix.left(k.l), price: k.l.price });
      return {
        key: g.key,
        title: g.vendor,
        sub: g.co + ', ' + g.src,
        canAct: buyer,
        allOn: picked.length === g.lines.length,
        all: () =>
          set({
            pcSel: {
              ...all,
              ...Object.fromEntries(g.lines.map((k) => [k.l.id, picked.length === g.lines.length ? undefined : all[k.l.id] || fresh(k)])),
            },
          }),
        lines: g.lines.map((k) => {
          const s = all[k.l.id];
          return {
            id: k.l.id,
            item: k.l.item,
            title: k.p.title,
            who: k.p.by + ', ' + k.p.dept,
            budget: budget(k.l.b),
            left: fmt(ix.left(k.l)),
            max: fmt(k.l.price),
            on: !!s,
            pick: () => sel(k.l.id, s ? undefined : fresh(k)),
            qty: s ? inp(s.qty) : '',
            setQty: (e) => sel(k.l.id, { ...s, qty: num(e.target.value) }),
            price: s ? inp(s.price) : '',
            setPrice: (e) => sel(k.l.id, { ...s, price: num(e.target.value) }),
            err: errOf(k),
            open: openPr(k.p.id),
          };
        }),
        n: picked.length,
        total: fmt(total(lines)),
        off: !picked.length || picked.some(errOf),
        go: () =>
          act('issue_purchase_order', { p_lines: lines }, ({ id }) =>
            go('po', { pcId: id, pcSel: {}, toast: id + ' issued. The reserved budget stays until the order is closed.' }),
          ),
      };
    });
  };

  // Stands in for the ERP: the invoice for what arrived. It opens in Settle, where it still has to be matched.
  const invoiceStep = (o) => {
    const settle = (id, toast = '') => go('settle', { stTab: 'waiting', stId: id, stP: null, stQ: '', toast }),
      sent = ix.invoicesOf(o),
      waits = sent.find((i) => !i.m),
      amt = ix.toInvoice(o),
      wrong = ix.misfits(o).map((i) => i.no + ' (' + i.co + ', ' + i.sys + ')'),
      no = 'INV-' + o.id + '-' + (sent.length + 1);
    if (waits) return { cta: 'Match ' + waits.no + ' in Settle', go: () => settle(waits.id) };
    return (
      amt > 0 && {
        cta: 'Simulate ERP invoice, ' + fmt(amt) + ' THB',
        hint:
          'For this demo. It covers what is received and not invoiced yet.' +
          (wrong.length ? ' ' + wrong.join(', ') + ' cannot be used, because this order is ' + o.co + ', ' + o.src + '.' : ''),
        go: () =>
          act(
            'receive_invoice',
            {
              p_provider: o.src,
              p_company: o.co,
              p_external_id: 'sim_' + no.toLowerCase(),
              p_number: no,
              p_vendor: o.vendor,
              p_date: today(),
              p_amount: amt,
              p_reference: o.id,
            },
            ({ id }) => settle(id, no + ' arrived. Check the amounts and match it.'),
          ),
      }
    );
  };

  const order = (o) => {
    const isOpen = o.st === 'ISSUED' || o.st === 'SENT',
      any = o.lines.some((x) => ix.received(x.id)),
      gives = ix.returns(o);
    const short = o.lines.filter((x) => ix.received(x.id) < x.qty),
      unpaid = [...new Set(o.lines.map((x) => x.l))].filter((id) => ix.used(id) < ix.due(id));
    const warn = [
      ...short.map((x) => ix.line(x.l).l.item + ': ' + fmt(ix.received(x.id)) + ' of ' + fmt(x.qty) + ' received'),
      ...unpaid.map((id) => id + ': invoices cover ' + fmt(ix.used(id)) + ' of ' + fmt(ix.due(id)) + ' received'),
    ];
    return {
      id: o.id,
      vendor: o.vendor,
      st: o.st,
      cls: CLS[o.st],
      next: ix.orderNext(o),
      facts: [
        ['Company', o.co + ', ' + o.src],
        ['Issued', o.by + ', ' + o.at],
        ['Sent to vendor', o.sAt || '–'],
        ...(o.dAt ? [[o.st === 'CLOSED' ? 'Closed' : 'Cancelled', o.dBy + ', ' + o.dAt]] : []),
        ...(o.dNote ? [['Reason', o.dNote]] : []),
      ],
      total: fmt(total(o.lines)),
      lines: o.lines.map((x) => {
        const { l, p } = ix.line(x.l);
        return {
          id: x.id,
          item: l.item,
          pr: l.id,
          open: sees(p) ? openPr(p.id) : null,
          who: p.by,
          budget: budget(l.b),
          qty: fmt(x.qty),
          got: fmt(ix.received(x.id)),
          price: fmt(x.price),
          amt: fmt(x.qty * x.price),
        };
      }),
      send:
        buyer && o.st === 'ISSUED'
          ? () =>
              act('send_purchase_order', { p_order: o.id }, () =>
                set(done({ toast: o.id + ' sent to ' + o.vendor + '. The requester can receive it now.' })),
              )
          : null,
      invoice: role === 'accounting' && o.st === 'SENT' ? invoiceStep(o) : null,
      receive: toReceive.includes(o) ? () => go('gr', { pcId: o.id }) : null,
      end: buyer &&
        isOpen &&
        (o.st === 'SENT' || !any) && {
          why: S.pcWhy || '',
          setWhy,
          close: o.st === 'SENT' && {
            warn,
            msg: gives
              ? fmt(gives) + ' goes back to the budget.'
              : 'No budget goes back now, because an item has more to order, another open order, or nothing left.',
            off: warn.length > 0 && !why,
            go: () =>
              act('close_purchase_order', { p_order: o.id, p_note: why }, ({ returned }) =>
                set(done({ toast: o.id + ' closed, ' + fmt(returned) + ' returned to the budget' })),
              ),
          },
          cancel: !any && {
            off: !why,
            go: () =>
              act('cancel_purchase_order', { p_order: o.id, p_note: why }, () =>
                set(done({ toast: o.id + ' cancelled. Its lines are back in To order and stay reserved.' })),
              ),
          },
        },
      map: map([...new Set(o.lines.map((x) => x.l))]),
      back: () => go('po', { pcTab: 'orders' }),
    };
  };

  /* goods receipts */
  const grScreen = () => {
    const R = toReceive.find((o) => o.id === S.pcId),
      typed = S.pcRq || {};
    const lines = R
      ? R.lines.filter(canReceive).map((x) => ({ x, max: x.qty - ix.received(x.id), n: typed[x.id] ?? x.qty - ix.received(x.id) }))
      : [];
    const high = lines.some((k) => k.n > k.max),
      sends = lines.filter((k) => k.n > 0);
    return {
      canAct: buyer || role === 'owner',
      // Also orders that someone else receives, without a button.
      waiting: [...toReceive, ...pos.filter((o) => o.st === 'SENT' && !ix.full(o) && !toReceive.includes(o))].map((o) => ({
        id: o.id,
        vendor: o.vendor,
        items: o.lines
          .filter((x) => ix.received(x.id) < x.qty)
          .map((x) => ix.line(x.l).l.item + ': ' + fmt(ix.received(x.id)) + ' of ' + fmt(x.qty) + ' received')
          .join(', '),
        sent: o.sAt,
        on: o === R,
        open: openPo(o.id),
        pick: toReceive.includes(o) ? () => set({ pcId: o.id, pcRq: {}, pcWhy: '', toast: '' }) : null,
      })),
      form: R && {
        id: R.id,
        vendor: R.vendor,
        lines: lines.map(({ x, max, n }) => ({
          id: x.id,
          item: ix.line(x.l).l.item,
          who: ix.line(x.l).p.by,
          max: fmt(max),
          qty: inp(n),
          setQty: (e) => set({ pcRq: { ...typed, [x.id]: num(e.target.value) } }),
          err: n > max ? 'Only ' + fmt(max) + ' left to receive' : '',
        })),
        note: S.pcWhy || '',
        setNote: setWhy,
        off: high || !sends.length,
        back: () => set({ pcId: '' }),
        go: () =>
          act('receive_goods', { p_order: R.id, p_note: why, p_lines: sends.map((k) => ({ l: k.x.id, qty: k.n })) }, ({ id, full }) =>
            set(
              done({
                pcId: '',
                pcRq: {},
                toast:
                  id +
                  ' saved. ' +
                  (full
                    ? 'Everything in ' + R.id + ' is received. Next, the ERP sends the invoice to Accounting.'
                    : R.id + ' still waits for the rest.'),
              }),
            ),
          ),
      },
      rows: grs.map((g) => {
        const o = S.pos.find((k) => k.id === g.po);
        return {
          id: g.id,
          po: o.id,
          vendor: o.vendor,
          open: openPo(o.id),
          items: g.lines.map((k) => ix.line(o.lines.find((x) => x.id === k.l).l).l.item + ' × ' + fmt(k.qty)).join(', '),
          by: g.by,
          at: g.at,
          note: g.note || '',
        };
      }),
    };
  };

  return { counts, budgetMap, screen: (k) => ({ pr: prScreen, po: poScreen, gr: grScreen })[k]?.() };
}
