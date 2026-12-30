'use client';

import React from 'react';
import { callDatabase } from './server/actions.js';
import { downloadSummary } from './export.js';
import { addDays, dayOf, daysBetween, eventDays, replayRange, today, upTo, windowOf } from './replay.js';
import { ACTIONS, followUps, margin, projectErrors, projectTotals, targetOf } from './project.js';
import { cents, partsError, sameRef, suggestParts } from './match.js';
import { processScreens } from './processView.js';
import { mergeSnapshot } from './snapshot.js';
import { ERPS, REQUESTERS, TYPES } from './sources.js';
import { isPool, poolOf, poolTotals, splitCheck, splitNet } from './split.js';
import View from './View.jsx';

const PEOPLE = ['Pakorn Wattanakul', 'Manassawee Thongdee', 'Teerapat Sukjai', 'Onanong Prommas', 'Kitti Saengthong', 'Nattaya Boonmee'];
const CA = 'Company A',
  CB = 'Company B',
  COS = [CA, CB];
const DEPTS = { [CA]: ['MKT', 'IT', 'HR', 'OPS'], [CB]: ['MKT', 'OPS', 'FIN'] };
const dn = (d, co) => d + ', ' + co;
const DIR = { person: PEOPLE, department: COS.flatMap((c) => DEPTS[c].map((d) => dn(d, c))), company: COS };
const TL = { person: 'Person', department: 'Department', company: 'Company' };
const DEF = ['category', 'costType'];
const av = (b, k) => (b.attrs.find((a) => a.k === k) || {}).v || '';
const defs = () => DEF.map((k) => ({ k, v: '' }));
const GL = [
  ...[
    ['D365BC', '10100', 'Marketing & advertising'],
    ['D365BC', '10200', 'Travel & entertainment'],
    ['D365BC', '10300', 'Software & cloud'],
    ['D365BC', '10400', 'Professional fees'],
    ['D365BC', '15100', 'Computer equipment'],
    ['D365BC', '15200', 'Software (capitalized)'],
    ['Peak', '400100', 'Freight & logistics'],
    ['Peak', '400200', 'Training & development'],
    ['Peak', '400300', 'Office supplies'],
  ].map((a) => [CA, ...a]),
  ...[
    ['D365BC', '10100', 'Sales promotion'],
    ['D365BC', '10200', 'Travel'],
    ['D365BC', '10500', 'Rent & utilities'],
    ['Peak', '400100', 'Delivery'],
    ['Peak', '400300', 'Office supplies'],
  ].map((a) => [CB, ...a]),
]
  .map(([co, src, code, name]) => ({ key: co + '|' + src + ':' + code, co, src, code, name }))
  .sort((a, b) => a.co.localeCompare(b.co) || a.src.localeCompare(b.src) || a.code.localeCompare(b.code, 'en', { numeric: true }));
const SRC = [...new Set(GL.map((g) => g.src))];
const gla = (k) => GL.find((g) => g.key === k) || { src: '', code: '', name: '' };
const glName = (k) => {
  if (!k) return 'No G/L account';
  const g = gla(k);
  return g.src + ' ' + g.code + ' ' + g.name;
};
// Where a reservation comes from. Rows from before the types existed have none.
const docOf = (r) => [r.type, r.sys, r.ref].filter(Boolean).join(' · ');
// Rows from before the providers existed have a document type there, which the server refuses.
const sender = (r) => (REQUESTERS.includes(r.sys) ? r.sys : undefined);
const ME = { accounting: 'Natcha Srisuk', owner: PEOPLE[0], approver: 'Wipa Chanpen', viewer: 'Auditor', procurement: 'Preecha Lertwong' };
const MGRS = {
  'manager-mkt': { name: 'Siriporn Chaiwat', dept: 'MKT', cos: [CA, CB], title: 'Marketing Manager' },
  'manager-it': { name: 'Anan Phromsiri', dept: 'IT', cos: [CA], title: 'IT Manager' },
};
const PST = { DRAFT: 'grey', SUBMITTED: 'amber', RETURNED: 'red', APPROVED: 'green' };
const vName = (x) => (x && (x.vers || []).length ? 'v' + x.vers.length : '');
const PC = Object.fromEntries(PEOPLE.map((n, i) => [n, i === 5 ? CB : CA])),
  PD = Object.fromEntries(['MKT', 'MKT', 'IT', 'HR', 'OPS', 'MKT'].map((d, i) => [PEOPLE[i], dn(d, PC[PEOPLE[i]])]));
const canUse = (n, b) => b.owners.some((o) => (o.t === 'person' ? o.n === n : o.t === 'department' ? o.n === PD[n] : o.n === PC[n]));
// Same rule as budget_in_department() in the database.
const inDept = (b, d) => b.owners.some((o) => (o.t === 'person' ? PD[o.n] : o.t === 'department' ? o.n : '') === dn(d, b.co));
const MY = { person: PEOPLE[0], department: dn('MKT', CA), company: CA };
const fmt = (n) => (n < 0 ? '−' : '') + Math.abs(n).toLocaleString('en-US');
const num = (s) => Number(String(s ?? '').replace(/[^0-9]/g, '')) || 0;
const inp = (n) => (n ? n.toLocaleString('en-US') : '');
const STC = {
  OPEN: 'green',
  CLOSING: 'amber',
  CLOSED: 'grey',
  HELD: 'blue',
  PENDING_APPROVAL: 'amber',
  SETTLED: 'green',
  RELEASED: 'grey',
  APPROVED: 'green',
  REJECTED: 'red',
  SPLIT: 'blue',
};
const LTC = {
  ALLOCATE: 'green',
  ADJUST: 'green',
  TRANSFER_IN: 'green',
  TRANSFER_OUT: 'grey',
  RESERVE: 'amber',
  RELEASE: 'grey',
  CONSUME: 'blue',
};

export default class BudgetApp extends React.Component {
  state = { ...this.props.snapshot, done: [], busy: false };

  /* ---------- talking to the database ---------- */

  draft = null; // a Plan, Adjust or Project Request draft with typing that is not saved yet
  saving = Promise.resolve();

  componentDidMount() {
    document.addEventListener('visibilitychange', this.onVisibility);
    window.addEventListener('beforeunload', this.onLeave);
  }

  componentWillUnmount() {
    clearTimeout(this.timer);
    document.removeEventListener('visibilitychange', this.onVisibility);
    window.removeEventListener('beforeunload', this.onLeave);
  }

  onLeave = (e) => {
    if (this.draft) e.preventDefault();
  };

  // Other people use the same data, so read it again when this tab comes back.
  onVisibility = () => {
    if (document.hidden) this.flush();
    else if (!this.running) this.send('get_snapshot').then((r) => this.apply(r));
  };

  async send(fn, args) {
    let r;
    try {
      r = await callDatabase(fn, args);
    } catch {
      r = { ok: false, code: 'OFFLINE', message: 'The server cannot be reached. Check your connection and try again.' };
    }
    return r;
  }

  apply(r, draft = this.draft) {
    if (r.snapshot) this.setState((s) => mergeSnapshot(s, r.snapshot, draft));
  }

  // One change at a time: a second click while one is running does nothing.
  async run(fn, args, after, failed) {
    if (this.running) return;
    this.running = true;
    this.setState({ busy: true });
    const closes = /^(submit|delete)_(plan|adjustment|project)$|^reset_/.test(fn);
    if (closes) clearTimeout(this.timer); // these carry the latest lines, or throw them away
    await this.saving;
    const r = await this.send(fn, args);
    this.running = false;
    if (r.ok && closes) this.dropDraft();
    else if (closes) this.flush();
    this.apply(r);
    this.setState({ busy: false, confirm: false });
    if (r.ok) after(r.result);
    else this.setState(failed ? failed(r) : { toast: r.message });
  }

  dropDraft() {
    clearTimeout(this.timer);
    this.draft = null;
  }

  // Called after every edit of a draft. It is saved after a short pause.
  touch(kind, id, actor) {
    this.draft = { kind, id, actor, rev: (this.draft?.rev || 0) + 1 };
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.flush(), 700);
  }

  flush() {
    clearTimeout(this.timer);
    const d = this.draft,
      x = d && this.state[d.kind].find((k) => k.id === d.id);
    if (!x || d.sent === d.rev) return;
    d.sent = d.rev;
    const [fn, own] = {
        plans: ['save_plan', { p_plan: x.id }],
        adjs: ['save_adjustment', { p_adjustment: x.id, p_reason: x.reason }],
        projects: ['save_project', { p_project: x.id, p_head: x.head }],
      }[d.kind],
      args = { p_actor: d.actor, p_lines: x.lines, ...own };
    this.saving = this.saving.then(async () => {
      const r = await this.send(fn, args);
      const now = r.snapshot?.[d.kind].find((k) => k.id === d.id),
        gone = r.snapshot && !['DRAFT', 'RETURNED'].includes(now?.st);
      if ((r.ok || gone) && this.draft === d) this.draft = null;
      // What is on the screen stays, also typing that came after this save.
      this.apply(r, this.draft || d);
      if (!r.ok) this.setState({ toast: d.id + ' is not saved: ' + r.message });
    });
  }

  /* ---------- balances and view model ---------- */

  bal(b, y, upto) {
    const s = { base: 0, tr: 0, res: 0, con: 0 };
    (upto || this.state.ledger).forEach((e) => {
      if (e.b !== b || e.y !== y) return;
      if (e.t === 'ALLOCATE' || e.t === 'ADJUST') s.base += e.amt;
      else if (e.t === 'TRANSFER_IN') s.tr += e.amt;
      else if (e.t === 'TRANSFER_OUT') s.tr -= e.amt;
      else if (e.t === 'RESERVE') s.res += e.amt;
      else if (e.t === 'RELEASE') s.res -= e.amt;
      else if (e.t === 'CONSUME') {
        s.res -= e.amt;
        s.con += e.amt;
      }
    });
    s.al = s.base + s.tr;
    const net = splitNet(this.state.splits, b, y);
    // The amount someone set: a split budget starts with what it got from the pool.
    s.set = s.base + Math.max(net, 0);
    // The same after splits. Next year starts from this, so a split is not counted twice.
    s.own = s.base + net;
    s.av = s.al - s.res - s.con;
    s.pend = this.state.resv.filter((r) => r.b === b && r.y === y && r.st === 'PENDING_APPROVAL').reduce((a, r) => a + r.over, 0);
    const base = Math.max(s.al, s.res + s.con, 1);
    s.wc = (s.con / base) * 100 + '%';
    s.wr = (s.res / base) * 100 + '%';
    s.pct = s.al ? Math.round(((s.res + s.con) / s.al) * 100) + '%' : 'Not set';
    return s;
  }

  renderVals() {
    const S = this.state,
      p = this.props,
      set = (o) => this.setState(o);
    const picked = S.role ?? p.role ?? 'accounting',
      roleId = picked === 'manager' ? 'manager-mkt' : picked,
      role = MGRS[roleId] ? 'manager' : roleId,
      MGR = MGRS[roleId] || MGRS['manager-mkt'];
    const y = Number(S.y ?? p.year ?? 2026);
    let scr = S.screen ?? p.screen ?? 'list';
    const allow = {
      list: 1,
      summary: 1,
      detail: 1,
      history: 1,
      pr: 1,
      po: 1,
      gr: 1,
      plan: role === 'manager' || role === 'accounting',
      adjust: role === 'manager' || role === 'accounting',
      project: role === 'manager' || role === 'accounting' || role === 'approver',
      settle: role === 'accounting' || role === 'viewer',
      form: role === 'accounting',
      fiscal: role === 'accounting',
      attributes: role === 'accounting',
      prep: role === 'accounting',
      use: role === 'accounting' || role === 'owner',
      transfer: role === 'accounting',
      split: role === 'accounting',
      approval: role === 'approver',
    };
    if (!allow[scr]) scr = 'list';
    const me = role === 'manager' ? MGR.name : ME[role],
      bid = S.bid ?? p.budget ?? 'bgt_m0a7x4jp';
    const act = (fn, args, after, failed) => this.run(fn, { p_actor: roleId, ...args }, after, failed),
      errIn = (k) => (r) => ({ [k]: r.message });
    const go = (screen, o) => {
      this.flush();
      set({
        screen,
        toast: '',
        confirm: false,
        ack: false,
        openId: '',
        note: '',
        dErr: '',
        aOpen: false,
        aAmt: null,
        plErr: '',
        plNote: '',
        adErr: '',
        adNote: '',
        adTry: false,
        adSel: [],
        vcL: '',
        vcR: '',
        vcAsk: false,
        rsAsk: false,
        pqErr: '',
        pqNote: '',
        pqTry: false,
        stId: '',
        pcId: '',
        pcWhy: '',
        pcDrop: '',
        pcRq: {},
        ...(o || {}),
      });
    };
    const ev = (k) => (e) => set({ [k]: e.target.value });
    const isSetIn = (b, yy) => this.bal(b.id, yy).set !== 0;
    // A pool counts as used after its first split.
    const isUsed = (id) => S.resv.some((r) => r.b === id) || S.splits.some((x) => x.b === id);
    const nm = (id) => byId(id).name;
    const scoped = role === 'owner' || role === 'manager';
    const owns = (b) =>
      role === 'manager'
        ? MGR.cos.includes(b.co) && inDept(b, MGR.dept)
        : b.owners.some((o) => (role === 'owner' ? MY[o.t] === o.n : o.n === me));
    const byId = (id) => S.budgets.find((b) => b.id === id) || S.budgets[0];
    const UP = '#117A45',
      DOWN = '#A3231B',
      FLAT = '#44515B';
    const chg = (n) => (n > 0 ? UP : n < 0 ? DOWN : FLAT);
    const signed = (n) => (n > 0 ? '+' : '') + fmt(n);
    const EFF = { ALLOCATE: 1, ADJUST: 1, TRANSFER_IN: 1, TRANSFER_OUT: -1, RESERVE: -1, RELEASE: 1, CONSUME: 0 };
    const avc = (n) => (n < 0 ? '#A3231B' : '#15222D');
    const dash = (has, n) => (has ? fmt(n) : '–');
    if (scr === 'detail' && scoped && !owns(byId(bid))) scr = 'list';
    if (scr === 'split' && !(S.sp && S.budgets.some((b) => b.id === S.sp.bid))) scr = 'list';
    const coOf = (id) => byId(id).co,
      mine = (x) => MGR.cos.includes(x.co) && x.dept === MGR.dept,
      mgCos = MGR.cos.join(' and '),
      pickCo = (v) => (MGR.cos.includes(v) ? v : MGR.cos[0]),
      npCo = pickCo(S.npCo),
      adCo = pickCo(S.adCo);
    const nameUsed = (n, co, not) =>
      S.budgets.some((b) => b.co === co && b.id !== not && b.name.trim().toLowerCase() === n.trim().toLowerCase());

    const allY = Object.keys(S.years)
        .map(Number)
        .sort((a, b) => a - b),
      live = (b, yy) => !b.last || b.last >= yy;

    // The project that a request comes from, with a way to open it for those who may.
    const projectOf = (x) => {
      const from = x && x.prj && S.projects.find((k) => k.id === x.prj);
      if (!from) return undefined;
      const text = from.id + ' ' + from.head.title;
      return allow.project && (role !== 'manager' || mine(from)) ? { text, open: () => go('project', { pqId: from.id }) } : { text };
    };

    /* inbox */
    const reqs = [
      ...S.resv.filter((r) => r.st === 'PENDING_APPROVAL').map((r) => ({ type: 'over', o: r })),
      ...S.transfers.filter((r) => r.st === 'PENDING_APPROVAL').map((r) => ({ type: 'transfer', o: r })),
      ...S.projects.filter((r) => r.st === 'SUBMITTED').map((r) => ({ type: 'project', o: r })),
    ].sort((a, b) => (a.o.at < b.o.at ? -1 : 1));
    const needs = S.resv.filter((r) => r.st === 'PENDING_APPROVAL' && r.wait);

    /* process: PR, PO and GR */
    const pc = processScreens({
      S,
      set,
      go,
      act,
      role,
      me,
      mine,
      fmt,
      inp,
      num,
      y: S.years[y] === 'OPEN' ? y : allY.find((k) => S.years[k] === 'OPEN'),
      bal: (b, yy) => this.bal(b, yy),
      canUse,
      byId,
      isPool,
      live,
      resvCls: STC,
      signed,
      chg,
      openProject: (p) => (allow.project && (role !== 'manager' || mine(p)) ? () => go('project', { pqId: p.id }) : null),
      openBudget: (id, yy) => (!scoped || owns(byId(id)) ? () => go('detail', { bid: id, y: yy, tab: 'map' }) : null),
    });

    // [screen, label, count, group]
    const navDef = [
      ['project', 'Project', role === 'manager' ? S.projects.filter((x) => x.st === 'RETURNED' && mine(x)).length : 0],
      ['pr', 'Purchase request (PR)', pc.counts.pr, 'Process'],
      ['po', 'Purchase order (PO)', pc.counts.po, 'Process'],
      ['gr', 'Goods receipt (GR)', pc.counts.gr, 'Process'],
      ['list', 'Budget list'],
      ['summary', 'Budget Summary'],
      ['plan', 'Plan budget', S.plans.filter((x) => (role === 'manager' ? x.st === 'RETURNED' && mine(x) : x.st === 'SUBMITTED')).length],
      [
        'adjust',
        'Adjust budget',
        S.adjs.filter((x) => (role === 'manager' ? x.st === 'RETURNED' && mine(x) : x.st === 'SUBMITTED')).length,
      ],
      ['use', 'Try a budget'],
      ['settle', 'Settle', role === 'accounting' ? S.invs.filter((x) => !x.m).length : 0],
      ['history', 'History'],
      ['transfer', 'Transfer', needs.length],
      ['approval', 'Approval inbox', reqs.length],
      ['fiscal', 'Fiscal year'],
      ['attributes', 'Attributes'],
    ];
    const nav = navDef
      .filter((n) => allow[n[0]])
      .map(([k, label, count, group = k === 'project' ? '' : 'Budget']) => {
        const on =
          scr === k || (k === 'list' && (scr === 'detail' || scr === 'form' || scr === 'split')) || (k === 'fiscal' && scr === 'prep');
        return {
          label,
          group,
          count: count ? String(count) : '',
          cur: on ? 'page' : undefined,
          bg: on ? '#2C4252' : 'transparent',
          fg: on ? '#FFFFFF' : '#C9D4DB',
          go: () => go(k, k === 'plan' ? { plId: '' } : k === 'adjust' ? { adId: '' } : k === 'project' ? { pqId: '' } : {}),
        };
      });

    // The menu in groups. A closed group shows the counts of its pages together, and that the page is in it.
    const menus = [...new Set(nav.map((n) => n.group))].map((label) => {
      const items = nav.filter((n) => n.group === label),
        shut = !!S.navShut?.[label],
        waits = items.reduce((a, n) => a + Number(n.count), 0);
      return {
        label,
        items,
        open: !shut,
        cur: shut && items.some((n) => n.cur),
        count: shut && waits ? String(waits) : '',
        toggle: () => set({ navShut: { ...S.navShut, [label]: !shut } }),
      };
    });

    /* list: year > company > pools, then G/L source > G/L account > budget */
    const q = (S.q || '').trim().toLowerCase(),
      ly = S.ly || '',
      lsrc = S.lsrc || '',
      lco = S.lco || '';
    const hasBase = (b, yy) => {
      const v = this.bal(b.id, yy);
      return v.base > 0 || v.tr !== 0; // money can also come only from transfers
    };
    const inYear = (b, yy) =>
      hasBase(b, yy) || (S.years[yy] === 'OPEN' && (live(b, yy) || S.showEnded) && allY.some((n) => n < yy && hasBase(b, n)));
    const match = S.budgets.filter(
      (b) =>
        (!scoped || owns(b)) &&
        (!lco || b.co === lco) &&
        (!lsrc || gla(b.gl).src === lsrc) &&
        (!S.cost || av(b, 'costType') === (S.cost === 'none' ? '' : S.cost)) &&
        (!q ||
          (b.id + b.co + b.name + glName(b.gl) + b.owners.map((o) => o.n).join() + b.attrs.map((a) => a.v).join())
            .toLowerCase()
            .includes(q)),
    );
    // it: [{b, g, s}] of one year. o: {rows, xk: state key of the open groups, all, open: ignore closed groups, dflt, leaf}
    const tree = (yy, it, { rows, xk, all, open, dflt, leaf }) => {
      const xp = S[xk] || {};
      const grp = (lv, k, label, items, dflt, chip) => {
        const on = open || (xp[k] ?? all ?? dflt),
          t = { al: 0, res: 0, con: 0, av: 0, pend: 0 };
        items.forEach((x) =>
          Object.keys(t).forEach((f) => {
            t[f] += x.s[f];
          }),
        );
        const base = Math.max(t.al, t.res + t.con, 1);
        rows.push({
          key: k,
          isG: true,
          isB: false,
          lv,
          on,
          label,
          sub: items.length + (items.length === 1 ? ' budget' : ' budgets'),
          chip: chip || '',
          cls: chip ? STC[chip] : '',
          rot: on ? '90deg' : '0deg',
          pad: '6px 14px 6px ' + (14 + lv * 20) + 'px',
          bg: ['#D5DFE6', '#E1E9ED', '#EDF2F4', '#F6F8F9'][lv],
          fw: lv === 3 ? 500 : 600,
          fs: lv ? '14.5px' : '16px',
          a1: '',
          a2: '',
          owners: '',
          alloc: fmt(t.al),
          res: fmt(t.res),
          con: fmt(t.con),
          av: fmt(t.av),
          avc: avc(t.av),
          pend: '',
          wc: (t.con / base) * 100 + '%',
          wr: (t.res / base) * 100 + '%',
          pct: t.al ? Math.round(((t.res + t.con) / t.al) * 100) + '%' : 'Not set',
          toggle: () => set({ [xk]: { ...xp, [k]: !on } }),
        });
        return on;
      };
      const add = ({ b, s }) =>
        rows.push({
          key: yy + '|' + b.id,
          isG: false,
          isB: true,
          lv: 4,
          yy,
          name: b.name,
          pad: '8px 14px 8px ' + (isPool(b) ? 94 : 114) + 'px',
          bg: '#FFFFFF',
          fw: 400,
          a1: av(b, 'category') || (av(b, 'costType') ? '' : 'Not set'),
          a2: av(b, 'costType'),
          owners: b.owners[0].n.replace(', ' + b.co, '') + (b.owners.length > 1 ? ' +' + (b.owners.length - 1) : ''),
          alloc: dash(s.al, s.al),
          res: dash(s.al, s.res),
          con: dash(s.al, s.con),
          av: dash(s.al, s.av),
          avc: avc(s.av),
          pend: s.pend ? fmt(s.pend) : '',
          wc: s.wc,
          wr: s.wr,
          pct: live(b, yy) ? s.pct : 'Ended ' + b.last,
          ...leaf(b, yy),
        });
      if (!it.length || !grp(0, String(yy), String(yy), it, dflt, S.years[yy])) return;
      COS.forEach((co) => {
        const ic = it.filter((x) => x.b.co === co);
        if (!ic.length || !grp(1, yy + '|' + co, co, ic, true)) return;
        const ip = ic.filter((x) => isPool(x.b)).sort((a, b) => a.b.name.localeCompare(b.b.name));
        if (ip.length && grp(2, yy + '|' + co + '|pool', 'Pools (no G/L account)', ip, true)) ip.forEach(add);
        SRC.forEach((src) => {
          const is = ic.filter((x) => x.g.src === src);
          if (!is.length || !grp(2, yy + '|' + co + '|' + src, src, is, true)) return;
          GL.filter((g) => g.co === co && g.src === src).forEach((g) => {
            const ig = is.filter((x) => x.g.key === g.key).sort((a, b) => a.b.name.localeCompare(b.b.name));
            if (!ig.length || !grp(3, yy + '|' + g.key, g.code + ' ' + g.name, ig, true)) return;
            ig.forEach(add);
          });
        });
      });
    };
    const rows = [];
    allY
      .slice()
      .reverse()
      .filter((yy) => !ly || String(yy) === ly)
      .forEach((yy) =>
        tree(
          yy,
          match.filter((b) => inYear(b, yy)).map((b) => ({ b, g: gla(b.gl), s: this.bal(b.id, yy) })),
          {
            rows,
            xk: 'xp',
            all: S.xpAll,
            open: !!q,
            dflt: yy === 2026 || !!ly,
            leaf: (b) => ({ open: () => go('detail', { bid: b.id, y: yy, tab: 'overview' }) }),
          },
        ),
      );

    /* budget summary: one budget year at the end of a chosen day */
    const summary = () => {
      const vis = S.ledger.filter((e) => !scoped || owns(byId(e.b))),
        yrs = allY.filter((n) => vis.some((e) => e.y === n));
      if (!yrs.length) return { none: true };
      const now = today(),
        want = Number(S.sy || now.slice(0, 4)),
        yy = yrs.includes(want) ? want : yrs.at(-1),
        all = vis.filter((e) => e.y === yy),
        { start, end } = replayRange(all, yy, S.years[yy], now),
        day = S.sd && S.sd >= start && S.sd <= end ? S.sd : end,
        past = day < end;
      const inY = S.budgets.filter((b) => all.some((e) => e.b === b.id)),
        sel = inY.find((b) => b.id === S.sb),
        led = sel ? all.filter((e) => e.b === sel.id) : all,
        until = upTo(all, day),
        days = eventDays(led),
        len = Number(S.sw || 0),
        w = windowOf({ start, end }, len, S.ss, day), // what the slider covers
        n = daysBetween(w.start, w.end),
        pick = (d, from) => () => set({ sd: d === end ? '' : d, ss: from || w.start, sg: undefined });
      // Moves the window by its own length and keeps the thumb where it is.
      const move = (by) => {
        const room = by < 0 ? -daysBetween(start, w.start) : daysBetween(w.end, end),
          d = by < 0 ? Math.max(by, room) : Math.min(by, room);
        return d ? pick(addDays(day, d), addDays(w.start, d)) : null;
      };
      const prev = days.filter((d) => d < day).at(-1),
        next = days.find((d) => d > day),
        long = (d) =>
          new Date(d).toLocaleDateString('en-GB', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }),
        at = (d) => (n ? daysBetween(w.start, d) / n : 1),
        inW = (d) => d >= w.start && d <= w.end;
      // The slider covers exactly a..b; the selected day moves to the nearest end when it falls outside.
      const cover = (a, b) => {
        const d = day < a ? a : day > b ? b : day;
        set({ sw: a === start && b === end ? 0 : daysBetween(a, b) + 1, ss: a, sd: d === end ? '' : d, sg: undefined });
      };
      // S.sg is the date being typed. A date that is half typed or not allowed stays in its field and moves nothing.
      const field = (k, value, min, max, apply) => ({
        value: S.sg?.k === k ? S.sg.v : value,
        min,
        max,
        disabled: min > max,
        change: (e) => {
          const v = e.target.value;
          if (v >= min && v <= max) apply(v);
          else set({ sg: { k, v, err: v ? 'Choose a date from ' + long(min) + ' to ' + long(max) : '' } });
        },
        done: () => set({ sg: undefined }),
      });
      const dateErr = S.sg?.err || '';
      // Labels are months, or days when the window is short; never more than about twelve.
      const byDay = n <= 100,
        labels = Array.from({ length: n + 1 }, (_, i) => addDays(w.start, i)).filter((d) => byDay || d.endsWith('-01')),
        step = Math.ceil(labels.length / (byDay ? 8 : 12));
      // An approval that is still open has no history, so it shows only on the last day.
      const items = inY.map((b) => {
        const s = this.bal(b.id, yy, until);
        return { b, g: gla(b.gl), s: past ? { ...s, pend: 0 } : s };
      });
      const sRows = [];
      tree(yy, items, {
        rows: sRows,
        xk: 'sxp',
        dflt: true,
        leaf: (b) => ({
          sel: b.id === sel?.id,
          bg: b.id === sel?.id ? '#E2ECF6' : '#FFFFFF',
          open: () => set({ sb: b.id === sel?.id ? '' : b.id }),
        }),
      });
      const EVN = {
        ALLOCATE: 'Amount set',
        ADJUST: 'Amount changed',
        TRANSFER_IN: 'Transfer in',
        TRANSFER_OUT: 'Transfer out',
        RESERVE: 'Reserved',
        CONSUME: 'Used',
        RELEASE: 'Released',
      };
      const log = upTo(led, day)
        .map((e, i) => ({ e, i }))
        .sort((a, b) => (a.e.at === b.e.at ? b.i - a.i : a.e.at < b.e.at ? 1 : -1))
        .map(({ e }) => {
          const r = S.resv.find((x) => x.id === e.ref);
          return {
            at: e.at,
            hot: dayOf(e) === day,
            bid: e.b,
            amount: e.amt,
            effect: EFF[e.t] * e.amt,
            ev: S.splits.some((x) => x.id === e.ref) ? (e.t === 'TRANSFER_IN' ? 'Split in' : 'Split out') : EVN[e.t],
            cls: LTC[e.t],
            name: nm(e.b),
            co: coOf(e.b),
            id: e.ref,
            doc: r ? docOf(r) : '',
            type: r?.type || '',
            prov: r?.sys || '',
            pid: r?.ref || '',
            note: e.note || '',
            by: r ? r.by : e.by,
            via: r ? e.by : '',
            amt: EFF[e.t] ? signed(EFF[e.t] * e.amt) : fmt(e.amt),
            ac: chg(EFF[e.t] * e.amt),
          };
        });
      const hot = log.filter((x) => x.hot).length;
      return {
        y: String(yy),
        yrs: yrs.map(String),
        setY: (e) => set({ sy: e.target.value, sd: '', ss: '', sg: undefined }),
        st: S.years[yy],
        cls: STC[S.years[yy]],
        n,
        i: daysBetween(w.start, day),
        slide: (e) => pick(addDays(w.start, Number(e.target.value)))(),
        day: long(day),
        go: field('go', day, start, end, (d) => pick(d)()),
        from: field('from', w.start, start, addDays(w.end, -1), (d) => cover(d, w.end)),
        to: field('to', w.end, addDays(w.start, 1), end, (d) => cover(w.start, d)),
        dateErr,
        win: String(w.start > start || w.end < end ? len : 0),
        custom: ![0, 90, 30, 7].includes(len) && (w.start > start || w.end < end) ? n + 1 + ' days' : '',
        setWin: (e) => set({ sw: e.target.value, ss: addDays(day, -Math.floor(Number(e.target.value) / 2)) }),
        earlier: move(-len),
        later: move(len),
        isNow: day === now,
        past,
        hot: hot ? hot + (hot === 1 ? ' entry' : ' entries') + ' on this day' : 'No entries on this day',
        marks: days.filter(inW).map((d) => ({ d, at: at(d), on: d === day })),
        ticks: labels
          .filter((_, i) => i % step === 0)
          .map((d) => ({
            d,
            at: at(d),
            t: new Date(d).toLocaleDateString('en-GB', {
              timeZone: 'UTC',
              month: 'short',
              ...(byDay ? { day: 'numeric' } : d.slice(5, 7) === '01' || n > 366 ? { year: '2-digit' } : {}),
            }),
          })),
        prev: prev && pick(prev),
        next: next && pick(next),
        toEnd: past ? pick(end) : null,
        save: () =>
          downloadSummary({
            year: yy,
            status: S.years[yy],
            day,
            now,
            viewer: me,
            only: sel ? sel.name + ', ' + sel.co : '',
            past,
            budgets: items
              .slice()
              .sort(
                (a, b) =>
                  a.b.co.localeCompare(b.b.co) ||
                  a.g.src.localeCompare(b.g.src) ||
                  a.g.code.localeCompare(b.g.code, 'en', { numeric: true }) ||
                  a.b.name.localeCompare(b.b.name),
              )
              .map(({ b, g, s }) => ({
                ...s,
                id: b.id,
                name: b.name,
                type: isPool(b) ? 'Pool' : 'Standard',
                co: b.co,
                src: g.src,
                code: g.code,
                gl: g.name,
                category: av(b, 'category'),
                costType: av(b, 'costType'),
                owners: b.owners.map((o) => o.n).join('; '),
              })),
            log,
          }).catch(() => set({ toast: 'The Excel file could not be created. Try again.' })),
        rows: sRows,
        log,
        sel: sel ? sel.name + ', ' + sel.co : '',
        clear: () => set({ sb: '' }),
      };
    };
    const su = scr === 'summary' ? summary() : null;

    /* detail */
    const B = byId(bid),
      bs = this.bal(B.id, y),
      tabDef = [
        ['overview', 'Overview by year'],
        ['map', 'Map'],
        ['ledger', 'Ledger'],
        isPool(B) ? ['splits', 'Budgets from this pool'] : ['reservations', 'Reservations'],
        ['info', 'Owners & attributes'],
      ],
      // The remembered tab may not exist here: a pool has no reservations.
      tabAsk = S.tab ?? p.tab,
      tabK = tabDef.some(([k]) => k === tabAsk) ? tabAsk : 'overview';
    const bPool = isPool(B),
      bTot = poolTotals(bs, S.splits, B.id, y),
      bFrom = poolOf(S.splits, B.id);
    const seePool = (id) => !scoped || owns(byId(id)),
      fromSplits = S.splits
        .filter((x) => x.b === B.id && x.y === y)
        .flatMap((x) =>
          x.lines.map((l) => ({
            id: x.id,
            at: x.at,
            by: x.by,
            note: x.note || '',
            name: nm(l.b),
            gl: glName(byId(l.b).gl),
            amt: fmt(l.amt),
            open: seePool(l.b) ? () => go('detail', { bid: l.b, y: x.y, tab: 'overview' }) : null,
          })),
        );
    const yl = S.ledger
      .filter((e) => e.b === B.id && e.y === y)
      .map((e, i) => ({ e, i }))
      .sort((a, b) => (a.e.at === b.e.at ? a.i - b.i : a.e.at < b.e.at ? -1 : 1))
      .map((x) => x.e);
    const ltype = S.ltype || '';
    const ledger = yl
      .map((e, i) => ({
        at: e.at,
        t: e.t,
        cls: LTC[e.t],
        ref: e.ref,
        note: e.note || '',
        by: e.by,
        amt: EFF[e.t] ? signed(EFF[e.t] * e.amt) : fmt(e.amt),
        ac: chg(EFF[e.t] * e.amt),
        run: fmt(this.bal(B.id, y, yl.slice(0, i + 1)).av),
      }))
      .reverse()
      .filter((e) => !ltype || e.t === ltype);
    const resv = S.resv
      .filter((r) => r.b === B.id && r.y === y)
      .slice()
      .reverse()
      .map((r) => ({
        id: r.id,
        by: r.by,
        type: r.type || '',
        memo: r.note || '',
        sys: r.sys,
        ref: r.ref,
        at: r.at,
        amt: fmt(r.amt),
        fx: r.fx || '',
        act: r.act != null ? fmt(r.act) : '–',
        st: r.st,
        cls: STC[r.st],
        note:
          r.st === 'PENDING_APPROVAL'
            ? fmt(r.held) + ' held, ' + fmt(r.over) + ' pending'
            : r.st === 'HELD' && r.act
              ? fmt(r.held) + ' still reserved'
              : '',
      }));
    const laterSet = allY.filter((n) => n > 2026 && isSetIn(B, n));
    const canTransfer = live(B, y) && S.years[y] === 'OPEN' && role === 'accounting';

    /* form */
    const F = S.form ||
        (p.prefill === 'form' &&
          S.form === undefined && {
            editing: '',
            name: 'Launch A travel',
            co: CA,
            id: '',
            gl: CA + '|D365BC:10200',
            amt: 120000,
            owners: [
              { t: 'department', n: dn('MKT', CA) },
              { t: 'person', n: PEOPLE[1] },
            ],
            attrs: defs(),
          }) || { editing: '', name: '', co: '', id: '', gl: '', owners: [], attrs: defs() },
      fe = S.fErr || {};
    const fY = F.y ?? (S.years[y] === 'OPEN' ? y : allY.find((n) => S.years[n] === 'OPEN'));
    const sf = (o) => set({ form: { ...F, ...o }, fErr: {} });
    const fPool = F.type === 'POOL';
    const saveForm = () => {
      const e = {};
      if (!F.name.trim()) e.name = 'Enter a budget name';
      else if (F.co && nameUsed(F.name, F.co, F.editing)) e.name = F.co + ' already has a budget with this name';
      if (!F.co) e.co = 'Select a company';
      if (!fPool && !F.gl) e.gl = 'Select a G/L source and account';
      if (!F.editing && !F.amt) e.amt = 'Enter an amount';
      if (!F.owners.length) e.owner = 'Add at least one owner';
      if (Object.keys(e).length) return set({ fErr: e });
      const args = { p_name: F.name.trim(), p_company: F.co, p_gl: F.gl, p_owners: F.owners, p_attrs: F.attrs };
      const failed = (r) => (r.code === 'NAME_TAKEN' ? { fErr: { name: r.message } } : { toast: r.message });
      if (F.editing)
        return act(
          'update_budget',
          { ...args, p_budget: F.editing },
          ({ id }) => go('detail', { bid: id, tab: 'info', form: null, toast: args.p_name + ' saved' }),
          failed,
        );
      act(
        'create_budget',
        { ...args, p_year: fY, p_amount: F.amt, p_type: fPool ? 'POOL' : 'STANDARD' },
        ({ id }) =>
          go('detail', {
            bid: id,
            tab: 'overview',
            form: null,
            y: fY,
            toast: args.p_name + ' created in ' + F.co + ' with ID ' + id + ' and ' + fmt(F.amt) + ' for ' + fY + '.',
          }),
        failed,
      );
    };
    const ot = S.ot || 'person';
    const fSrc = F.src ?? gla(F.gl).src;
    const glShare = S.budgets.filter((b) => b.gl === F.gl && b.id !== F.editing).map((b) => b.name);
    const setAttr = (k, v) =>
      sf({ attrs: F.attrs.some((a) => a.k === k) ? F.attrs.map((a) => (a.k === k ? { k, v } : a)) : [...F.attrs, { k, v }] });

    /* allocation */
    const locked = S.years[y] === 'CLOSED';
    const aId = B.id,
      AB = B,
      as = bs;
    const aAmt = S.aAmt ?? as.set,
      used = as.res + as.con,
      aDiff = aAmt - as.set,
      aAfter = as.av + aDiff;
    const aErr = locked
      ? y + ' is CLOSED. Amounts can no longer change.'
      : aDiff && aAfter < 0
        ? isPool(B)
          ? 'The new amount is below what was already split or transferred out'
          : 'The new amount is below what is already reserved and consumed'
        : '';
    const saveAlloc = () =>
      act('set_budget_amount', { p_budget: aId, p_year: y, p_amount: aAmt, p_expected: as.set, p_reason: S.aReason || '' }, () =>
        set({ aOpen: false, aAmt: null, aReason: '', toast: AB.name + ' ' + y + ' set to ' + fmt(aAmt) }),
      );

    /* split a pool into budgets */
    const newRow = (b) => ({ name: '', src: '', gl: '', owners: b.owners, amt: 0 });
    const splitScreen = () => {
      const X = S.sp,
        P = byId(X.bid),
        c = splitCheck(X.rows, this.bal(P.id, X.y).av, (n) => nameUsed(n, P.co));
      const sx = (o) => set({ sp: { ...X, err: '', ...o } }),
        row = (i, o) => sx({ rows: X.rows.map((r, k) => (k === i ? { ...r, ...o } : r)) }),
        shut = S.years[X.y] !== 'OPEN' ? X.y + ' is ' + S.years[X.y] + ', so this pool can no longer be split' : '';
      return {
        name: P.name,
        co: P.co,
        y: String(X.y),
        av: fmt(this.bal(P.id, X.y).av),
        srcs: SRC,
        rows: X.rows.map((r, i) => ({
          name: r.name,
          setName: (e) => row(i, { name: e.target.value }),
          src: r.src,
          setSrc: (e) => row(i, { src: e.target.value, gl: '' }),
          gl: r.gl,
          setGl: (e) => row(i, { gl: e.target.value }),
          gls: GL.filter((g) => g.co === P.co && g.src === r.src).map((g) => ({ c: g.key, label: g.code + ' ' + g.name })),
          owners: r.owners.map((o) => ({ ...o, rm: () => row(i, { owners: r.owners.filter((k) => k !== o) }) })),
          choices: Object.keys(DIR).map((t) => ({
            t,
            label: TL[t],
            names: DIR[t].filter((n) => !r.owners.some((o) => o.t === t && o.n === n)),
          })),
          addOwner: (e) => {
            const [t, n] = e.target.value.split('|');
            if (n) row(i, { owners: [...r.owners, { t, n }] });
          },
          amt: inp(r.amt),
          setAmt: (e) => row(i, { amt: num(e.target.value) }),
          err: X.tried ? c.errors[i] : '',
          rm: () => sx({ rows: X.rows.filter((_, k) => k !== i) }),
        })),
        add: () => sx({ rows: [...X.rows, newRow(P)] }),
        total: fmt(c.total),
        left: fmt(c.left),
        leftC: avc(c.left),
        note: X.note,
        setNote: (e) => sx({ note: e.target.value }),
        err: shut || (c.left < 0 ? 'The pool does not have enough available' : X.err),
        off: S.busy || !!shut || c.left < 0 || !X.rows.length,
        cancel: () => go('detail', { bid: P.id, y: X.y, sp: null }),
        send: () => {
          if (!c.ok) return sx({ tried: true, err: 'Fix the budgets marked above' });
          act(
            'split_pool',
            {
              p_budget: P.id,
              p_year: X.y,
              p_lines: X.rows.map(({ name, gl, owners, amt }) => ({ name, gl, owners, amt })),
              p_note: X.note,
            },
            ({ id, budgets, total }) =>
              go('detail', {
                bid: P.id,
                y: X.y,
                tab: 'splits',
                sp: null,
                toast: id + ': ' + budgets.length + (budgets.length === 1 ? ' budget' : ' budgets') + ' created, ' + fmt(total) + ' THB',
              }),
            // Keep what was typed since the click.
            (r) => (s) => ({ sp: s.sp && { ...s.sp, err: r.message } }),
          );
        },
      };
    };

    /* transfer */
    const T =
      S.tf ||
      (p.prefill === 'yes'
        ? { y: 2027, from: 'bgt_2tr9e5cd', to: 'bgt_m0a7x4jp', amt: 50000, reason: 'Covers tr_26_0144' }
        : { y: 2026, from: '', to: '', amt: 0, reason: '' });
    const tCo = T.to ? coOf(T.to) : T.from ? coOf(T.from) : T.co || CA;
    const st = (o) => set({ tf: { ...T, ...o } });
    const ty = Number(T.y),
      fb = T.from && this.bal(T.from, ty),
      tb = T.to && this.bal(T.to, ty);
    const tErr =
      S.years[ty] !== 'OPEN'
        ? ty + ' is not OPEN, so transfers are blocked'
        : T.from && T.from === T.to
          ? 'Source and target must be different'
          : fb && T.amt > fb.av
            ? 'The source does not have enough available'
            : '';
    const tShow = S.transfers;

    /* approval drawer */
    const oid = S.openId ?? p.open ?? '',
      cur = scr === 'approval' && reqs.find((r) => r.o.id === oid && r.type !== 'project');
    const atype = S.atype || '';
    let dr = { show: false, lines: [] };
    if (cur) {
      const o = cur.o,
        L = (k, v, w, c) => ({ k, v, w: w || 400, c: c || '#15222D' });
      const close = { openId: '', note: '', dErr: '' },
        note = S.note || '';
      // The drawer closes when the request is decided or no longer waits, so then the reason goes outside it.
      const refusedIn = (r) => {
        const snap = r.snapshot,
          waits = !snap || [...snap.resv, ...snap.transfers].some((x) => x.id === o.id && x.st === 'PENDING_APPROVAL');
        return waits ? { dErr: r.message } : { ...close, toast: r.message };
      };
      const decide = (fn, args, what, toast) =>
        act(fn, { ...args, p_note: note }, () => set({ ...close, done: [{ id: o.id, what, note }, ...S.done], toast }), refusedIn);
      const yOpen = S.years[o.y] === 'OPEN',
        yInfo = o.y + ' is ' + S.years[o.y] + ', so this can no longer be approved. You can still reject it.';
      const base = { show: true, by: o.by + ' · ' + o.at, note, setNote: ev('note'), err: S.dErr || '', close: () => set(close) };
      const need = (fn) => () => (note.trim() ? fn() : set({ dErr: 'Enter a reason before rejecting' }));
      if (cur.type === 'over') {
        const s = this.bal(o.b, o.y),
          after = s.av - o.over;
        dr = {
          ...base,
          kind: 'Over budget',
          cls: 'amber',
          title: byId(o.b).name,
          sub: coOf(o.b) + ' · ' + o.y,
          ref: docOf(o) + ' (' + o.id + ')',
          memo: o.note || '',
          lines: [
            L('Amount ± transfers', fmt(s.al)),
            L('Available now', fmt(s.av), 400, avc(s.av)),
            L('Requested', fmt(o.amt)),
            ...(o.act ? [L('Used by invoices', fmt(o.act))] : []),
            L('Already held', fmt(o.held)),
            L('Awaiting approval', fmt(o.over), 600),
            L('Available after approval', fmt(after), 600, avc(after)),
          ],
          info: !yOpen
            ? yInfo
            : after >= 0
              ? 'There is now enough budget to approve this without overspending'
              : o.wait
                ? 'Transfer requested. Waiting for it to be submitted and approved.'
                : '',
          cta: after >= 0 ? 'Approve ' + fmt(o.over) : 'Approve ' + fmt(-after) + ' over budget',
          off: !yOpen,
          ok: () =>
            decide(
              'approve_over_budget',
              { p_reservation: o.id, p_expected: o.over, p_expected_amount: o.amt },
              'Approved ' + fmt(o.over) + ' over-budget request',
              o.id + ' approved, ' + fmt(o.held + o.over) + ' held',
            ),
          canAsk: yOpen && after < 0 && !o.wait,
          ask: () =>
            act(
              'request_transfer_for',
              { p_reservation: o.id },
              () => set({ ...close, toast: 'Accounting was asked to transfer into ' + nm(o.b) }),
              errIn('dErr'),
            ),
          rejectCta: 'Reject and release the ' + fmt(o.held) + ' held',
          no: need(() =>
            decide('reject_over_budget', { p_reservation: o.id }, 'Rejected ' + fmt(o.over) + ' over-budget request', o.id + ' rejected'),
          ),
        };
      } else {
        const f = this.bal(o.from, o.y),
          t = this.bal(o.to, o.y),
          short = f.av < o.amt;
        dr = {
          ...base,
          kind: 'Transfer',
          cls: 'blue',
          project: projectOf(o),
          title: 'Transfer ' + fmt(o.amt) + ' THB',
          sub: o.id + ' · ' + coOf(o.from) + ' · ' + o.y,
          ref: o.reason,
          lines: [
            L(nm(o.from) + ' now', fmt(f.av)),
            L(nm(o.from) + ' after approval', fmt(f.av - o.amt) + ' (' + fmt(-o.amt) + ')', 600, DOWN),
            L(nm(o.to) + ' now', fmt(t.av), 400, avc(t.av)),
            L(nm(o.to) + ' after approval', fmt(t.av + o.amt) + ' (' + signed(o.amt) + ')', 600, UP),
          ],
          info: !yOpen ? yInfo : short ? 'The source no longer has enough available, so this cannot be approved' : '',
          cta: 'Approve transfer',
          off: short || !yOpen,
          canAsk: false,
          rejectCta: 'Reject',
          ok: () => decide('approve_transfer', { p_transfer: o.id }, 'Approved transfer of ' + fmt(o.amt), o.id + ' approved'),
          no: need(() => decide('reject_transfer', { p_transfer: o.id }, 'Rejected transfer of ' + fmt(o.amt), o.id + ' rejected')),
        };
      }
    }

    /* fiscal */
    const outs = (yy) => S.resv.filter((r) => r.y === yy && (r.st === 'HELD' || r.st === 'PENDING_APPROVAL')),
      out = outs(y),
      ys = S.years[y];
    const setYear = (v) =>
      act('set_year_status', { p_year: y, p_status: v, p_ack: !!S.ack }, () => set({ ack: false, toast: y + ' is now ' + v }));
    const release = (r, provider) =>
      act('release_reservation', { p_reservation: r.id, p_provider: provider }, ({ released, status }) =>
        set({ eId: '', toast: r.id + (status === 'SETTLED' ? ' closed, ' : ' released, ') + fmt(released) + ' returned to ' + nm(r.b) }),
      );
    const heldSum = fmt(out.reduce((a, r) => a + r.held, 0));
    const loose = S.budgets.filter((b) => isPool(b) && this.bal(b.id, y).av > 0).map((b) => ({ b, av: this.bal(b.id, y).av }));
    const waiting = S.invs.filter((x) => !x.m && x.on <= y + '-12-31');
    const fx = {
      invs:
        ys !== 'CLOSED' && waiting.length
          ? {
              text:
                (waiting.length === 1 ? '1 invoice is' : waiting.length + ' invoices are') +
                ' not matched yet, dated in ' +
                y +
                ' or before. After CLOSED they cannot use a reservation of this year.',
              open: () => go('settle', { stTab: 'waiting' }),
            }
          : null,
      pools: ys === 'OPEN' &&
        loose.length > 0 && {
          text:
            loose.length +
            (loose.length === 1 ? ' pool still has ' : ' pools still have ') +
            fmt(loose.reduce((a, r) => a + r.av, 0)) +
            ' THB that is not split. It cannot be split after this change and does not carry over.',
          list: loose.map((r) => ({ name: r.b.name, co: r.b.co, left: fmt(r.av) })),
        },
      title: ys === 'CLOSED' ? y + ' is CLOSED' : y + ': ' + ys + ' → ' + (ys === 'OPEN' ? 'CLOSING' : 'CLOSED'),
      desc:
        ys === 'OPEN'
          ? 'New reserves in this year will be blocked. Existing reservations can still receive actuals. ' +
            out.length +
            ' open, ' +
            heldSum +
            ' THB held.'
          : ys === 'CLOSING'
            ? out.length
              ? out.length + ' reservations still open, ' + heldSum + ' THB held. Release them, or confirm manual handling, before closing.'
              : 'No open reservations. Close the posting period in each G/L account source at the same time.'
            : 'New reserves and actuals are both blocked.',
      ack: ys === 'CLOSING' && out.length > 0,
      acked: !!S.ack,
      setAck: (e) => set({ ack: e.target.checked }),
      next: ys !== 'CLOSED',
      off: ys === 'CLOSING' && out.length > 0 && !S.ack,
      confirm: !!S.confirm,
      cancel: () => set({ confirm: false }),
      cta: (S.confirm ? 'Confirm: change ' + y + ' to ' : 'Change to ') + (ys === 'OPEN' ? 'CLOSING' : 'CLOSED'),
      go: () => (S.confirm ? setYear(ys === 'OPEN' ? 'CLOSING' : 'CLOSED') : set({ confirm: true })),
      has: out.length > 0,
      list: out.map((r) => ({
        id: r.id,
        co: coOf(r.b),
        bn: nm(r.b),
        sys: r.sys,
        ref: r.ref,
        held: fmt(r.held),
        st: r.st,
        cls: STC[r.st],
        end: r.act != null ? 'Close' : 'Release',
        rel: r.mgd ? null : () => release(r),
      })),
    };

    /* try a budget */
    const uWho = role === 'owner' ? me : S.uWho || PEOPLE[0],
      uDemo = p.prefill === 'use';
    const uList = S.budgets.filter((b) => live(b, y) && !isPool(b) && canUse(uWho, b)).map((b) => ({ b, s: this.bal(b.id, y) }));
    const uPick = uList.find((x) => x.b.id === (S.uB ?? (uDemo ? 'bgt_m0a7x4jp' : ''))) || uList[0];
    const uAmt = S.uAmt ?? (uDemo ? 200000 : 0),
      uSys = S.uSys || REQUESTERS[0],
      uType = S.uType || TYPES[0];
    const tests = S.resv.filter((r) => /^TEST-\d+$/.test(r.ref)).map((r) => +r.ref.slice(5)),
      uRef = S.uRef ?? 'TEST-' + String(Math.max(0, ...tests) + 1).padStart(3, '0');
    const yst = S.years[y],
      uAv = uPick ? uPick.s.av : 0,
      uHold = Math.min(uAmt, Math.max(0, uAv)),
      uOver = uAmt - uHold;
    const uBlock = !uPick
      ? 'This person cannot use any budget in ' + y
      : yst !== 'OPEN'
        ? y + ' is ' + yst + ', so new reservations are blocked'
        : !uPick.s.al
          ? 'No amount is set for this budget in ' + y
          : '';
    const uMsg =
      uBlock ||
      (!uAmt
        ? 'Enter an amount to check it against the budget.'
        : uOver
          ? fmt(uHold) + ' will be held now. The remaining ' + fmt(uOver) + ' goes to the approver.'
          : 'Fits the budget. The full amount will be held.');
    /* change the amount of a reservation: the new total, as a provider would send it */
    const open = (r) => r.st === 'HELD' || r.st === 'PENDING_APPROVAL',
      eR = S.resv.find((r) => r.id === S.eId && open(r) && !r.mgd),
      eAmt = S.eAmt ?? (eR ? eR.amt : 0),
      eNote = (S.eNote || '').trim(),
      eDiff = eR ? eAmt - eR.amt : 0,
      eHold = eR ? Math.min(Math.max(eDiff, 0), Math.max(0, this.bal(eR.b, eR.y).av)) : 0,
      eCut = eR ? Math.min(Math.max(-eDiff, 0), eR.over) : 0,
      eUsed = eR?.act || 0,
      eLow = !!eAmt && eAmt < eUsed,
      eShut = !!eR && eDiff > 0 && S.years[eR.y] !== 'OPEN';
    const eMsg = !eR
      ? ''
      : !eAmt
        ? 'Enter the new total. To cancel the request, release it.'
        : eLow
          ? 'Invoices already used ' + fmt(eUsed) + ', so the total cannot be lower'
          : eShut
            ? eR.y + ' is ' + S.years[eR.y] + ', so the amount can only go down'
            : !eDiff
              ? 'The amount stays the same'
              : eDiff > 0
                ? [eHold && fmt(eHold) + ' more will be held', eDiff > eHold && fmt(eDiff - eHold) + ' goes to the approver']
                    .filter(Boolean)
                    .join(', ')
                : [eCut && fmt(eCut) + ' less waits for approval', -eDiff > eCut && fmt(-eDiff - eCut) + ' will be returned']
                    .filter(Boolean)
                    .join(', ');
    /* an invoice as the ERP would send it */
    const ivNos = S.invs.map((x) => /^INV-TEST-(\d+)$/.exec(x.no)).filter(Boolean),
      iv = {
        src: ERPS[0],
        co: COS[0],
        no: 'INV-TEST-' + String(Math.max(0, ...ivNos.map((m) => +m[1])) + 1).padStart(3, '0'),
        vendor: 'Vendor X',
        on: today(),
        amt: 0,
        ref: '',
        ...S.iv,
      },
      ivSet = (k) => (e) => set({ iv: { ...S.iv, [k]: e.target.value } });
    const us = {
      who: uWho,
      pickWho: role === 'accounting',
      setWho: (e) => set({ uWho: e.target.value, uB: '', eId: '', toast: '' }),
      people: PEOPLE.map((n) => ({ n })),
      dept: PD[uWho],
      setY: (e) => set({ y: e.target.value, eId: '', toast: '' }),
      empty: !uList.length,
      has: !!uPick,
      list: uList.map(({ b, s }) => {
        const on = uPick.b.id === b.id;
        return {
          name: b.name,
          co: b.co,
          av: s.al ? fmt(s.av) : 'Not set',
          avc: avc(s.av),
          wc: s.wc,
          wr: s.wr,
          on,
          bd: on ? '#1E4B7A' : '#D5DCE0',
          bg: on ? '#E2ECF6' : '#FFFFFF',
          pick: () => set({ uB: b.id, toast: '' }),
        };
      }),
      name: uPick ? uPick.b.name : '',
      co: uPick ? uPick.b.co : '',
      sys: uSys,
      setSys: ev('uSys'),
      syss: REQUESTERS,
      type: uType,
      setType: ev('uType'),
      types: TYPES,
      memo: S.uNote || '',
      setMemo: ev('uNote'),
      ref: uRef,
      setRef: ev('uRef'),
      amt: inp(uAmt),
      setAmt: (e) => set({ uAmt: num(e.target.value), toast: '' }),
      now: fmt(uAv),
      hold: fmt(uBlock ? 0 : -uHold),
      hc: !uBlock && uHold ? DOWN : '#15222D',
      over: fmt(uBlock ? 0 : uOver),
      left: fmt(uBlock ? uAv : uAv - uHold),
      msg: uMsg,
      mbg: uBlock ? '#FADFDC' : uOver ? '#FCEACB' : uAmt ? '#DDEFE7' : '#ECF0F2',
      mfg: uBlock ? '#8E1C15' : uOver ? '#5E3600' : uAmt ? '#17563F' : '#15222D',
      off: !!uBlock || !uAmt || !uRef.trim(),
      cta: uOver && !uBlock ? 'Reserve and request approval' : 'Reserve',
      go: () => {
        const ref = uRef.trim(),
          b = uPick.b.id;
        act(
          'reserve_budget',
          {
            p_requester: uWho,
            p_budget: b,
            p_year: y,
            p_amount: uAmt,
            p_source_system: uSys,
            p_source_ref: ref,
            p_type: uType,
            p_note: (S.uNote || '').trim(),
          },
          ({ id, held, over, status, duplicate }) =>
            duplicate
              ? set({ toast: ref + ' was already sent as ' + id + ' (' + status + '). Nothing was reserved twice.' })
              : set({
                  uB: b,
                  uAmt: 0,
                  uRef: undefined,
                  uNote: '',
                  toast: over
                    ? id + ' created: ' + fmt(held) + ' held, ' + fmt(over) + ' waiting for approval. View as Approver to decide it.'
                    : id + ' created: ' + fmt(held) + ' held',
                }),
        );
      },
      rows: S.resv
        .filter((r) => r.by === uWho && r.y === y)
        .slice()
        .reverse()
        .map((r) => ({
          id: r.id,
          name: nm(r.b),
          ref: docOf(r),
          amt: fmt(r.amt),
          held: r.st === 'SETTLED' || r.st === 'RELEASED' ? '–' : fmt(r.held),
          act: r.act != null ? fmt(r.act) : '–',
          st: r.st,
          cls: STC[r.st],
          canR: open(r) && !r.mgd,
          end: r.act != null ? 'Close' : 'Release',
          bg: eR?.id === r.id ? '#E2ECF6' : '#FFFFFF',
          canE: open(r) && !r.mgd && yst !== 'CLOSED',
          mgd: open(r) && !!r.mgd,
          edit: () => set({ eId: r.id, eAmt: undefined, eNote: '', toast: '' }),
          rel: () => release(r, sender(r)),
        })),
      eOn: !!eR,
      eId: eR ? eR.id : '',
      eNow: eR ? fmt(eR.amt) : '',
      eAmt: inp(eAmt),
      setE: (e) => set({ eAmt: num(e.target.value) }),
      eNote: S.eNote || '',
      setENote: ev('eNote'),
      eOff: !eAmt || eLow || eShut || (!eDiff && !eNote),
      eClose: () => set({ eId: '' }),
      eMsg,
      ec: eShut || eLow ? '#A3231B' : '#44515B',
      eGo: () =>
        act(
          'update_reservation',
          { p_reservation: eR.id, p_amount: eAmt, p_provider: sender(eR) || REQUESTERS[0], p_note: eNote },
          ({ id, held, over }) =>
            set({ eId: '', toast: id + ' updated: ' + fmt(held) + ' held' + (over ? ', ' + fmt(over) + ' waiting for approval' : '') }),
        ),
      inv: role === 'accounting' && {
        srcs: ERPS,
        src: iv.src,
        setSrc: ivSet('src'),
        cos: COS,
        co: iv.co,
        setCo: ivSet('co'),
        no: iv.no,
        setNo: ivSet('no'),
        vendor: iv.vendor,
        setVendor: ivSet('vendor'),
        on: iv.on,
        setOn: ivSet('on'),
        amt: inp(iv.amt),
        setAmt: (e) => set({ iv: { ...S.iv, amt: num(e.target.value) } }),
        ref: iv.ref,
        setRef: ivSet('ref'),
        off: !iv.amt || !iv.no.trim() || !iv.vendor.trim() || !iv.on,
        go: () =>
          act(
            'receive_invoice',
            {
              p_provider: iv.src,
              p_company: iv.co,
              p_external_id: 'test_' + iv.no.trim().toLowerCase(),
              p_number: iv.no.trim(),
              p_vendor: iv.vendor.trim(),
              p_date: iv.on,
              p_amount: iv.amt,
              p_reference: iv.ref.trim(),
            },
            ({ duplicate }) =>
              set({
                iv: undefined,
                toast: iv.no.trim() + (duplicate ? ' was already sent. Nothing was added.' : ' arrived. Match it in Settle.'),
              }),
          ),
      },
    };
    us.noRows = !us.rows.length;

    /* settle: match the invoices of the ERP */
    const stM = S.stTab === 'matched',
      stI = role === 'accounting' && S.invs.find((x) => x.id === S.stId && !!x.m === stM),
      stQ = (S.stQ || '').trim().toLowerCase(),
      stFits =
        stI && !stM
          ? S.resv
              .filter((r) => r.st === 'HELD' && S.years[r.y] !== 'CLOSED' && coOf(r.b) === stI.co && gla(byId(r.b).gl).src === stI.sys)
              .sort((a, b) => sameRef(stI, b) - sameRef(stI, a) || a.at.localeCompare(b.at))
          : [],
      // It names a request of another company or G/L source, so that one is not in the list.
      stOther =
        stI && !stM && !stFits.some((r) => sameRef(stI, r)) && S.resv.find((r) => r.st === 'HELD' && byId(r.b).gl && sameRef(stI, r)),
      stFrom = stOther && coOf(stOther.b) + ', ' + gla(byId(stOther.b).gl).src,
      stPicked = S.stP || (stI ? suggestParts(stI, stFits) : {}),
      // Someone else can close a reservation while it is selected here.
      stParts = Object.fromEntries(Object.entries(stPicked).filter(([id]) => stFits.some((r) => r.id === id))),
      stIds = Object.keys(stParts),
      stLeft = stI ? Math.max(cents(stI.amt - stIds.reduce((a, id) => a + stParts[id], 0)), 0) : 0;
    const stList = stFits.filter(
      (r) =>
        r.id in stParts ||
        !stQ ||
        [r.id, docOf(r), r.by, nm(r.b), r.note, ...(r.refs || []).map((x) => x.ref)].join(' ').toLowerCase().includes(stQ),
    );
    const stR = stIds.length === 1 && stFits.find((r) => r.id === stIds[0]),
      stErr = stI && !stM ? partsError(stI, stParts, stFits) : '',
      stOf = stI && stM ? stI.m.map((m) => S.resv.find((r) => r.id === m.r)) : [],
      stShut = stOf.filter((r) => r.st === 'SETTLED');
    const settleView = {
      matched: stM,
      canAct: role === 'accounting',
      tabs: [
        ['waiting', 'Waiting (' + S.invs.filter((x) => !x.m).length + ')'],
        ['matched', 'Matched'],
      ].map(([k, label]) => ({ label, on: stM === (k === 'matched'), go: () => set({ stTab: k, stId: '', toast: '' }) })),
      rows: S.invs
        .filter((x) => !!x.m === stM)
        .sort((a, b) => (stM ? b.at.localeCompare(a.at) : a.on.localeCompare(b.on)))
        .map((x) => {
          const of = stM ? x.m.map((m) => ({ m, r: S.resv.find((k) => k.id === m.r) })) : [];
          return {
            id: x.id,
            no: x.no,
            vendor: x.vendor,
            sys: x.sys,
            co: x.co,
            on: x.on,
            ref: x.ref || '–',
            amt: fmt(x.amt),
            sel: x.id === stI?.id,
            act: of.some(({ r }) => S.years[r.y] === 'CLOSED') ? null : () => set({ stId: x.id, stQ: '', stP: null, stWhy: '', toast: '' }),
            by: x.by,
            at: x.at,
            parts: of.map(({ m, r }) => ({
              id: r.id,
              st: r.st,
              cls: STC[r.st],
              amt: of.length > 1 ? fmt(m.amt) : '',
              budget: nm(r.b) + ', ' + r.y,
              open: () => go('detail', { bid: r.b, y: r.y, tab: 'reservations' }),
            })),
          };
        }),
      pick: stI &&
        !stM && {
          no: stI.no,
          amt: fmt(stI.amt),
          co: stI.co,
          sys: stI.sys,
          q: S.stQ || '',
          setQ: ev('stQ'),
          warn:
            stFrom && stFrom !== stI.co + ', ' + stI.sys
              ? stI.ref + ' is ' + stFrom + ', but this invoice is ' + stI.co + ', ' + stI.sys + '. It cannot be matched to it.'
              : '',
          list: stList.map((r) => ({
            id: r.id,
            doc: r.sys + ' · ' + r.ref,
            who: [r.type, r.by].filter(Boolean).join(' · '),
            budget: nm(r.b),
            y: String(r.y),
            used: fmt(r.act || 0),
            held: fmt(r.held),
            refs: (r.refs || []).map((x) => x.ref).join(', '),
            hint: sameRef(stI, r),
            on: r.id in stParts,
            pick: () => {
              const { [r.id]: was, ...rest } = stParts;
              set({ stP: was === undefined ? { ...stParts, [r.id]: Math.min(stLeft, r.held) } : rest, toast: '' });
            },
            amt: inp(stParts[r.id]),
            setAmt: (e) => set({ stP: { ...stParts, [r.id]: num(e.target.value) } }),
          })),
          bad: stIds.length > 0 && !!stErr,
          msg:
            stErr ||
            (stR
              ? fmt(stI.amt) +
                ' will be used. ' +
                fmt(cents(stR.held - stI.amt)) +
                ' stays reserved until ' +
                stR.sys +
                ' closes the request.'
              : fmt(stI.amt) +
                ' will be used on ' +
                stIds.length +
                ' reservations. The rest of each stays reserved until its request is closed.'),
          off: !!stErr,
          go: () =>
            act(
              'match_invoice',
              {
                p_invoice: stI.id,
                p_parts: stIds.map((id) => ({ r: id, amt: stParts[id], held: stFits.find((r) => r.id === id).held })),
              },
              ({ parts }) =>
                set({
                  stId: '',
                  toast:
                    stI.no +
                    ' matched to ' +
                    parts.map((k) => k.r + ': ' + fmt(k.used) + ' used, ' + fmt(k.held) + ' still reserved').join('. '),
                }),
            ),
          cancel: () => set({ stId: '' }),
        },
      undo: stOf.length > 0 && {
        no: stI.no,
        msg:
          fmt(stI.amt) +
          ' goes back to reserved on ' +
          stOf.map((r) => r.id).join(' and ') +
          '.' +
          stShut
            .map((r) => {
              const back = cents(r.amt - r.act);
              return ' ' + r.id + ' opens again' + (back ? ' and reserves the ' + fmt(back) + ' it returned.' : '.');
            })
            .join(''),
        why: S.stWhy || '',
        setWhy: ev('stWhy'),
        off: !(S.stWhy || '').trim(),
        go: () =>
          act('unmatch_invoice', { p_invoice: stI.id, p_reason: S.stWhy.trim() }, ({ reservations }) =>
            set({ stId: '', toast: stI.no + ' waits again. Open: ' + reservations.join(', ') }),
          ),
        cancel: () => set({ stId: '' }),
      },
    };

    /* history */
    const hT = S.hTab || 'use',
      hq = (S.hq || '').trim().toLowerCase(),
      hy = S.hy || '',
      he = S.he || '',
      hco = S.hco || '',
      hf = S.hf || '',
      hto = S.hto || '',
      isTr = hT === 'transfer',
      hp = isTr ? '' : S.hp || '',
      hty = isTr ? '' : S.hty || '',
      hn = S.hn || 15;
    const seen = (id) => !scoped || owns(byId(id)),
      inDates = (d) => (!hf || d.slice(0, 10) >= hf) && (!hto || d.slice(0, 10) <= hto),
      hit = (...a) => !hq || a.join(' ').toLowerCase().includes(hq);
    const EV = { RESERVE: 'Reserved', CONSUME: 'Used', RELEASE: 'Released' };
    // Who asked for how much, as it is now: one row for each request.
    const ofSource = (r) =>
      seen(r.b) && (!hco || coOf(r.b) === hco) && (!hy || String(r.y) === hy) && (!hp || r.sys === hp) && (!hty || r.type === hty);
    const texts = (r) => [r.id, r.sys, r.ref, r.type, r.by, nm(r.b), coOf(r.b), glName(byId(r.b).gl)];
    const hUse = S.resv
      .map((r, i) => ({ r, i }))
      .filter(({ r }) => ofSource(r) && (!he || r.st === he) && inDates(r.at) && hit(...texts(r), r.note))
      .sort((a, b) => b.r.at.localeCompare(a.r.at) || b.i - a.i)
      .map((x) => x.r);
    // Everything that was done to them: one row for each ledger entry.
    const hLog = S.ledger
      .map((e, i) => ({ e, i, r: S.resv.find((x) => x.id === e.ref) }))
      .filter(({ e, r }) => r && EV[e.t] && ofSource(r) && (!he || e.t === he) && inDates(e.at) && hit(...texts(r), e.by, e.note))
      .sort((a, b) => (a.e.at === b.e.at ? b.i - a.i : a.e.at < b.e.at ? 1 : -1));
    const hTr = [
      ...S.transfers,
      ...S.splits.flatMap((x) =>
        x.lines.map((l) => ({ id: x.id, from: x.b, to: l.b, y: x.y, amt: l.amt, reason: x.note || '', st: 'SPLIT', by: x.by, at: x.at })),
      ),
    ]
      .filter(
        (t) =>
          (seen(t.from) || seen(t.to)) &&
          (!hco || coOf(t.from) === hco) &&
          (!hy || String(t.y) === hy) &&
          (!he || t.st === he) &&
          inDates(t.at) &&
          hit(t.id, nm(t.from), coOf(t.from), nm(t.to), coOf(t.to), t.reason, t.by, t.dBy),
      )
      .sort((a, b) => b.at.slice(0, 10).localeCompare(a.at.slice(0, 10)) || b.id.localeCompare(a.id));
    const hSum = (t) => fmt(hLog.reduce((a, x) => a + (x.e.t === t ? x.e.amt : 0), 0)),
      uSum = (f) => fmt(hUse.reduce((a, r) => a + f(r), 0)),
      hLen = (isTr ? hTr : hT === 'log' ? hLog : hUse).length;
    const evh = (k) => (e) => set({ [k]: e.target.value, hn: 15 });
    const hi = {
      isUse: hT === 'use',
      isLog: hT === 'log',
      isTr,
      tabs: [
        ['use', 'Use'],
        ['log', 'Log'],
        ['transfer', 'Transfer'],
      ].map(([k, label]) => ({
        label,
        on: hT === k,
        w: hT === k ? 600 : 400,
        sh: hT === k ? 'inset 0 -3px 0 #1E4B7A' : 'none',
        go: () => set({ hTab: k, he: '', hn: 15 }),
      })),
      q: S.hq || '',
      setQ: evh('hq'),
      y: hy,
      setY: evh('hy'),
      e: he,
      setE: evh('he'),
      from: hf,
      setFrom: evh('hf'),
      to: hto,
      setTo: evh('hto'),
      co: hco,
      setCo: evh('hco'),
      p: hp,
      setP: evh('hp'),
      ps: [...new Set(S.resv.map((r) => r.sys))].sort(),
      ty: hty,
      setTy: evh('hty'),
      tys: [...new Set(S.resv.map((r) => r.type).filter(Boolean))].sort(),
      filtered: !!(hq || hp || hty || hco || hy || he || hf || hto),
      clear: () => set({ hq: '', hco: '', hy: '', he: '', hf: '', hto: '', hp: '', hty: '', hn: 15 }),
      evs: (hT === 'log'
        ? Object.keys(EV).map((k) => [k, EV[k]])
        : hT === 'use'
          ? ['HELD', 'PENDING_APPROVAL', 'SETTLED', 'RELEASED'].map((k) => [k, k])
          : [
              ['PENDING_APPROVAL', 'Pending approval'],
              ['APPROVED', 'Approved'],
              ['REJECTED', 'Rejected'],
              ['SPLIT', 'Split'],
            ]
      ).map(([v, t]) => ({ v, t })),
      evLabel: hT === 'log' ? 'Event' : 'Status',
      sums:
        hT === 'use'
          ? [
              ['Held now', uSum((r) => (open(r) ? r.held : 0))],
              ['Pending approval', uSum((r) => r.over)],
              ['Used', uSum((r) => r.act || 0)],
            ].map(([k, v]) => ({ k, v }))
          : hT === 'log'
            ? [
                ['Reserved', hSum('RESERVE')],
                ['Used', hSum('CONSUME')],
                ['Released', hSum('RELEASE')],
              ].map(([k, v]) => ({ k, v }))
            : [
                ['Approved', 'APPROVED'],
                ['Pending approval', 'PENDING_APPROVAL'],
                ['Rejected', 'REJECTED'],
                ['Split', 'SPLIT'],
              ].map(([k, st]) => ({ k, v: fmt(hTr.filter((t) => t.st === st).reduce((a, t) => a + t.amt, 0)) })),
      use:
        hT !== 'use'
          ? []
          : hUse.slice(0, hn).map((r) => ({
              at: r.at,
              id: r.id,
              doc: docOf(r),
              note: r.note || '',
              name: nm(r.b),
              co: coOf(r.b),
              y: String(r.y),
              who: r.by,
              amt: fmt(r.amt),
              held: open(r) ? fmt(r.held) : '–',
              over: r.over ? fmt(r.over) + ' pending' : '',
              act: r.act != null ? fmt(r.act) : '–',
              st: r.st,
              cls: STC[r.st],
              open: () => go('detail', { bid: r.b, y: r.y, tab: 'reservations' }),
              pick: () => set({ hTab: 'log', hq: r.id, he: '', hf: '', hto: '', hn: 15 }),
            })),
      log:
        hT !== 'log'
          ? []
          : hLog.slice(0, hn).map(({ e, r }) => ({
              at: e.at,
              ev: EV[e.t],
              cls: LTC[e.t],
              name: nm(e.b),
              co: coOf(e.b),
              y: String(e.y),
              id: e.ref,
              doc: docOf(r),
              note: e.note || '',
              who: r.by,
              by: e.by,
              amt: EFF[e.t] ? signed(EFF[e.t] * e.amt) : fmt(e.amt),
              ac: EFF[e.t] ? chg(EFF[e.t]) : '#15222D',
              open: () => go('detail', { bid: e.b, y: e.y, tab: 'reservations' }),
              pick: () => set({ hq: e.ref, he: '', hn: 15 }),
            })),
      tr:
        hT !== 'transfer'
          ? []
          : hTr.slice(0, hn).map((t) => ({
              id: t.id,
              at: t.at,
              outA: fmt(-t.amt),
              inA: signed(t.amt),
              outC: DOWN,
              inC: UP,
              moved: t.st === 'APPROVED' || t.st === 'SPLIT',
              byL: (t.st === 'SPLIT' ? 'Split by ' : 'Requested by ') + t.by,
              fromN: nm(t.from),
              fromC: coOf(t.from),
              toN: nm(t.to),
              toC: coOf(t.to),
              y: String(t.y),
              amt: fmt(t.amt),
              reason: t.reason,
              project: projectOf(t),
              st: t.st === 'SPLIT' ? 'Split' : t.st,
              cls: STC[t.st],
              dBy: t.dBy ? 'by ' + t.dBy : '',
              dAt: t.dAt || '',
              dNote: t.dNote || '',
            })),
      empty: !hLen,
      count: 'Showing ' + Math.min(hn, hLen) + ' of ' + hLen,
      more: hLen > hn,
      moreGo: () => set({ hn: hn + 15 }),
    };

    /* prepare next year */
    const unset = (yy) => S.budgets.filter((b) => live(b, yy) && !isSetIn(b, yy));
    const lastY = allY[allY.length - 1],
      future = [...allY.filter((n) => n > 2026 && S.years[n] === 'OPEN'), lastY + 1];
    const T0 = future.find((n) => unset(n).length) || lastY + 1,
      PT = Number(S.prepY ?? T0),
      PV = PT - 1;
    const demo =
      p.prefill === 'prep' && S.prep === undefined
        ? {
            2027: {
              bgt_7k2m9qxa: { amt: 367500 },
              bgt_x81bs4mg: { act: 'end' },
              bgt_h6q3w0vn: { act: 'end' },
              bgt_z8g1k6fy: { amt: 1732500 },
            },
          }
        : {};
    const drafts = S.prep || demo,
      dft = drafts[PT] || {},
      setD = (o) => set({ prepY: PT, prep: { ...drafts, [PT]: { ...dft, ...o } }, confirm: false, toast: '' });
    const pAll = S.budgets
      .filter((b) => live(b, PT))
      .map((b) => {
        const pv = this.bal(b.id, PV),
          cur = this.bal(b.id, PT),
          d = dft[b.id] || {},
          // A pool that is split completely has nothing to continue.
          act = cur.set ? 'set' : d.act || (pv.set && !pv.own ? 'skip' : 'go');
        return { b, pv, cur, act, usedAmt: pv.res + pv.con, amt: act === 'set' ? cur.own : act === 'go' ? (d.amt ?? pv.own) : 0 };
      })
      .sort((a, b) => (a.act === 'set') - (b.act === 'set'));
    const pIs = (a) => pAll.filter((r) => r.act === a),
      pGo = pIs('go'),
      pBad = pGo.filter((r) => !r.amt),
      pEnd = pIs('end'),
      pSkip = pIs('skip');
    const pSum = (f) => pAll.reduce((a, r) => a + f(r), 0),
      pPrev = pSum((r) => r.pv.own),
      pNew = pSum((r) => r.amt),
      pMode = S.pMode || 'same',
      pPct = S.pPct ?? '5',
      pctN = Number(pPct),
      pctBad = pMode === 'pct' && (pPct.trim() === '' || !isFinite(pctN) || pctN < -100);
    const delta = (n, o) =>
      (n - o > 0 ? '+' : '') +
      fmt(n - o) +
      (o ? ' (' + (n - o > 0 ? '+' : n - o < 0 ? '−' : '') + Math.abs(Math.round(((n - o) / o) * 1000) / 10) + '%)' : '');
    const cnt = (n) => n + (n === 1 ? ' budget' : ' budgets');
    const u0 = unset(T0).length,
      l0 = S.budgets.filter((b) => live(b, T0)).length;
    const pr = {
      y: String(scr === 'prep' ? PT : T0),
      prev: String(PV),
      progress: l0 - u0 + ' of ' + cnt(l0) + ' have a ' + T0 + ' amount. IDs, companies and owners carry over.',
      open: () => go('prep', { prepY: T0 }),
      back: () => go('fiscal'),
      years: future.map((n) => ({ y: String(n) })),
      setY: (e) => set({ prepY: Number(e.target.value), confirm: false, toast: '' }),
      mode: pMode,
      setMode: ev('pMode'),
      isPct: pMode === 'pct',
      pct: pPct,
      setPct: ev('pPct'),
      applyOff: pctBad || !pGo.length,
      applyLabel: 'Apply to ' + cnt(pGo.length),
      apply: () =>
        setD(
          Object.fromEntries(
            pGo.map((r) => [
              r.b.id,
              {
                act: 'go',
                amt:
                  pMode === 'same'
                    ? r.pv.own
                    : pMode === 'used'
                      ? r.usedAmt
                      : pMode === 'zero'
                        ? 0
                        : Math.round((r.pv.own * (1 + pctN / 100)) / 100) * 100,
              },
            ]),
          ),
        ),
      rows: pAll.map((r) => ({
        name: r.b.name,
        co: r.b.co,
        prev: r.pv.own ? fmt(r.pv.own) : '–',
        used: r.pv.al ? fmt(r.usedAmt) : '–',
        pct: r.pv.al ? r.pv.pct : '',
        isSet: r.act === 'set',
        isOpen: r.act !== 'set',
        isGo: r.act === 'go',
        notGo: r.act !== 'go',
        act: r.act,
        amt: r.act === 'go' ? inp(r.amt) : '',
        shown: r.act === 'set' ? fmt(r.cur.own) : '–',
        bc: r.act === 'go' && !r.amt ? '#A3231B' : '#A9B4BC',
        diff:
          r.act === 'end'
            ? 'Ends after ' + PV
            : r.act === 'skip'
              ? 'No amount in ' + PT
              : r.amt
                ? delta(r.amt, r.pv.own)
                : 'Enter an amount',
        dc: r.act === 'go' && !r.amt ? DOWN : r.amt ? chg(r.amt - r.pv.own) : FLAT,
        setAct: (e) => setD({ [r.b.id]: { ...(dft[r.b.id] || {}), act: e.target.value } }),
        setAmt: (e) => setD({ [r.b.id]: { act: 'go', amt: num(e.target.value) } }),
      })),
      tPrev: fmt(pPrev),
      tUsed: fmt(pSum((r) => r.usedAmt)),
      tNew: fmt(pNew),
      tDiff: delta(pNew, pPrev),
      tdc: chg(pNew - pPrev),
      summary: [
        [pGo.length, 'will get a ' + PT + ' amount'],
        [pIs('set').length, 'already set'],
        [pSkip.length, 'skipped this year'],
        [pEnd.length, 'will end after ' + PV],
      ]
        .filter((x) => x[0])
        .map((x) => ({ t: cnt(x[0]) + ' ' + x[1] })),
      err: pBad.length ? cnt(pBad.length) + (pBad.length === 1 ? ' has' : ' have') + ' no amount. Enter one, or choose Skip or End.' : '',
      off: pBad.length > 0 || (!pGo.length && !pEnd.length),
      confirm: !!S.confirm,
      cancel: () => set({ confirm: false }),
      cta: S.confirm ? 'Confirm ' + PT + ' budget of ' + fmt(pNew) + ' THB' : 'Review and confirm',
      go: () => {
        if (!S.confirm) return set({ confirm: true });
        act(
          'prepare_year',
          { p_year: PT, p_amounts: Object.fromEntries(pGo.map((r) => [r.b.id, r.amt])), p_end: pEnd.map((r) => r.b.id) },
          ({ set: done, ended }) =>
            go('fiscal', {
              y: PT,
              prep: { ...drafts, [PT]: {} },
              prepY: undefined,
              toast: PT + ' is ready: ' + cnt(done) + ' set' + (ended ? ', ' + ended + ' ending after ' + PV : ''),
            }),
        );
      },
    };

    /* plan budget: manager requests, Accounting approves */
    const plAll = S.plans.filter((x) => (role === 'manager' ? mine(x) : x.st !== 'DRAFT')),
      PL = scr === 'plan' ? plAll.find((x) => x.id === (S.plId ?? p.plan ?? '')) : null;
    const plMode = !PL
      ? 'list'
      : role === 'manager' && (PL.st === 'DRAFT' || PL.st === 'RETURNED')
        ? 'edit'
        : role === 'accounting' && PL.st === 'SUBMITTED'
          ? 'review'
          : 'view';
    const upP = (o) => {
        set({ plans: S.plans.map((x) => (x.id === PL.id ? { ...x, ...o } : x)), plErr: '', confirm: false, toast: '' });
        if (plMode === 'edit') this.touch('plans', PL.id, roleId);
      },
      upL = (lid, o) => upP({ lines: PL.lines.map((l) => (l.id === lid ? { ...l, ...o } : l)) });
    const real = (id) => S.budgets.find((b) => b.id === id),
      openPl = (yy) =>
        S.plans
          .filter((x) => x.y === yy && x.st !== 'APPROVED')
          .flatMap((x) => x.lines.map((l) => l.b))
          .filter(Boolean);
    const plTot = (x, f) => x.lines.reduce((a, l) => a + (f(l) || 0), 0),
      optsOf = (k) => (S.adefs.find((d) => d.k === k) || { opts: [] }).opts,
      typeName = (t) => (t === 'POOL' ? 'Pool' : 'Standard');
    /* starting a plan */
    const nY = Number(S.npY ?? (future.includes(2027) ? 2027 : future[0])),
      nM = S.npM || 'last',
      nA = S.npA || 'same',
      nP = S.npP ?? '5',
      nBad = nM === 'last' && nA === 'pct' && (nP.trim() === '' || !isFinite(Number(nP)) || Number(nP) < -100);
    const mineB = S.budgets.filter((b) => b.co === npCo && inDept(b, MGR.dept) && live(b, nY) && this.bal(b.id, nY - 1).own > 0),
      nCopy = mineB.filter((b) => !isSetIn(b, nY) && !openPl(nY).includes(b.id)),
      nLeft = mineB.length - nCopy.length;
    const start = (b, yy, how) => {
      const v = this.bal(b.id, yy - 1);
      return how === 'used' ? v.res + v.con : how === 'pct' ? Math.round((v.own * (1 + Number(nP) / 100)) / 100) * 100 : v.own;
    };
    const lineOf = (l) => {
      const b = l.b ? real(l.b) : null,
        v = l.b ? this.bal(l.b, PL.y - 1) : null,
        c = l.b ? this.bal(l.b, PL.y) : null;
      return { l, b, prev: v ? v.own : 0, used: v ? v.res + v.con : 0, cur: c ? c.base : 0, curUsed: c ? c.res + c.con - c.tr : 0 };
    };
    const since = (it, find, val, sh) => {
      const vs = (it && it.vers) || [],
        q0 = it && it.st === 'SUBMITTED' ? vs[vs.length - 2] : null;
      if (!q0) return '';
      const o = q0.lines.find(find);
      return !o ? 'Added in v' + vs.length : val(o) !== val(it.lines.find(find)) ? 'v' + q0.n + ' asked for ' + sh(val(o)) : '';
    };
    const LN = PL ? PL.lines.map(lineOf) : [],
      okL = (l) => l.ok !== false,
      apA = (l) => l.appr ?? l.amt,
      lDup = (l) =>
        nameUsed(l.name || '', PL.co) ||
        LN.some((x) => x.l !== l && !x.b && okL(x.l) && (x.l.name || '').trim().toLowerCase() === (l.name || '').trim().toLowerCase());
    const lineErr = ({ l, b, curUsed }) => {
      if (plMode === 'edit')
        return !b && !l.name?.trim()
          ? 'Enter a name'
          : !b && lDup(l)
            ? PL.co + ' already has a budget with this name'
            : !l.amt
              ? 'Enter an amount'
              : !b && !l.reason?.trim()
                ? 'Give a reason for a new budget'
                : '';
      if (!okL(l)) return '';
      if (!apA(l)) return 'Enter an amount';
      if (b) return apA(l) < curUsed ? 'Below what is already used in ' + PL.y : '';
      return lDup(l) ? PL.co + ' already has a budget with this name' : !l.gl && l.type !== 'POOL' ? 'Choose the G/L account' : '';
    };
    const plBad = LN.filter((x) => lineErr(x)).length,
      okN = LN.filter((x) => okL(x.l)),
      rejN = LN.length - okN.length,
      newN = okN.filter((x) => !x.b).length,
      items = (n) => n + (n === 1 ? ' item' : ' items');
    const pPc = S.plPct ?? '5',
      pPcBad = pPc.trim() === '' || !isFinite(Number(pPc)) || Number(pPc) < -100;
    const reqT = PL ? plTot(PL, (l) => l.amt) : 0,
      prevT = LN.reduce((a, x) => a + x.prev, 0),
      apT = PL ? plTot(PL, (l) => (okL(l) ? apA(l) : 0)) : 0;
    const pl = {
      isList: scr === 'plan' && plMode === 'list',
      isEdit: plMode === 'edit',
      isReview: plMode === 'review',
      isView: plMode === 'view',
      isOpen: !!PL,
      isMgr: role === 'manager',
      intro:
        role === 'manager'
          ? 'Request several budgets for ' +
            MGR.dept +
            ' in one plan. ' +
            (MGR.cos.length > 1 ? 'Each plan is for one company. ' : '') +
            'Accounting creates them when the plan is approved.'
          : 'Plans sent by managers. Approving a plan creates its budgets and sets their amounts.',
      ver: vName(PL),
      rows: plAll
        .slice()
        .sort((a, b) => (a.id < b.id ? 1 : -1))
        .map((x) => ({
          id: x.id,
          ver: vName(x),
          project: projectOf(x),
          y: String(x.y),
          dept: dn(x.dept, x.co),
          by: x.by,
          at: x.at || 'Not sent yet',
          n: items(x.lines.length),
          req: fmt(plTot(x, (l) => l.amt)),
          ap: x.st === 'APPROVED' ? fmt(plTot(x, (l) => (l.ok !== false ? (l.appr ?? l.amt) : 0))) : '–',
          st: x.st,
          cls: PST[x.st],
          act:
            role === 'manager' && (x.st === 'DRAFT' || x.st === 'RETURNED')
              ? 'Continue editing'
              : role === 'accounting' && x.st === 'SUBMITTED'
                ? 'Review'
                : 'View',
          open: () => go('plan', { plId: x.id }),
        })),
      empty: !plAll.length,
      nCo: npCo,
      setNCo: ev('npCo'),
      cos: MGR.cos.map((v) => ({ v })),
      manyCo: MGR.cos.length > 1,
      nY: String(nY),
      setNY: ev('npY'),
      years: [...new Set([...allY.filter((n) => S.years[n] === 'OPEN'), lastY + 1])].map((n) => ({ y: String(n) })),
      nPrev: String(nY - 1),
      nM,
      setNM: ev('npM'),
      nLast: nM === 'last',
      nA,
      setNA: ev('npA'),
      nPct: nM === 'last' && nA === 'pct',
      nP,
      setNP: ev('npP'),
      nInfo:
        nM === 'blank'
          ? 'Start with an empty plan and add budgets yourself.'
          : (nCopy.length
              ? 'Copies ' + nCopy.length + (nCopy.length === 1 ? ' budget: ' : ' budgets: ') + nCopy.map((b) => b.name).join(', ') + '.'
              : 'Nothing to copy from ' + (nY - 1) + '.') + (nLeft ? ' Left out: ' + nLeft + ' already set or in another open plan.' : ''),
      nOff: nBad || (nM === 'last' && !nCopy.length),
      create: () => {
        act(
          'create_plan',
          {
            p_company: npCo,
            p_year: nY,
            p_lines:
              nM === 'blank'
                ? [{ id: 1, name: '', cat: '', amt: 0, reason: '' }]
                : nCopy.map((b, i) => ({ id: i + 1, b: b.id, amt: start(b, nY, nA), reason: '' })),
          },
          ({ id }) => go('plan', { plId: id }),
        );
      },
      back: () => go('plan', { plId: '' }),
      id: PL ? PL.id : '',
      project: projectOf(PL),
      y: PL ? String(PL.y) : '',
      prev: PL ? String(PL.y - 1) : '',
      dept: PL ? PL.dept : '',
      co: PL ? PL.co : '',
      by: PL ? PL.by : '',
      st: PL ? PL.st : '',
      cls: PL ? PST[PL.st] : '',
      sent: PL && PL.at ? 'Sent ' + PL.at : 'Not sent yet',
      decided: PL && PL.dBy ? (PL.st === 'RETURNED' ? 'Returned' : 'Approved') + ' by ' + PL.dBy + ', ' + PL.dAt : '',
      noteOut: PL && PL.note ? PL.note : '',
      noteBg: PL && PL.st === 'RETURNED' ? '#FADFDC' : '#ECF0F2',
      lines: LN.map((x) => {
        const { l, b } = x,
          er = lineErr(x),
          src = l.src ?? '',
          res = !PL || PL.st !== 'APPROVED' ? '' : okL(l) ? 'APPROVED' : 'REJECTED';
        return {
          vn: since(
            PL,
            (k) => k.id === l.id,
            (k) => k.amt,
            fmt,
          ),
          isNew: !b,
          isOld: !!b,
          name: b && !l.wasNew ? b.name : l.name || (b ? b.name : ''),
          cat: b ? av(b, 'category') : l.cat,
          cost: l.cost || '',
          cc:
            (b ? [isPool(b) && 'Pool', av(b, 'category'), av(b, 'costType')] : [typeName(l.type), l.cat]).filter(Boolean).join(' · ') ||
            'Not set',
          prev: x.prev ? fmt(x.prev) : '–',
          used: b && x.prev ? fmt(x.used) : '–',
          amt: inp(l.amt),
          amtF: fmt(l.amt),
          reason: l.reason || '',
          err: S.plTry ? er : '',
          bc: S.plTry && er ? '#A3231B' : '#A9B4BC',
          diff: x.prev && l.amt ? delta(l.amt, x.prev) : '',
          dc: chg(l.amt - x.prev),
          cur: x.cur && PL.st !== 'APPROVED' ? 'Already ' + fmt(x.cur) + ' in ' + PL.y + ', will be replaced' : '',
          gl: !b ? '' : b.gl ? 'G/L ' + glName(b.gl) : 'Pool, no G/L account',
          setName: (e) => upL(l.id, { name: e.target.value }),
          setCat: (e) => upL(l.id, { cat: e.target.value }),
          setCost: (e) => upL(l.id, { cost: e.target.value }),
          setAmt: (e) => upL(l.id, { amt: num(e.target.value) }),
          setReason: (e) => upL(l.id, { reason: e.target.value }),
          rm: () => upP({ lines: PL.lines.filter((k) => k.id !== l.id) }),
          ok: okL(l),
          setOk: (e) => upL(l.id, { ok: e.target.checked }),
          offIn: !okL(l),
          op: okL(l) ? 1 : 0.55,
          ap: inp(apA(l)),
          setAp: (e) => upL(l.id, { appr: num(e.target.value) }),
          src,
          type: l.type || 'STANDARD',
          isPool: l.type === 'POOL',
          setType: (e) => upL(l.id, { type: e.target.value }),
          setSrc: (e) => upL(l.id, { src: e.target.value, gl: '' }),
          glv: l.gl || '',
          setGl: (e) => upL(l.id, { gl: e.target.value }),
          gls: GL.filter((g) => g.co === PL.co && g.src === src).map((g) => ({ c: g.key, label: g.code + ' ' + g.name })),
          glOff: !okL(l) || !src,
          res,
          rcls: STC[res] || '',
          apF: res === 'APPROVED' ? fmt(apA(l)) : '–',
          canOpen: !!b && res === 'APPROVED',
          plain: !(!!b && res === 'APPROVED'),
          open: () => b && go('detail', { bid: b.id, y: PL.y, tab: 'overview' }),
        };
      }),
      cats: optsOf('category').map((o) => ({ o })),
      costs: optsOf('costType').map((o) => ({ o })),
      noLines: !!PL && !PL.lines.length,
      addNew: () =>
        upP({
          lines: [...PL.lines, { id: Math.max(0, ...PL.lines.map((l) => l.id)) + 1, name: '', cat: '', amt: 0, reason: '' }],
        }),
      more: !PL
        ? []
        : S.budgets
            .filter(
              (b) =>
                b.co === PL.co &&
                inDept(b, PL.dept) &&
                live(b, PL.y) &&
                splitNet(S.splits, b.id, PL.y) <= 0 &&
                !openPl(PL.y).includes(b.id),
            )
            .map((b) => ({ id: b.id, name: b.name })),
      addOld: (e) => {
        const b = real(e.target.value);
        if (b)
          upP({
            lines: [
              ...PL.lines,
              {
                id: Math.max(0, ...PL.lines.map((l) => l.id)) + 1,
                b: b.id,
                amt: this.bal(b.id, PL.y).base || this.bal(b.id, PL.y - 1).own,
                reason: '',
              },
            ],
          });
      },
      pct: pPc,
      setPct: ev('plPct'),
      pctOff: pPcBad || !LN.length,
      pctGo: () => upP({ lines: PL.lines.map((l) => ({ ...l, amt: Math.round((l.amt * (1 + Number(pPc) / 100)) / 100) * 100 })) }),
      tPrev: fmt(prevT),
      tReq: fmt(reqT),
      tDiff: prevT ? delta(reqT, prevT) : '',
      tdc: chg(reqT - prevT),
      tAp: fmt(apT),
      err: S.plErr || '',
      submit: () => {
        if (!LN.length) return set({ plErr: 'Add at least one budget' });
        if (plBad) return set({ plTry: true, plErr: items(plBad) + ' to fix before sending' });
        act(
          'submit_plan',
          { p_plan: PL.id, p_lines: PL.lines },
          ({ id, version }) =>
            go('plan', {
              plId: '',
              plTry: false,
              toast: id + ' v' + version + ' sent to Accounting: ' + items(LN.length) + ', ' + fmt(reqT) + ' THB',
            }),
          errIn('plErr'),
        );
      },
      del: () => act('delete_plan', { p_plan: PL.id }, () => go('plan', { plId: '', toast: PL.id + ' deleted' }), errIn('plErr')),
      canDel: !!PL && PL.st === 'DRAFT',
      note: S.plNote || '',
      setNote: ev('plNote'),
      sum: okN.length
        ? [
            okN.length - newN ? items(okN.length - newN) + ' for existing budgets' : '',
            newN ? newN + (newN === 1 ? ' new budget' : ' new budgets') + ' to create' : '',
            rejN ? items(rejN) + ' rejected' : '',
          ]
            .filter(Boolean)
            .join(', ')
        : 'Nothing is approved. Return the plan instead.',
      noOk: !okN.length,
      confirm: !!S.confirm,
      cancel: () => set({ confirm: false }),
      cta: S.confirm ? 'Confirm ' + fmt(apT) + ' THB for ' + (PL ? PL.y : '') : 'Approve and create budgets',
      ret: () => {
        const n = (S.plNote || '').trim();
        if (!n) return set({ plErr: 'Write what the manager should change' });
        act(
          'return_plan',
          { p_plan: PL.id, p_note: n },
          () => go('plan', { plId: '', plTry: false, toast: PL.id + ' returned to ' + PL.by }),
          errIn('plErr'),
        );
      },
      approve: () => {
        if (plBad) return set({ plTry: true, plErr: items(plBad) + ' to fix before approving', confirm: false });
        if (rejN && !(S.plNote || '').trim()) return set({ plErr: 'Write a comment to explain the rejected items', confirm: false });
        if (!S.confirm) return set({ confirm: true, plErr: '' });
        act(
          'approve_plan',
          {
            p_plan: PL.id,
            p_version: PL.vers.length,
            p_lines: PL.lines.map(({ id, ok, appr, src, gl, cost }) => ({ id, ok, appr, src, gl, cost })),
            p_note: S.plNote || '',
          },
          ({ created, updated, total }) =>
            go('plan', {
              plId: '',
              plTry: false,
              toast: PL.id + ' approved: ' + created + ' created, ' + updated + ' existing updated, ' + fmt(total) + ' THB for ' + PL.y,
            }),
          errIn('plErr'),
        );
      },
    };

    /* adjust several budgets in the middle of a year: manager requests, Accounting applies */
    const adAll = S.adjs.filter((x) => (role === 'manager' ? mine(x) : x.st !== 'DRAFT')),
      AJ = scr === 'adjust' ? adAll.find((x) => x.id === (S.adId ?? p.adj ?? '')) : null;
    const adMode = !AJ
      ? 'list'
      : role === 'manager' && (AJ.st === 'DRAFT' || AJ.st === 'RETURNED')
        ? 'edit'
        : role === 'accounting' && AJ.st === 'SUBMITTED'
          ? 'review'
          : 'view';
    const adPut = (o) => {
      set({ adjs: S.adjs.map((x) => (x.id === AJ.id ? { ...x, ...o } : x)), adErr: '', confirm: false, toast: '' });
      if (adMode === 'edit') this.touch('adjs', AJ.id, roleId);
    };
    const adOne = (n) => n + (n === 1 ? ' budget' : ' budgets'),
      adDelta = (l, yy) => l.done ?? l.amt - (l.from ?? this.bal(l.b, yy).al);
    const adRows = !AJ
      ? []
      : (adMode === 'edit'
          ? S.budgets.filter((b) => b.co === AJ.co && inDept(b, AJ.dept) && live(b, AJ.y) && isSetIn(b, AJ.y))
          : AJ.lines.map((l) => real(l.b))
        ).map((b) => {
          const l = AJ.lines.find((x) => x.b === b.id),
            v = this.bal(b.id, AJ.y),
            used = v.res + v.con,
            other =
              adMode === 'edit'
                ? S.adjs.find((x) => x.id !== AJ.id && x.y === AJ.y && x.st === 'SUBMITTED' && x.lines.some((k) => k.b === b.id))
                : null;
          const ok = !l || l.ok !== false,
            req = l && adMode !== 'edit' ? l.amt - (l.from ?? v.al) : 0,
            to = !l ? v.al : adMode === 'edit' ? l.amt : (l.appr ?? v.al + req),
            d = adMode === 'view' ? (AJ.st === 'APPROVED' ? l.done || 0 : req) : ok ? to - v.al : 0;
          return {
            b,
            l,
            v,
            used,
            other,
            ok,
            req,
            to,
            d,
            err:
              ok && (adMode === 'edit' ? d !== 0 : adMode === 'review') && to < used
                ? 'Below the ' + fmt(used) + ' already used'
                : ok && adMode === 'edit' && l && !l.amt
                  ? 'Enter an amount'
                  : '',
          };
        });
    const adCh = adRows.filter((r) => r.d !== 0),
      adUp = adCh.reduce((a, r) => a + Math.max(0, r.d), 0),
      adDn = adCh.reduce((a, r) => a + Math.min(0, r.d), 0),
      adBad = adRows.filter((r) => r.err).length,
      adRej = adMode === 'review' ? adRows.filter((r) => !r.ok).length : 0;
    const adLine = (id, o) => {
      const cur = this.bal(id, AJ.y).al,
        was = AJ.lines.find((x) => x.b === id) || { b: id, amt: cur, note: '' },
        nx = { ...was, ...o },
        rest = AJ.lines.filter((x) => x.b !== id);
      adPut({
        lines:
          adMode === 'edit' && nx.amt === cur
            ? rest
            : [...rest, nx].sort((a, b) => S.budgets.findIndex((k) => k.id === a.b) - S.budgets.findIndex((k) => k.id === b.b)),
      });
    };
    const adSel = S.adSel || [],
      adFree = adRows.filter((r) => !r.other).map((r) => r.b.id),
      adP = S.adPct ?? '10',
      adPBad = adP.trim() === '' || !isFinite(Number(adP)) || Number(adP) < -100;
    const ad = {
      ver: vName(AJ),
      isList: scr === 'adjust' && !AJ,
      isOpen: !!AJ,
      isEdit: adMode === 'edit',
      isReview: adMode === 'review',
      isView: adMode === 'view',
      isRead: !!AJ && adMode !== 'edit',
      isMgr: role === 'manager',
      intro:
        role === 'manager'
          ? 'Change several ' +
            MGR.dept +
            ' budgets in one request during the year. ' +
            (MGR.cos.length > 1 ? 'Each request is for one company. ' : '') +
            'Accounting reviews it and applies the new amounts.'
          : 'Requests from managers to change budgets during the year.',
      nCo: adCo,
      setNCo: ev('adCo'),
      cos: MGR.cos.map((v) => ({ v })),
      manyCo: MGR.cos.length > 1,
      nY: String(S.adY ?? 2026),
      setNY: ev('adY'),
      create: () => {
        act('create_adjustment', { p_company: adCo, p_year: Number(S.adY ?? 2026) }, ({ id }) => go('adjust', { adId: id }));
      },
      rows: adAll
        .slice()
        .sort((a, b) => (a.id < b.id ? 1 : -1))
        .map((x) => {
          const n = x.lines.reduce((a, l) => a + (x.st === 'APPROVED' ? l.done || 0 : adDelta(l, x.y)), 0);
          return {
            id: x.id,
            ver: vName(x),
            project: projectOf(x),
            y: String(x.y),
            dept: dn(x.dept, x.co),
            by: x.by,
            at: x.at || 'Not sent yet',
            reason: x.reason || 'No reason yet',
            n: adOne(x.lines.length),
            net: signed(n),
            dc: chg(n),
            st: x.st,
            cls: PST[x.st],
            act:
              role === 'manager' && (x.st === 'DRAFT' || x.st === 'RETURNED')
                ? 'Continue editing'
                : role === 'accounting' && x.st === 'SUBMITTED'
                  ? 'Review'
                  : 'View',
            open: () => go('adjust', { adId: x.id }),
          };
        }),
      empty: !adAll.length,
      back: () => go('adjust', { adId: '' }),
      id: AJ ? AJ.id : '',
      project: projectOf(AJ),
      y: AJ ? String(AJ.y) : '',
      dept: AJ ? AJ.dept : '',
      co: AJ ? AJ.co : '',
      by: AJ ? AJ.by : '',
      st: AJ ? AJ.st : '',
      cls: AJ ? PST[AJ.st] : '',
      sent: AJ && AJ.at ? 'Sent ' + AJ.at : 'Not sent yet',
      decided: AJ && AJ.dBy ? (AJ.st === 'RETURNED' ? 'Returned' : 'Applied') + ' by ' + AJ.dBy + ', ' + AJ.dAt : '',
      noteOut: AJ ? AJ.dNote || '' : '',
      noteBg: AJ && AJ.st === 'RETURNED' ? '#FADFDC' : '#ECF0F2',
      reason: AJ ? AJ.reason : '',
      setReason: (e) => adPut({ reason: e.target.value }),
      lines: adRows.map((r) => {
        const res = AJ.st !== 'APPROVED' ? '' : r.l.ok === false ? 'REJECTED' : 'APPROVED';
        return {
          vn: since(
            AJ,
            (k) => k.b === r.b.id,
            (k) => k.amt - (k.from ?? this.bal(k.b, AJ.y).al),
            signed,
          ),
          name: r.b.name,
          cur: fmt(r.v.al),
          used: fmt(r.used),
          pct: r.v.pct,
          amt: inp(r.to),
          setAmt: (e) => adLine(r.b.id, { amt: num(e.target.value) }),
          diff: r.d ? delta(r.to, r.v.al) : '–',
          dc: chg(r.d),
          err: r.err,
          bc: r.err ? DOWN : '#A9B4BC',
          bg: adMode === 'edit' && r.d ? '#F3F8FC' : '#FFFFFF',
          busy: r.other ? 'In ' + r.other.id : '',
          note: r.l ? r.l.note : '',
          setNote: (e) => adLine(r.b.id, { note: e.target.value }),
          noNote: !r.l || !!r.other,
          sel: adSel.includes(r.b.id),
          setSel: (e) => set({ adSel: e.target.checked ? [...adSel, r.b.id] : adSel.filter((k) => k !== r.b.id) }),
          ok: r.ok,
          setOk: (e) => adLine(r.b.id, { ok: e.target.checked }),
          offIn: !r.ok,
          op: r.ok ? 1 : 0.55,
          req: signed(r.req),
          rc: chg(r.req),
          ap: inp(r.to),
          setAp: (e) => adLine(r.b.id, { appr: num(e.target.value) }),
          after: r.ok ? fmt(r.to - r.used) : fmt(r.v.av),
          moved: r.l && adMode === 'review' && r.l.from !== r.v.al ? 'Was ' + fmt(r.l.from) + ' when requested' : '',
          before: r.l && r.l.from != null ? fmt(r.l.from) : fmt(r.v.al),
          applied: res === 'APPROVED' ? signed(r.l.done || 0) : '–',
          apc: res === 'APPROVED' ? chg(r.l.done || 0) : FLAT,
          res,
          rcls: STC[res] || '',
          open: () => go('detail', { bid: r.b.id, y: AJ.y, tab: 'ledger' }),
        };
      }),
      all: adFree.length > 0 && adFree.every((k) => adSel.includes(k)),
      setAll: (e) => set({ adSel: e.target.checked ? adFree : [] }),
      selText: adSel.length ? 'Change ' + adSel.length + ' selected' : 'Change all',
      pct: adP,
      setPct: ev('adPct'),
      pctOff: adPBad || !adFree.length,
      pctGo: () => {
        const ids = adSel.length ? adSel : adFree;
        adPut({
          lines: adRows
            .filter((r) => r.l || ids.includes(r.b.id))
            .map((r) =>
              ids.includes(r.b.id)
                ? { note: '', ...(r.l || {}), b: r.b.id, amt: Math.round((r.v.al * (1 + Number(adP) / 100)) / 100) * 100 }
                : r.l,
            )
            .filter((l) => l.amt !== this.bal(l.b, AJ.y).al),
        });
      },
      tCur: fmt(adRows.reduce((a, r) => a + r.v.al, 0)),
      tUsed: fmt(adRows.reduce((a, r) => a + r.used, 0)),
      tNew: fmt(adRows.reduce((a, r) => a + r.to, 0)),
      count: String(adCh.length),
      up: signed(adUp),
      down: fmt(adDn),
      net: signed(adUp + adDn),
      netC: chg(adUp + adDn),
      netNote: adCh.length && adUp + adDn === 0 ? 'Total stays the same' : '',
      err:
        S.adErr ||
        (AJ && adMode !== 'view' && S.years[AJ.y] !== 'OPEN' ? AJ.y + ' is ' + S.years[AJ.y] + ', so amounts can no longer change' : ''),
      canDel: !!AJ && AJ.st === 'DRAFT',
      submit: () => {
        if (S.years[AJ.y] !== 'OPEN') return;
        const e = !adCh.length
          ? 'Change at least one amount'
          : adBad
            ? adOne(adBad) + ' to fix before sending'
            : !AJ.reason.trim()
              ? 'Enter a reason for the adjustment'
              : adCh.some((r) => r.other)
                ? 'Some budgets are already in another request'
                : '';
        if (e) return set({ adErr: e });
        act(
          'submit_adjustment',
          { p_adjustment: AJ.id, p_lines: AJ.lines, p_reason: AJ.reason },
          ({ id, version }) =>
            go('adjust', {
              adId: '',
              toast: id + ' v' + version + ' sent to Accounting: ' + adOne(adCh.length) + ', net ' + signed(adUp + adDn) + ' THB',
            }),
          errIn('adErr'),
        );
      },
      del: () =>
        act('delete_adjustment', { p_adjustment: AJ.id }, () => go('adjust', { adId: '', toast: AJ.id + ' deleted' }), errIn('adErr')),
      note: S.adNote || '',
      setNote: ev('adNote'),
      noOk: !AJ || adRej === adRows.length || S.years[AJ.y] !== 'OPEN',
      confirm: !!S.confirm && adMode === 'review',
      cancel: () => set({ confirm: false }),
      cta: S.confirm ? 'Confirm and apply ' + adOne(adCh.length) : 'Approve and apply',
      ret: () => {
        const n = (S.adNote || '').trim();
        if (!n) return set({ adErr: 'Write what the manager should change' });
        act(
          'return_adjustment',
          { p_adjustment: AJ.id, p_note: n },
          () => go('adjust', { adId: '', toast: AJ.id + ' returned to ' + AJ.by }),
          errIn('adErr'),
        );
      },
      approve: () => {
        if (adBad) return set({ adErr: adOne(adBad) + ' to fix before applying', confirm: false });
        if (adRej && !(S.adNote || '').trim()) return set({ adErr: 'Write a comment to explain the rejected budgets', confirm: false });
        if (!S.confirm) return set({ confirm: true, adErr: '' });
        act(
          'approve_adjustment',
          {
            p_adjustment: AJ.id,
            p_version: AJ.vers.length,
            p_lines: AJ.lines.map(({ b, ok, appr }) => ({ b, ok, appr })),
            p_note: S.adNote || '',
          },
          ({ id, changed, net }) =>
            go('adjust', { adId: '', toast: id + ' applied: ' + adOne(changed) + ' changed, net ' + signed(net) + ' THB' }),
          errIn('adErr'),
        );
      },
    };

    /* project request: one request for all the budget of a project, the Approver approves */
    const pqAll = S.projects.filter((x) => (role === 'manager' ? mine(x) : x.st !== 'DRAFT')),
      PQ = scr === 'project' ? pqAll.find((x) => x.id === (S.pqId ?? '')) : null;
    const pqMode = !PQ
      ? 'list'
      : role === 'manager' && (PQ.st === 'DRAFT' || PQ.st === 'RETURNED')
        ? 'edit'
        : role === 'approver' && PQ.st === 'SUBMITTED'
          ? 'review'
          : 'view';
    const pqYears = [...allY.filter((n) => S.years[n] === 'OPEN'), lastY + 1],
      pqY = pqYears.includes(Number(S.pqY)) ? Number(S.pqY) : pqYears[0],
      pqCo = pickCo(S.pqCo);
    const pqList = {
      mode: 'list',
      isMgr: role === 'manager',
      intro:
        role === 'manager'
          ? 'Request all the budget of one project, with the reason for it. When the Approver approves it, the plan, adjustment and transfer requests are created for you.'
          : 'Projects sent by managers. An approved project creates plan, adjustment and transfer requests.',
      cos: MGR.cos,
      nCo: pqCo,
      setNCo: ev('pqCo'),
      years: pqYears.map(String),
      nY: String(pqY),
      setNY: ev('pqY'),
      create: () => act('create_project', { p_company: pqCo, p_year: pqY }, ({ id }) => go('project', { pqId: id })),
      rows: pqAll
        .slice()
        .sort((a, b) => b.id.localeCompare(a.id, 'en', { numeric: true }))
        .map((x) => ({
          id: x.id,
          ver: vName(x),
          title: x.head.title || 'Untitled project',
          y: String(x.y),
          dept: dn(x.dept, x.co),
          by: x.by,
          at: x.at || 'Not sent yet',
          uses: fmt(projectTotals(x.lines).uses),
          st: x.st,
          cls: PST[x.st],
          act:
            role === 'manager' && (x.st === 'DRAFT' || x.st === 'RETURNED')
              ? 'Continue editing'
              : role === 'approver' && x.st === 'SUBMITTED'
                ? 'Review'
                : 'View',
          open: () => go('project', { pqId: x.id }),
        })),
    };
    const projectPage = () => {
      const H = PQ.head,
        balOf = (id) => this.bal(id, PQ.y),
        // Once it is approved, what was created counts: the amounts may have changed since.
        inPlan = (id) =>
          PQ.st === 'APPROVED'
            ? S.plans.some((x) => x.prj === PQ.id && x.vers.some((k) => k.lines.some((l) => l.b === id)))
            : balOf(id).set === 0;
      const up = (o) => {
          set({ projects: S.projects.map((x) => (x.id === PQ.id ? { ...x, ...o } : x)), pqErr: '', toast: '' });
          this.touch('projects', PQ.id, roleId);
        },
        upLine = (id, o) => up({ lines: PQ.lines.map((l) => (l.id === id ? { ...l, ...o } : l)) });
      const check = projectErrors(H, PQ.lines, {
          balance: balOf,
          inPlan,
          taken: (n) => nameUsed(n, PQ.co),
          yearExists: S.years[PQ.y] !== undefined,
        }),
        tried = pqMode === 'edit' && !!S.pqTry;
      const T = projectTotals(PQ.lines),
        gap = margin(H);
      const choices = S.budgets.filter((b) => b.co === PQ.co && inDept(b, PQ.dept) && live(b, PQ.y));
      const empty = { NEW: { name: '', cat: '' }, TRANSFER: { from: '', b: '' }, CHANGE: { b: '' }, USE: { b: '' } };
      const has = (n) => (n == null ? '' : n.toLocaleString('en-US'));
      return {
        mode: pqMode,
        id: PQ.id,
        title: H.title || 'Untitled project',
        ver: vName(PQ),
        st: PQ.st,
        cls: PST[PQ.st],
        dept: dn(PQ.dept, PQ.co),
        y: String(PQ.y),
        by: PQ.by,
        sent: PQ.at ? 'Sent ' + PQ.at : 'Not sent yet',
        decided: PQ.dBy ? (PQ.st === 'RETURNED' ? 'Returned' : 'Approved') + ' by ' + PQ.dBy + ', ' + PQ.dAt : '',
        decidedNote: PQ.note || '',
        head: { title: H.title || '', desc: H.desc || '', start: H.start || '', end: H.end || '', proj: has(H.proj), cost: has(H.cost) },
        setHead: (k) => (e) => {
          const text = e.target.value,
            money = k === 'proj' || k === 'cost';
          up({ head: { ...H, [k]: !money ? text : /[0-9]/.test(text) ? num(text) : null } });
        },
        margin: gap === null ? '' : fmt(gap),
        errors: tried ? check : { title: '', desc: '', dates: '' },
        totals: {
          uses: fmt(T.uses),
          fresh: fmt(T.fresh),
          moved: fmt(T.moved),
          have: fmt(T.have),
          reduced: T.reduced ? fmt(-T.reduced) : '',
        },
        cats: optsOf('category'),
        lines: PQ.lines.map((l, i) => {
          const v = l.b ? balOf(l.b) : null,
            f = l.from ? balOf(l.from) : null,
            pick = (id, usable) => choices.filter((b) => b.id === id || usable(b)).map((b) => ({ id: b.id, name: b.name }));
          return {
            id: l.id,
            act: l.act,
            action: ACTIONS.find(([k]) => k === l.act)[1],
            budget: l.act === 'NEW' ? l.name || 'Unnamed budget' : l.b ? nm(l.b) : 'No budget selected',
            kind: l.act === 'NEW' ? [typeName(l.type), l.cat].filter(Boolean).join(' · ') : '',
            from: l.from ? nm(l.from) : '–',
            fromAmt: fmt(-l.amt),
            fromAv: f ? fmt(f.av) : '–',
            amt: l.act === 'USE' ? fmt(l.amt) : signed(l.amt),
            color: l.act === 'USE' || !l.amt ? '#15222D' : chg(l.amt),
            al: v ? fmt(v.al) : '–',
            av: v ? fmt(v.av) : '–',
            creates: targetOf(l, inPlan) || '–',
            note: l.note || '',
            err: tried ? check.lines[i] : '',
            warn: PQ.st !== 'APPROVED' && l.act === 'USE' && v && l.amt > v.av ? 'More than the ' + fmt(v.av) + ' available now' : '',
            info:
              l.act === 'NEW'
                ? l.type === 'POOL'
                  ? 'Set aside only. Accounting splits it later.'
                  : 'Accounting sets the G/L account and cost type.'
                : [f && nm(l.from) + ': ' + fmt(f.av) + ' available', v && nm(l.b) + ': ' + fmt(v.av) + ' available']
                    .filter(Boolean)
                    .join(' · '),
            name: l.name || '',
            type: l.type || 'STANDARD',
            cat: l.cat || '',
            b: l.b || '',
            fromId: l.from || '',
            plain: inp(l.amt),
            signed: l.amt ? signed(l.amt) : '',
            budgets: pick(l.b, (b) => l.act !== 'USE' || !isPool(b)),
            setAct: (e) => {
              const to = e.target.value,
                next = { id: l.id, act: to, ...empty[to], amt: to === 'CHANGE' ? l.amt : Math.abs(l.amt), note: l.note };
              up({ lines: PQ.lines.map((x) => (x.id === l.id ? next : x)) });
            },
            setName: (e) => upLine(l.id, { name: e.target.value }),
            setType: (e) => upLine(l.id, { type: e.target.value === 'POOL' ? 'POOL' : undefined }),
            setCat: (e) => upLine(l.id, { cat: e.target.value }),
            setB: (e) => upLine(l.id, { b: e.target.value }),
            setFrom: (e) => upLine(l.id, { from: e.target.value }),
            setAmt: (n) => upLine(l.id, { amt: n }),
            typeAmt: (e) => upLine(l.id, { amt: num(e.target.value) }),
            setNote: (e) => upLine(l.id, { note: e.target.value }),
            remove: () => up({ lines: PQ.lines.filter((x) => x.id !== l.id) }),
          };
        }),
        created: followUps(S, PQ).map((c) => {
          const show = c.kind === 'Transfer' ? fmt : signed,
            color = (n) => (c.kind === 'Transfer' ? '#15222D' : chg(n));
          const open =
            c.kind === 'Plan' && allow.plan
              ? () => go('plan', { plId: c.id })
              : c.kind === 'Adjust' && allow.adjust
                ? () => go('adjust', { adId: c.id })
                : c.kind === 'Transfer' && allow.transfer
                  ? () => go('transfer')
                  : c.kind === 'Transfer' && allow.approval && c.st === 'PENDING_APPROVAL'
                    ? () => go('approval', { openId: c.id })
                    : undefined;
          const amounts = (x) => ({ asked: show(x.asked), askedC: color(x.asked), now: show(x.now), nowC: color(x.now) });
          return {
            id: c.id,
            kind: c.kind,
            st: c.st,
            cls: PST[c.st] || STC[c.st],
            open,
            ...amounts(c),
            lines: c.lines.map((l) => ({ name: l.name, ...amounts(l) })),
          };
        }),
        add: () =>
          up({ lines: [...PQ.lines, { id: Math.max(0, ...PQ.lines.map((l) => l.id)) + 1, act: 'NEW', ...empty.NEW, amt: 0, note: '' }] }),
        err: S.pqErr || '',
        note: S.pqNote || '',
        setNote: ev('pqNote'),
        back: () => go('project', { pqId: '' }),
        canDelete: PQ.st === 'DRAFT',
        del: () =>
          act('delete_project', { p_project: PQ.id }, () => go('project', { pqId: '', toast: PQ.id + ' deleted' }), errIn('pqErr')),
        submit: () => {
          if (!PQ.lines.length) return set({ pqTry: true, pqErr: 'Add at least one budget' });
          if (!check.ok) return set({ pqTry: true, pqErr: 'Some fields need a change before sending' });
          act(
            'submit_project',
            { p_project: PQ.id, p_head: H, p_lines: PQ.lines },
            ({ id, version }) =>
              go('project', { pqId: '', toast: id + ' v' + version + ' sent to the Approver, project uses ' + fmt(T.uses) + ' THB' }),
            errIn('pqErr'),
          );
        },
        ret: () => {
          const note = (S.pqNote || '').trim();
          if (!note) return set({ pqErr: 'Write what the manager should change' });
          act(
            'return_project',
            { p_project: PQ.id, p_note: note },
            () =>
              go('project', {
                pqId: '',
                toast: PQ.id + ' returned to ' + PQ.by,
                done: [{ id: PQ.id, what: 'Returned project ' + H.title, note }, ...S.done],
              }),
            errIn('pqErr'),
          );
        },
        approve: () =>
          act(
            'approve_project',
            { p_project: PQ.id, p_version: PQ.vers.length, p_note: S.pqNote || '' },
            ({ id, plan, adjustment, transfers }) => {
              const made = [plan, adjustment, ...transfers].filter(Boolean);
              go('project', {
                pqId: id,
                toast: id + ' approved' + (made.length ? '. Created ' + made.join(', ') : ''),
                done: [{ id, what: 'Approved project ' + H.title, note: S.pqNote || '' }, ...S.done],
              });
            },
            errIn('pqErr'),
          ),
      };
    };
    const pq = PQ ? projectPage() : pqList;

    /* versions of a plan, an adjustment or a project */
    const VO = PL || AJ || PQ,
      vIsProject = VO === PQ && !!PQ,
      vIsPlan = !!PL,
      vKind = PL ? 'plans' : AJ ? 'adjs' : 'projects',
      vEdit = !!VO && (plMode === 'edit' || adMode === 'edit' || pqMode === 'edit'),
      vers = VO ? VO.vers || [] : [];
    const vAll = [
      ...vers.map((v) => ({ key: String(v.n), t: 'v' + v.n, lines: v.lines, reason: v.reason, head: v.head })),
      ...(vEdit && vers.length ? [{ key: 'draft', t: 'Current draft', lines: VO.lines, reason: VO.reason || '', head: VO.head }] : []),
    ];
    const vR = vAll.find((v) => v.key === S.vcR) || vAll[vAll.length - 1],
      vL = vAll.find((v) => v.key === S.vcL && v !== vR) || vAll[Math.max(0, vAll.indexOf(vR) - 1)];
    const vVal = (l) => (vIsPlan || vIsProject ? l.amt : l.amt - (l.from ?? this.bal(l.b, VO.y).al)),
      vShow = vIsPlan || vIsProject ? fmt : signed,
      vKey = (l) => (vIsPlan || vIsProject ? l.id : l.b),
      vBudget = (id) => (real(id) || {}).name || 'no budget',
      vLabel = (l) =>
        l.act === 'TRANSFER'
          ? vBudget(l.b) + ' from ' + vBudget(l.from)
          : (l.b && !l.wasNew ? (real(l.b) || {}).name : l.name) || 'Unnamed budget';
    const vTotal = (v) => (vIsProject ? fmt(projectTotals(v.lines).uses) : vShow(v.lines.reduce((a, l) => a + vVal(l), 0)));
    // What changed in the action and the budgets of a project line.
    const vMoved = (a, b) =>
      !vIsProject
        ? []
        : [
            ['Action', (l) => ACTIONS.find(([k]) => k === l.act)[1]],
            ['Budget', (l) => (l.act === 'NEW' ? '' : vBudget(l.b))],
            ['From', (l) => (l.act === 'TRANSFER' ? vBudget(l.from) : '')],
          ]
            .filter(([, f]) => f(a) !== f(b))
            .map(([n, f]) => n + ': ' + (f(a) || 'empty') + ' → ' + (f(b) || 'empty'));
    const vHead = (a, b) =>
      [
        ['title', 'Title'],
        ['desc', 'Description'],
        ['start', 'Start date'],
        ['end', 'End date'],
        ['proj', 'Projection'],
        ['cost', 'Cost'],
      ]
        .map(([k, n]) => [n, ...[a, b].map((h) => (typeof h[k] === 'number' ? fmt(h[k]) : h[k] || 'empty'))])
        .filter(([, x, y]) => x !== y)
        .map(([n, x, y]) => n + ': ' + x + ' → ' + y)
        .join('. ');
    const vDiff =
      !vL || vL === vR
        ? []
        : [...new Set([...vL.lines, ...vR.lines].map(vKey))].map((k) => {
            const a = vL.lines.find((l) => vKey(l) === k),
              b = vR.lines.find((l) => vKey(l) === k),
              d = (b ? vVal(b) : 0) - (a ? vVal(a) : 0);
            const what =
              a && b
                ? [
                    ['name', 'Name'],
                    ['cat', 'Category'],
                    ['reason', 'Reason'],
                    ['note', 'Note'],
                  ]
                    .filter(([f]) => (a[f] || '') !== (b[f] || '') && !(f === 'name' && a.b !== b.b))
                    .map(([f, n]) => n + ': ' + (a[f] || 'empty') + ' → ' + (b[f] || 'empty'))
                    .concat(
                      vMoved(a, b),
                      (vIsPlan || vIsProject) && !a.b && !b.b && a.act === b.act && typeName(a.type) !== typeName(b.type)
                        ? 'Type: ' + typeName(a.type) + ' → ' + typeName(b.type)
                        : [],
                    )
                    .join('. ')
                : '';
            return {
              name: vLabel(b || a),
              tag: !a ? 'Added' : !b ? 'Removed' : 'Changed',
              cls: !a ? 'green' : !b ? 'red' : 'amber',
              a: a ? vShow(vVal(a)) : '–',
              b: b ? vShow(vVal(b)) : '–',
              d: d ? signed(d) : '–',
              dc: chg(d),
              what,
              same: !!a && !!b && !d && !what,
            };
          });
    const vCh = vDiff.filter((r) => !r.same),
      vCount = (t) => vCh.filter((r) => r.tag === t).length,
      vRestorable = vEdit && !!vL && vL.key !== 'draft';
    const vc = {
      on: vers.length > 0,
      totLabel: vIsProject ? 'Project uses' : vIsPlan ? 'Requested' : 'Net change',
      canCmp: vAll.length > 1,
      rows: vers
        .slice()
        .reverse()
        .map((v) => ({
          v: 'v' + v.n,
          at: v.at,
          by: v.by,
          n: String(v.lines.length),
          tot: vTotal(v),
          st: v.st,
          cls: PST[v.st],
          out: v.dBy ? 'by ' + v.dBy + ', ' + v.dAt : vIsProject ? 'Waiting for the Approver' : 'Waiting for Accounting',
          note: v.note || '',
        })),
      lefts: vAll.filter((v) => v !== vR).map((v) => ({ v: v.key, t: v.t })),
      rights: vAll.map((v) => ({ v: v.key, t: v.t })),
      l: vL ? vL.key : '',
      r: vR ? vR.key : '',
      setL: (e) => set({ vcL: e.target.value, vcAsk: false }),
      setR: (e) => set({ vcR: e.target.value, vcAsk: false }),
      lName: vL ? vL.t : '',
      rName: vR ? vR.t : '',
      diff: vCh,
      hasDiff: vCh.length > 0,
      sum: !vCh.length
        ? 'No differences in the budgets'
        : [
            ['Added', 'added'],
            ['Removed', 'removed'],
            ['Changed', 'changed'],
          ]
            .filter(([t]) => vCount(t))
            .map(([t, w]) => vCount(t) + ' ' + w)
            .join(', ') + (vDiff.length - vCh.length ? ', ' + (vDiff.length - vCh.length) + ' the same' : ''),
      reason: vIsProject
        ? vL && vR && vL !== vR
          ? vHead(vL.head, vR.head)
          : ''
        : vL && vR && !vIsPlan && vL.reason !== vR.reason
          ? 'Reason: ' + (vL.reason || 'empty') + ' → ' + (vR.reason || 'empty')
          : '',
      canRestore: vRestorable,
      ask: vRestorable && !!S.vcAsk,
      askNo: () => set({ vcAsk: false }),
      restoreCta: !vRestorable ? '' : S.vcAsk ? 'Yes, replace my draft with ' + vL.t : 'Restore ' + vL.t,
      restore: () => {
        if (!S.vcAsk) return set({ vcAsk: true });
        const back = vIsProject
            ? { head: vL.head, lines: vL.lines }
            : {
                lines: vL.lines.map(({ from, ok, appr, done, cost, ...l }) =>
                  vIsPlan ? l : { ...l, amt: this.bal(l.b, VO.y).al + (l.amt - from) },
                ),
                ...(vIsPlan ? {} : { reason: vL.reason }),
              },
          f = (x) => (x.id === VO.id ? { ...x, ...back } : x);
        set({
          [vKind]: S[vKind].map(f),
          vcAsk: false,
          vcL: '',
          vcR: '',
          toast: VO.id + ': draft replaced with ' + vL.t,
        });
        this.touch(vKind, VO.id, roleId);
      },
    };

    /* attributes */
    const uses = (k, o) => S.budgets.filter((b) => (o ? av(b, k) === o : av(b, k))).length;
    const atK = S.atK ?? 'category',
      atO = S.adefs.find((d) => d.k === atK),
      D = S.atD || atO || { k: '', type: 'list', opts: [] };
    const sd = (o) => set({ atK, atD: { ...D, ...o }, atErr: '', toast: '' }),
      atUsed = atO ? uses(atO.k) : 0;
    const plural = (n) => n + (n === 1 ? ' budget' : ' budgets');
    const addOpt = () => {
      const o = (S.atN || '').trim();
      if (!o) return;
      if (D.opts.some((x) => x.toLowerCase() === o.toLowerCase())) return set({ atErr: o + ' is already in the list' });
      set({ atK, atD: { ...D, opts: [...D.opts, o] }, atN: '', atErr: '', toast: '' });
    };
    const at = {
      rows: S.adefs.map((d) => ({
        k: d.k,
        kind: d.sys ? 'Default' : 'Custom',
        cls: d.sys ? 'grey' : 'blue',
        type: d.type === 'list' ? 'List' : 'Text',
        opts: d.ext
          ? 'From connected systems'
          : d.type === 'list'
            ? d.opts.slice(0, 3).join(', ') + (d.opts.length > 3 ? ' +' + (d.opts.length - 3) : '')
            : 'Free text',
        n: plural(uses(d.k)),
        bg: d.k === atK ? '#E2ECF6' : '#FFFFFF',
        pick: () => set({ atK: d.k, atD: null, atN: '', atErr: '', toast: '' }),
      })),
      add: () => set({ atK: '', atD: null, atN: '', atErr: '', toast: '' }),
      title: atO ? atO.k : 'New attribute',
      k: D.k,
      setK: (e) => sd({ k: e.target.value }),
      type: D.type,
      setType: (e) => sd({ type: e.target.value }),
      locked: !!atO && (!!atO.sys || atUsed > 0),
      lockNote: !atO
        ? ''
        : atO.sys
          ? 'Default attribute: its name and type are fixed.'
          : atUsed
            ? 'Used by ' + plural(atUsed) + ', so its name and type are fixed.'
            : '',
      isList: D.type === 'list' && !D.ext,
      isExt: !!D.ext,
      opts: D.opts.map((o) => {
        const n = atO ? uses(atO.k, o) : 0;
        return { o, n: n ? plural(n) : 'Not used', off: n > 0, rm: () => sd({ opts: D.opts.filter((x) => x !== o) }) };
      }),
      nw: S.atN || '',
      setNw: ev('atN'),
      addOpt,
      err: S.atErr || '',
      off: !S.atD,
      canRm: !!atO && !atO.sys,
      rmOff: atUsed > 0,
      rm: () =>
        act(
          'remove_attribute',
          { p_key: atK },
          () => set({ atK: 'category', atD: null, atErr: '', toast: atK + ' removed' }),
          errIn('atErr'),
        ),
      save: () => {
        const k = D.k.trim();
        if (!/^[A-Za-z][A-Za-z0-9_]*$/.test(k)) return set({ atErr: 'Name: start with a letter, then letters, numbers or underscores' });
        if (S.adefs.some((d) => d !== atO && d.k.toLowerCase() === k.toLowerCase()))
          return set({ atErr: 'An attribute with this name already exists' });
        if (D.type === 'list' && !D.opts.length) return set({ atErr: 'Add at least one option' });
        act(
          'save_attribute',
          { p_key: atO ? atO.k : null, p_definition: { k, type: D.type, opts: D.type === 'list' ? D.opts : [] } },
          ({ key }) => set({ atK: key, atD: null, atN: '', atErr: '', toast: key + ' saved. It now appears on the budget form.' }),
          errIn('atErr'),
        );
      },
    };

    return {
      role,
      roleId,
      me,
      initials: me
        .split(' ')
        .map((w) => w[0])
        .join('')
        .slice(0, 2),
      roleLabel: {
        manager: dn(MGR.title, mgCos),
        accounting: 'Accounting, all companies',
        owner: 'Budget Owner',
        approver: 'Approver, all companies',
        viewer: 'Viewer / Auditor',
        procurement: 'Procurement, all companies',
      }[role],
      pc: pc.screen(scr),
      pl,
      nav,
      menus,
      y: String(y),
      yearStatus: ys,
      yearCls: STC[ys],
      yearLocked: locked,
      can: { acc: role === 'accounting' },
      is: {
        list: scr === 'list',
        summary: scr === 'summary',
        detail: scr === 'detail',
        form: scr === 'form',
        transfer: scr === 'transfer',
        approval: scr === 'approval',
        fiscal: scr === 'fiscal',
        attributes: scr === 'attributes',
        prep: scr === 'prep',
        use: scr === 'use',
        settle: scr === 'settle',
        split: scr === 'split',
        history: scr === 'history',
        plan: scr === 'plan',
        adjust: scr === 'adjust',
        project: scr === 'project',
        pr: scr === 'pr',
        po: scr === 'po',
        gr: scr === 'gr',
      },
      ad,
      pq,
      vc,
      at,
      pr,
      us,
      st: settleView,
      hi,
      su,
      sp: scr === 'split' ? splitScreen() : null,
      yrs: allY.map((n) => ({ y: String(n) })),
      openYrs: allY.filter((n) => S.years[n] === 'OPEN').map((n) => ({ y: String(n) })),
      showEnded: !!S.showEnded,
      setShowEnded: (e) => set({ showEnded: e.target.checked }),
      hasEnded: S.budgets.some((b) => b.last && allY.some((n) => n > b.last && S.years[n] === 'OPEN')),
      setRole: (e) => {
        const r = e.target.value;
        // The next step of a purchase is often someone else's, so its page stays open.
        const stay = ['pr', 'po', 'gr'].includes(scr) && r !== 'approver';
        go(stay ? scr : r === 'approver' ? 'approval' : r.startsWith('manager') ? 'plan' : r === 'procurement' ? 'po' : 'list', {
          role: r,
          tf: null,
          plId: '',
          adId: '',
          pcId: stay ? S.pcId : '',
        });
      },
      setY: (e) => set({ y: e.target.value, aAmt: null, confirm: false, ack: false }),
      busy: S.busy,
      reset: {
        ask: !!S.rsAsk,
        no: () => set({ rsAsk: false }),
        go: () =>
          S.rsAsk
            ? act('reset_sample_data', {}, () =>
                go('list', {
                  rsAsk: false,
                  done: [],
                  prep: undefined,
                  form: null,
                  tf: null,
                  pcF: null,
                  pcSel: {},
                  sp: null,
                  sId: '',
                  plId: '',
                  adId: '',
                  toast: 'Sample data was reset',
                }),
              )
            : set({ rsAsk: true }),
      },
      toast: S.toast || '',
      clearToast: () => set({ toast: '' }),
      goList: () => go('list'),
      q: S.q || '',
      setQ: ev('q'),
      cost: S.cost || '',
      setCost: ev('cost'),
      ly,
      setLy: ev('ly'),
      lsrc,
      setLsrc: ev('lsrc'),
      srcs: SRC.map((v) => ({ v })),
      cos: COS.map((v) => ({ v })),
      lco,
      setLco: (e) => set({ lco: e.target.value }),
      expandAll: () => set({ xp: {}, xpAll: true }),
      collapseAll: () => set({ xp: {}, xpAll: false }),
      rows,
      noRows: !rows.length,
      clearFilter: () => set({ q: '', cost: '', ly: '', lsrc: '', lco: '' }),
      newBudget: () => go('form', { form: null, fErr: {} }),
      b: {
        ended: B.last ? 'Ends after ' + B.last : '',
        lifeText: B.last
          ? 'This budget ends after ' + B.last + '. It gets no amount and accepts no reservations from ' + (B.last + 1) + '.'
          : laterSet.length
            ? 'Continues every year. It cannot end after 2026 because ' + laterSet.join(', ') + ' already has an amount.'
            : 'Continues every year with the same ID.',
        lifeOff: !B.last && laterSet.length > 0,
        lifeCta: B.last ? 'Continue this budget' : 'End after 2026',
        lifeGo: () =>
          act('set_budget_end', { p_budget: B.id, p_last: B.last ? null : 2026 }, () =>
            set({ toast: B.last ? B.name + ' continues again' : B.name + ' will end after 2026' }),
          ),
        isAcc: role === 'accounting',
        used: isUsed(B.id),
        isPool: bPool,
        aside: fmt(bTot.aside),
        splitOut: fmt(bTot.split),
        from: bFrom && {
          name: nm(bFrom.pool),
          id: bFrom.id,
          open: seePool(bFrom.pool) ? () => go('detail', { bid: bFrom.pool, tab: 'splits' }) : null,
        },
        fromSplits,
        ownNote: bPool ? 'People who can see this pool. Nobody can spend from it.' : 'People who can use this budget',
        splitOff: S.years[y] !== 'OPEN' || !live(B, y) || bs.av <= 0,
        split: () => go('split', { sp: { bid: B.id, y, note: '', err: '', tried: false, rows: [newRow(B)] } }),
        lockNote:
          role !== 'accounting' || !isUsed(B.id)
            ? ''
            : bPool
              ? 'This pool is already split, so its name and company are locked. Owners, attributes, yearly amounts and transfers can still change.'
              : 'This budget is in use, so its name, company and G/L account are locked. Owners, attributes, yearly amounts and transfers can still change.',
        id: B.id,
        co: B.co,
        name: B.name,
        gl: glName(B.gl),
        copy: () => {
          const no = () => set({ toast: 'Could not copy here. Select the ID and copy it instead.' });
          try {
            navigator.clipboard.writeText(B.id).then(() => set({ toast: 'Budget ID copied' }), no);
          } catch (e) {
            no();
          }
        },
        al: fmt(bs.al),
        res: fmt(bs.res),
        con: fmt(bs.con),
        av: fmt(bs.av),
        avc: avc(bs.av),
        wc: bs.wc,
        wr: bs.wr,
        pct: bs.pct,
        pend: bs.pend ? fmt(bs.pend) : '',
        ownerList: B.owners.map((o) => ({ n: o.n, tl: TL[o.t] })),
        attrs: S.adefs.map((d) => ({ k: d.k, v: av(B, d.k) || '–' })),
        canTransfer,
        edit: () =>
          go('form', {
            fErr: {},
            form: { editing: B.id, name: B.name, type: B.type, co: B.co, id: B.id, gl: B.gl || '', owners: B.owners, attrs: B.attrs },
          }),
        alloc: () => set({ aOpen: !S.aOpen, aAmt: null, aReason: '', toast: '' }),
        amtOpen: !!S.aOpen && role === 'accounting',
        amtOff: locked || !live(B, y),
        transfer: () => go('transfer', { tf: { y, from: '', to: B.id, amt: bs.pend, reason: '' } }),
      },
      tabs: tabDef.map(([k, label]) => ({
        label,
        on: tabK === k,
        w: tabK === k ? 600 : 400,
        sh: tabK === k ? 'inset 0 -3px 0 #1E4B7A' : 'none',
        go: () => set({ tab: k }),
      })),
      tab: {
        overview: tabK === 'overview',
        map: scr === 'detail' && tabK === 'map' ? pc.budgetMap(B.id, y) : null,
        ledger: tabK === 'ledger',
        reservations: tabK === 'reservations',
        splits: tabK === 'splits',
        info: tabK === 'info',
      },
      tabEmpty:
        (tabK === 'ledger' && !ledger.length) || (tabK === 'reservations' && !resv.length) || (tabK === 'splits' && !fromSplits.length),
      yearsOf: allY
        .slice()
        .reverse()
        .map((yy) => {
          const s = this.bal(B.id, yy);
          return {
            y: String(yy),
            st: S.years[yy],
            cls: STC[S.years[yy]],
            base: dash(s.al, s.base),
            tr: s.tr > 0 ? '+' + fmt(s.tr) : dash(s.al, s.tr),
            trc: s.tr ? chg(s.tr) : '#15222D',
            res: dash(s.al, s.res),
            con: dash(s.al, s.con),
            av: dash(s.al, s.av),
            pick: () => set({ y: yy }),
          };
        }),
      ltype,
      setLtype: ev('ltype'),
      ledger,
      resv,
      form: {
        used: !!F.editing && isUsed(F.editing),
        title: F.editing ? 'Edit budget' : 'Create budget',
        cta: F.editing ? 'Save' : 'Create budget',
        isPool: fPool,
        setPool: (on) => sf(on ? { type: 'POOL', src: '', gl: '' } : { type: undefined }),
        amtHint: fPool
          ? 'Full-year amount. Split it before anyone can spend.'
          : 'Full-year amount. It can be used as soon as the budget is created.',
        ownTitle: fPool ? 'Owners (who can see this pool)' : 'Owners (who can use this budget)',
        name: F.name,
        id: F.id,
        locked: !!F.editing,
        isNew: !F.editing,
        setName: (e) => sf({ name: e.target.value }),
        src: fSrc,
        setSrc: (e) => sf({ src: e.target.value, gl: '' }),
        co: F.co,
        eCo: fe.co || '',
        setCo: (e) => sf({ co: e.target.value, src: '', gl: '' }),
        srcOff: !F.co || (!!F.editing && isUsed(F.editing)),
        glOff: !fSrc || (!!F.editing && isUsed(F.editing)),
        gl: F.gl,
        setGl: (e) => sf({ gl: e.target.value }),
        gls: GL.filter((g) => g.co === F.co && g.src === fSrc).map((g) => ({ c: g.key, label: g.code + ' ' + g.name })),
        y: String(fY),
        setY: (e) => sf({ y: Number(e.target.value) }),
        amt: inp(F.amt || 0),
        setAmt: (e) => sf({ amt: num(e.target.value) }),
        eAmt: fe.amt || '',
        eGl: fe.gl || '',
        glHint: !F.gl
          ? 'Spending from this budget posts to this account. Choose the company and source first.'
          : glShare.length
            ? 'Also used by ' + glShare.join(', ')
            : 'No other budget uses this account yet',
        ot,
        setOt: ev('ot'),
        choices: DIR[ot]
          .slice()
          .sort((a, b) => (ot === 'department' && F.co ? b.endsWith(F.co) - a.endsWith(F.co) : 0))
          .filter((n) => !F.owners.some((o) => o.t === ot && o.n === n))
          .map((n) => ({ n })),
        ownHint: fPool
          ? 'They cannot spend from it. New budgets start with the same owners.'
          : ot === 'person'
            ? 'Only owners can find and use this budget when they request spending.'
            : 'Everyone in the ' + ot + ' can find and use this budget, including people who join later.',
        owners: F.owners.map((o) => ({
          n: o.n,
          tl: TL[o.t],
          cls: o.t === 'person' ? 'blue' : 'green',
          rm: () => sf({ owners: F.owners.filter((x) => x !== o) }),
        })),
        addOwner: (e) => e.target.value && sf({ owners: [...F.owners, { t: ot, n: e.target.value }] }),
        fields: S.adefs.map((d) => ({
          fid: 'fa_' + d.k,
          label: d.k,
          isList: d.type === 'list',
          isText: d.type === 'text',
          opts: d.opts.map((o) => ({ o })),
          v: av(F, d.k),
          set: (e) => setAttr(d.k, e.target.value),
        })),
        eName: fe.name || '',
        eOwner: fe.owner || '',
        save: saveForm,
      },
      al: {
        name: AB.name,
        amt: inp(aAmt),
        setAmt: (e) => set({ aAmt: num(e.target.value) }),
        now: as.set ? fmt(as.set) : 'Not set',
        diff: signed(aDiff),
        dc: chg(aDiff),
        usedL: bPool ? 'Transfers and splits' : 'Already reserved + consumed',
        used: bPool ? signed(as.tr) : fmt(used),
        after: fmt(aAfter),
        reason: S.aReason || '',
        setReason: ev('aReason'),
        err: aErr,
        off: !!aErr || !aDiff,
        type: as.set ? 'ADJUST' : 'ALLOCATE',
        save: saveAlloc,
      },
      needs: needs.map((r) => ({
        id: r.id,
        b: nm(r.b),
        y: r.y,
        amt: fmt(r.over),
        fill: () => st({ y: r.y, from: '', to: r.b, amt: r.over, reason: 'Covers ' + r.ref }),
      })),
      tf: {
        co: tCo,
        setCo: (e) => st({ co: e.target.value, from: '', to: '' }),
        y: String(ty),
        from: T.from,
        to: T.to,
        amt: inp(T.amt),
        reason: T.reason,
        setY: (e) => st({ y: Number(e.target.value) }),
        setFrom: (e) => st({ from: e.target.value }),
        setTo: (e) => st({ to: e.target.value }),
        setAmt: (e) => st({ amt: num(e.target.value) }),
        setReason: (e) => st({ reason: e.target.value }),
        sources: S.budgets.filter((b) => b.co === tCo && live(b, ty)).map((b) => ({ id: b.id, name: b.name })),
        targets: S.budgets.filter((b) => b.co === tCo && live(b, ty)).map((b) => ({ id: b.id, name: b.name })),
        fromBal: fb ? 'Available ' + fmt(fb.av) : '',
        toBal: tb ? 'Available ' + fmt(tb.av) : '',
        fromNew: fb && T.amt ? '→ ' + fmt(fb.av - T.amt) + ' (' + fmt(-T.amt) + ')' : '',
        toNew: tb && T.amt ? '→ ' + fmt(tb.av + T.amt) + ' (' + signed(T.amt) + ')' : '',
        err: tErr,
        off: !!tErr || !T.from || !T.to || !T.amt || !T.reason.trim(),
        send: () => {
          act('create_transfer', { p_from: T.from, p_to: T.to, p_year: ty, p_amount: T.amt, p_reason: T.reason }, ({ id }) =>
            set({
              tf: { y: ty, co: tCo, from: '', to: '', amt: 0, reason: '' },
              toast: id + ' sent for approval. The money moves once it is approved.',
            }),
          );
        },
      },
      transfers: tShow.map((t) => ({
        ...t,
        project: projectOf(t),
        co: coOf(t.from),
        moved: t.st === 'APPROVED',
        outA: fmt(-t.amt),
        inA: signed(t.amt),
        fromN: nm(t.from),
        toN: nm(t.to),
        amt: fmt(t.amt),
        cls: STC[t.st],
      })),
      atype,
      setAtype: ev('atype'),
      inbox: reqs
        .filter((r) => !atype || r.type === atype)
        .map(({ type, o }) =>
          type === 'project'
            ? {
                id: o.id,
                kind: 'Project',
                cls: 'green',
                name: o.head.title,
                sub: dn(o.dept, o.co) + ' · ' + o.y,
                by: o.by,
                at: o.at,
                amt: fmt(projectTotals(o.lines).uses),
                wait: false,
                open: () => go('project', { pqId: o.id }),
              }
            : {
                id: o.id,
                kind: type === 'over' ? 'Over budget' : 'Transfer',
                cls: type === 'over' ? 'amber' : 'blue',
                name: type === 'over' ? byId(o.b).name : byId(o.to).name,
                sub: type === 'over' ? coOf(o.b) + ' · ' + o.y : 'from ' + nm(o.from) + ' · ' + coOf(o.to) + ' · ' + o.y,
                by: o.by,
                at: o.at,
                amt: fmt(type === 'over' ? o.over : o.amt),
                wait: !!o.wait,
                open: () => set({ openId: o.id, note: '', dErr: '', toast: '' }),
              },
        ),
      inboxEmpty: !reqs.some((r) => !atype || r.type === atype),
      done: S.done,
      hasDone: S.done.length > 0,
      dr,
      fy: allY
        .slice()
        .reverse()
        .map((yy) => {
          const v = S.years[yy],
            n = outs(yy).length;
          return {
            y: String(yy),
            st: v,
            cls: STC[v],
            a: v === 'OPEN' ? 'Allowed' : 'Blocked',
            b: v === 'CLOSED' ? 'Blocked' : 'Allowed',
            al: fmt(S.budgets.reduce((a, b) => a + this.bal(b.id, yy).al, 0)),
            out: String(n),
            bg: yy === y ? '#E2ECF6' : '#FFFFFF',
            pick: () => set({ y: yy, confirm: false, ack: false, toast: '' }),
          };
        }),
      fx,
    };
  }

  render() {
    return <View v={this.renderVals()} />;
  }
}
