'use client';

import React from 'react';
import View from './View.jsx';

const NOW = '2026-12-22 15:30';
const PEOPLE = ['Pakorn Wattanakul', 'Manassawee Thongdee', 'Teerapat Sukjai', 'Onanong Prommas', 'Kitti Saengthong', 'Nattaya Boonmee'];
const CA = 'Company A',
  CB = 'Company B',
  COS = [CA, CB];
const DEPTS = { [CA]: ['MKT', 'IT', 'HR', 'OPS'], [CB]: ['MKT', 'OPS', 'FIN'] };
const dn = (d, co) => d + ', ' + co;
const DIR = { person: PEOPLE, department: COS.flatMap((c) => DEPTS[c].map((d) => dn(d, c))), company: COS };
const TL = { person: 'Person', department: 'Department', company: 'Company' };
const DEF = ['department', 'category', 'costType', 'project'];
const av = (b, k) => (b.attrs.find((a) => a.k === k) || {}).v || '';
const defs = (...v) => DEF.map((k, i) => ({ k, v: v[i] || '' }));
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
  const g = gla(k);
  return g.src + ' ' + g.code + ' ' + g.name;
};
const newId = () => 'bgt_' + Array.from({ length: 8 }, () => '0123456789abcdefghjkmnpqrstvwxyz'[Math.floor(Math.random() * 32)]).join('');
const ME = { accounting: 'Natcha Srisuk', owner: PEOPLE[0], approver: 'Wipa Chanpen', viewer: 'Auditor' };
const MGRS = {
  'manager-mkt': { name: 'Siriporn Chaiwat', dept: 'MKT', cos: [CA, CB], title: 'Marketing Manager' },
  'manager-it': { name: 'Anan Phromsiri', dept: 'IT', cos: [CA], title: 'IT Manager' },
};
const PST = { DRAFT: 'grey', SUBMITTED: 'amber', RETURNED: 'red', APPROVED: 'green' };
const addVer = (x, lines, by, reason) => [
  ...(x.vers || []),
  { n: (x.vers || []).length + 1, at: NOW, by, st: 'SUBMITTED', lines: lines.map((l) => ({ ...l })), reason: reason || '' },
];
const endVer = (x, o) => (x.vers || []).map((v, i, a) => (i === a.length - 1 ? { ...v, ...o } : v));
const vName = (x) => (x && (x.vers || []).length ? 'v' + x.vers.length : '');
const PC = Object.fromEntries(PEOPLE.map((n, i) => [n, i === 5 ? CB : CA])),
  PD = Object.fromEntries(['MKT', 'MKT', 'IT', 'HR', 'OPS', 'MKT'].map((d, i) => [PEOPLE[i], dn(d, PC[PEOPLE[i]])]));
const canUse = (n, b) => b.owners.some((o) => (o.t === 'person' ? o.n === n : o.t === 'department' ? o.n === PD[n] : o.n === PC[n]));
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

function seed() {
  const own = (co) => (o) =>
    typeof o === 'number' ? { t: 'person', n: PEOPLE[o] } : COS.includes(o) ? { t: 'company', n: o } : { t: 'department', n: dn(o, co) };
  const B = (id, co, name, gl, attrs, ...o) => ({ id, co, name, gl: co + '|' + gl, owners: o.map(own(co)), attrs: defs(...attrs) });
  const budgets = [
    B('bgt_7k2m9qxa', CA, 'Employee training', 'Peak:400200', ['HR', 'Training', 'OPEX'], 'Company A'),
    B('bgt_c4v8n1rt', CA, 'Cloud infrastructure', 'D365BC:10300', ['IT', 'Cloud', 'OPEX'], 2),
    B('bgt_w5n2c7bq', CA, 'Laptops', 'D365BC:15100', ['IT', 'Equipment', 'CAPEX'], 'IT'),
    B('bgt_e3u6r9td', CA, 'ERP upgrade', 'D365BC:15200', ['IT', 'Software', 'CAPEX', 'ERP-2027'], 2, 'IT'),
    B('bgt_p93dz6hw', CA, 'Software licenses', 'D365BC:10300', ['IT', 'Software', 'OPEX'], 'IT'),
    B('bgt_5fj0y7ke', CA, 'Brand', 'D365BC:10100', ['MKT', 'Advertising', 'OPEX'], 1),
    B('bgt_x81bs4mg', CA, 'Event advertising', 'D365BC:10100', ['MKT', 'Advertising', 'OPEX', 'Event-2026'], 'MKT'),
    B('bgt_h6q3w0vn', CA, 'Event travel', 'D365BC:10200', ['MKT', 'Travel', 'OPEX', 'Event-2026'], 0),
    B('bgt_2tr9e5cd', CA, 'Product A launch', 'D365BC:10100', ['MKT', 'Advertising', 'OPEX', 'Launch-A'], 0),
    B('bgt_m0a7x4jp', CA, 'Marketing travel', 'D365BC:10200', ['MKT', 'Travel', 'OPEX'], 0, 'MKT'),
    B('bgt_z8g1k6fy', CA, 'Freight and warehousing', 'Peak:400100', ['OPS', 'Logistics', 'OPEX'], 4, 'OPS'),
    B('bgt_q4n7d2ha', CB, 'Brand', 'D365BC:10100', ['MKT', 'Advertising', 'OPEX'], 'MKT'),
    B('bgt_t6y1s9pe', CB, 'Office supplies', 'Peak:400300', ['OPS', '', 'OPEX'], CB),
  ];
  const al = {
    2025: { bgt_7k2m9qxa: 300000, bgt_c4v8n1rt: 1000000, bgt_5fj0y7ke: 650000, bgt_m0a7x4jp: 420000, bgt_z8g1k6fy: 1500000 },
    2026: {
      bgt_w5n2c7bq: 600000,
      bgt_7k2m9qxa: 350000,
      bgt_c4v8n1rt: 1200000,
      bgt_p93dz6hw: 800000,
      bgt_5fj0y7ke: 700000,
      bgt_x81bs4mg: 400000,
      bgt_h6q3w0vn: 150000,
      bgt_2tr9e5cd: 1000000,
      bgt_m0a7x4jp: 480000,
      bgt_z8g1k6fy: 1650000,
      bgt_q4n7d2ha: 300000,
      bgt_t6y1s9pe: 120000,
    },
    2027: { bgt_e3u6r9td: 2500000, bgt_c4v8n1rt: 1400000, bgt_2tr9e5cd: 900000, bgt_m0a7x4jp: 500000 },
  };
  const ledger = [];
  Object.keys(al).forEach((y) =>
    Object.keys(al[y]).forEach((b) =>
      ledger.push({
        at: { 2025: '2025-01-06', 2026: '2026-01-05', 2027: '2026-12-01' }[y] + ' 09:00',
        b,
        y: +y,
        t: 'ALLOCATE',
        amt: al[y][b],
        ref: 'FY' + y,
        by: ME.accounting,
      }),
    ),
  );
  const WHO = {
    bgt_7k2m9qxa: 3,
    bgt_c4v8n1rt: 2,
    bgt_p93dz6hw: 2,
    bgt_h6q3w0vn: 0,
    bgt_2tr9e5cd: 0,
    bgt_z8g1k6fy: 4,
    bgt_q4n7d2ha: 5,
    bgt_t6y1s9pe: 5,
  };
  const R = (id, b, y, amt, st, at, sys, ref, x) => ({
    id,
    b,
    y,
    amt,
    held: amt,
    over: 0,
    st,
    at,
    sys,
    ref,
    by: PEOPLE[WHO[b] ?? 1],
    ...(x || {}),
  });
  const S = 'SETTLED',
    H = 'HELD',
    P = 'PENDING_APPROVAL',
    PR = 'Purchase Request',
    TR = 'Travel Request';
  const resv = [
    R('RSV-1043', 'bgt_7k2m9qxa', 2025, 260000, S, '2025-04-02', PR, 'PR-25-0112', { act: 255000 }),
    R('RSV-1051', 'bgt_c4v8n1rt', 2025, 960000, S, '2025-04-20', PR, 'PR-25-0140', { act: 948200 }),
    R('RSV-1077', 'bgt_5fj0y7ke', 2025, 610000, S, '2025-06-11', PR, 'PR-25-0201', { act: 598000 }),
    R('RSV-1090', 'bgt_m0a7x4jp', 2025, 390000, S, '2025-07-08', TR, 'TR-25-0077', { act: 371400 }),
    R('RSV-1102', 'bgt_z8g1k6fy', 2025, 1420000, S, '2025-08-01', PR, 'PR-25-0260', { act: 1420000 }),
    R('RSV-2011', 'bgt_7k2m9qxa', 2026, 180000, S, '2026-03-12', PR, 'PR-26-0088', { act: 172000 }),
    R('RSV-2147', 'bgt_7k2m9qxa', 2026, 60000, H, '2026-11-20', PR, 'PR-26-0391'),
    R('RSV-2015', 'bgt_c4v8n1rt', 2026, 900000, S, '2026-03-30', PR, 'PR-26-0102', { act: 880000 }),
    R('RSV-2129', 'bgt_c4v8n1rt', 2026, 200000, H, '2026-10-28', PR, 'PR-26-0350'),
    R('RSV-2160', 'bgt_c4v8n1rt', 2026, 180000, P, '2026-12-18', PR, 'PR-26-0422', { held: 120000, over: 60000, by: PEOPLE[2] }),
    R('RSV-2032', 'bgt_p93dz6hw', 2026, 640000, S, '2026-05-06', PR, 'PR-26-0151', { act: 640000 }),
    R('RSV-2151', 'bgt_p93dz6hw', 2026, 70000, H, '2026-12-02', PR, 'PR-26-0402', { fx: 'from USD 2,000' }),
    R('RSV-2040', 'bgt_5fj0y7ke', 2026, 420000, S, '2026-05-19', PR, 'PR-26-0163', { act: 405500 }),
    R('RSV-2098', 'bgt_x81bs4mg', 2026, 350000, S, '2026-08-14', PR, 'PR-26-0270', { act: 347000 }),
    R('RSV-2144', 'bgt_x81bs4mg', 2026, 40000, H, '2026-11-17', PR, 'PR-26-0384'),
    R('RSV-2101', 'bgt_h6q3w0vn', 2026, 90000, S, '2026-08-15', TR, 'TR-26-0093', { act: 86300 }),
    R('RSV-2063', 'bgt_2tr9e5cd', 2026, 620000, S, '2026-06-22', PR, 'PR-26-0198', { act: 601000 }),
    R('RSV-2136', 'bgt_2tr9e5cd', 2026, 150000, H, '2026-11-04', PR, 'PR-26-0366'),
    R('RSV-2021', 'bgt_m0a7x4jp', 2026, 260000, S, '2026-04-08', TR, 'TR-26-0041', { act: 248600 }),
    R('RSV-2139', 'bgt_m0a7x4jp', 2026, 85000, H, '2026-11-09', TR, 'TR-26-0128'),
    R('RSV-2007', 'bgt_z8g1k6fy', 2026, 1300000, S, '2026-02-17', PR, 'PR-26-0059', { act: 1284000 }),
    R('RSV-2141', 'bgt_z8g1k6fy', 2026, 210000, H, '2026-11-12', PR, 'PR-26-0377'),
    R('RSV-2071', 'bgt_q4n7d2ha', 2026, 180000, S, '2026-07-06', PR, 'PR-26-0221', { act: 176000 }),
    R('RSV-2148', 'bgt_t6y1s9pe', 2026, 30000, H, '2026-11-24', PR, 'PR-26-0395'),
    R('RSV-2153', 'bgt_m0a7x4jp', 2027, 220000, H, '2026-12-04', TR, 'TR-26-0135'),
    R('RSV-2156', 'bgt_m0a7x4jp', 2027, 130000, H, '2026-12-11', TR, 'TR-26-0139'),
    R('RSV-2163', 'bgt_m0a7x4jp', 2027, 200000, P, '2026-12-21', TR, 'TR-26-0144', { held: 150000, over: 50000 }),
    R('RSV-2158', 'bgt_2tr9e5cd', 2027, 240000, H, '2026-12-14', PR, 'PR-26-0415'),
  ];
  resv.forEach((r) => {
    const e = (at, t, amt, by) => ledger.push({ at, b: r.b, y: r.y, t, amt, ref: r.id, by });
    e(r.at + ' 10:20', 'RESERVE', r.held, r.sys);
    if (r.st === 'SETTLED') {
      const at = r.at.slice(0, 8) + '28 16:05';
      e(at, 'CONSUME', r.act, 'ERP Adapter');
      if (r.held > r.act) e(at, 'RELEASE', r.held - r.act, 'ERP Adapter');
    }
  });
  const transfers = [
    {
      id: 'TRF-014',
      from: 'bgt_5fj0y7ke',
      to: 'bgt_x81bs4mg',
      y: 2026,
      amt: 80000,
      reason: 'More ads for the year-end event',
      by: ME.accounting,
      at: '2026-12-19',
      st: 'PENDING_APPROVAL',
    },
    {
      id: 'TRF-013',
      from: 'bgt_2tr9e5cd',
      to: 'bgt_h6q3w0vn',
      y: 2026,
      amt: 50000,
      reason: 'Extra travel for the event team',
      by: ME.accounting,
      at: '2026-09-02',
      st: 'APPROVED',
      dBy: ME.approver,
      dAt: '2026-09-03 11:00',
    },
    {
      id: 'TRF-012',
      from: 'bgt_p93dz6hw',
      to: 'bgt_c4v8n1rt',
      y: 2026,
      amt: 150000,
      reason: 'Reuse budget from licenses not renewed',
      by: ME.accounting,
      at: '2026-08-20',
      st: 'REJECTED',
      dBy: ME.approver,
      dAt: '2026-08-21 09:40',
      dNote: 'License renewals not confirmed yet',
    },
  ];
  ledger.push(
    { at: '2026-09-03 11:00', b: 'bgt_2tr9e5cd', y: 2026, t: 'TRANSFER_OUT', amt: 50000, ref: 'TRF-013', by: ME.approver },
    { at: '2026-09-03 11:00', b: 'bgt_h6q3w0vn', y: 2026, t: 'TRANSFER_IN', amt: 50000, ref: 'TRF-013', by: ME.approver },
  );
  const plans = [
    {
      id: 'PLN-003',
      y: 2027,
      co: CA,
      dept: 'MKT',
      by: MGRS['manager-mkt'].name,
      st: 'DRAFT',
      at: '',
      lines: [
        { id: 1, b: 'bgt_5fj0y7ke', amt: 735000, reason: 'Media rates up about 5%' },
        { id: 2, b: 'bgt_x81bs4mg', amt: 420000, reason: '' },
        { id: 3, name: 'Influencer campaign', cat: 'Advertising', cost: 'OPEX', amt: 300000, reason: 'New channel for Product A' },
        { id: 4, name: 'Customer roadshow', cat: 'Travel', cost: 'OPEX', amt: 250000, reason: 'Four cities, Q2 and Q3' },
      ],
    },
    {
      id: 'PLN-002',
      y: 2027,
      co: CA,
      dept: 'IT',
      by: MGRS['manager-it'].name,
      st: 'SUBMITTED',
      at: '2026-12-21',
      vers: [
        {
          n: 1,
          at: '2026-12-17 13:20',
          by: MGRS['manager-it'].name,
          st: 'RETURNED',
          dBy: ME.accounting,
          dAt: '2026-12-18 14:10',
          note: 'Licenses are too high for 12 seats. The team offsite belongs in the HR training budget.',
          lines: [
            { id: 1, b: 'bgt_p93dz6hw', amt: 950000, reason: 'More seats' },
            { id: 2, b: 'bgt_w5n2c7bq', amt: 650000, reason: 'Replace 15 laptops' },
            { id: 3, name: 'Security audit', cat: 'Software', cost: 'OPEX', amt: 300000, reason: 'Required by the new policy' },
            { id: 5, name: 'Team offsite', cat: 'Travel', cost: 'OPEX', amt: 120000, reason: 'Yearly planning' },
          ],
        },
        { n: 2, at: '2026-12-21 09:45', by: MGRS['manager-it'].name, st: 'SUBMITTED' },
      ],
      lines: [
        { id: 1, b: 'bgt_p93dz6hw', amt: 850000, reason: '12 more seats' },
        { id: 2, b: 'bgt_w5n2c7bq', amt: 650000, reason: 'Replace 15 laptops' },
        { id: 3, name: 'Security audit', cat: 'Software', cost: 'OPEX', amt: 300000, reason: 'Required by the new policy' },
        { id: 4, name: 'Monitoring tools', cat: 'Cloud', cost: 'OPEX', amt: 180000, reason: 'Alerts for production systems' },
      ],
    },
    {
      id: 'PLN-001',
      y: 2027,
      co: CA,
      dept: 'MKT',
      by: MGRS['manager-mkt'].name,
      st: 'APPROVED',
      at: '2026-11-24',
      dBy: ME.accounting,
      dAt: '2026-12-01 09:00',
      note: 'Launch amount reduced by 100,000',
      vers: [
        {
          n: 1,
          at: '2026-11-24 10:05',
          by: MGRS['manager-mkt'].name,
          st: 'APPROVED',
          dBy: ME.accounting,
          dAt: '2026-12-01 09:00',
          note: 'Launch amount reduced by 100,000',
        },
      ],
      lines: [
        { id: 1, b: 'bgt_m0a7x4jp', amt: 500000, ok: true, appr: 500000, reason: '' },
        { id: 2, b: 'bgt_2tr9e5cd', amt: 1000000, ok: true, appr: 900000, reason: 'Second phase of the launch' },
      ],
    },
  ];
  const adjs = [
    {
      id: 'ADJ-002',
      y: 2026,
      co: CA,
      dept: 'MKT',
      by: MGRS['manager-mkt'].name,
      st: 'RETURNED',
      at: '2026-12-18',
      dBy: ME.accounting,
      dAt: '2026-12-19 11:30',
      dNote: 'Brand still has invoices coming. Keep at least 600,000 there.',
      reason: 'Brand campaign finished early, events need more',
      vers: [
        {
          n: 1,
          at: '2026-12-18 16:00',
          by: MGRS['manager-mkt'].name,
          st: 'RETURNED',
          dBy: ME.accounting,
          dAt: '2026-12-19 11:30',
          note: 'Brand still has invoices coming. Keep at least 600,000 there.',
          reason: 'Brand campaign finished early',
          lines: [
            { b: 'bgt_5fj0y7ke', from: 700000, amt: 500000, note: '' },
            { b: 'bgt_x81bs4mg', from: 400000, amt: 500000, note: 'Extra ad slots' },
            { b: 'bgt_m0a7x4jp', from: 480000, amt: 580000, note: 'Two more trips' },
          ],
        },
      ],
      lines: [
        { b: 'bgt_5fj0y7ke', amt: 600000, note: '' },
        { b: 'bgt_x81bs4mg', amt: 460000, note: 'Extra ad slots' },
        { b: 'bgt_m0a7x4jp', amt: 520000, note: 'Two more trips' },
      ],
    },
    {
      id: 'ADJ-001',
      y: 2026,
      co: CA,
      dept: 'IT',
      by: MGRS['manager-it'].name,
      st: 'SUBMITTED',
      at: '2026-12-21',
      reason: 'Cloud usage grew, laptop replacement moved to next year',
      vers: [{ n: 1, at: '2026-12-21 10:30', by: MGRS['manager-it'].name, st: 'SUBMITTED' }],
      lines: [
        { b: 'bgt_c4v8n1rt', from: 1200000, amt: 1300000, note: 'New production workload' },
        { b: 'bgt_w5n2c7bq', from: 600000, amt: 450000, note: 'Replace 10 laptops, not 15' },
        { b: 'bgt_p93dz6hw', from: 800000, amt: 850000, note: '' },
      ],
    },
  ];
  [...plans, ...adjs].forEach((x) =>
    (x.vers || []).forEach((v) => {
      if (!v.lines) v.lines = x.lines.map((l) => ({ ...l }));
      if (v.reason == null) v.reason = x.reason || '';
    }),
  );
  return {
    budgets,
    ledger,
    resv,
    transfers,
    plans,
    adjs,
    adefs: [
      { k: 'department', type: 'list', sys: true, ext: true, opts: [...new Set(COS.flatMap((c) => DEPTS[c]))] },
      {
        k: 'category',
        type: 'list',
        sys: true,
        opts: ['Advertising', 'Cloud', 'Equipment', 'Logistics', 'Software', 'Training', 'Travel'],
      },
      { k: 'costType', type: 'list', sys: true, opts: ['OPEX', 'CAPEX'] },
      { k: 'project', type: 'text', sys: true, opts: [] },
      { k: 'region', type: 'list', opts: ['TH', 'SG'] },
    ],
    years: { 2025: 'CLOSED', 2026: 'OPEN', 2027: 'OPEN' },
    done: [],
  };
}

export default class BudgetApp extends React.Component {
  state = seed();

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
      detail: 1,
      history: 1,
      plan: role === 'manager' || role === 'accounting',
      adjust: role === 'manager' || role === 'accounting',
      form: role === 'accounting',
      fiscal: role === 'accounting',
      attributes: role === 'accounting',
      prep: role === 'accounting',
      use: role === 'accounting' || role === 'owner',
      transfer: role === 'accounting',
      approval: role === 'approver',
    };
    if (!allow[scr]) scr = 'list';
    const me = role === 'manager' ? MGR.name : ME[role],
      bid = S.bid ?? p.budget ?? 'bgt_m0a7x4jp';
    const go = (screen, o) =>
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
        ...(o || {}),
      });
    const ev = (k) => (e) => set({ [k]: e.target.value });
    const isUsed = (id) => S.resv.some((r) => r.b === id);
    const nm = (id) => byId(id).name;
    const scoped = role === 'owner' || role === 'manager';
    const owns = (b) =>
      role === 'manager'
        ? MGR.cos.includes(b.co) && av(b, 'department') === MGR.dept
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
    const led = (...es) => [...S.ledger, ...es.filter((e) => e.amt).map((e) => ({ at: NOW, by: me, ...e }))];

    if (scr === 'detail' && scoped && !owns(byId(bid))) scr = 'list';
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

    /* inbox */
    const reqs = [
      ...S.resv.filter((r) => r.st === 'PENDING_APPROVAL').map((r) => ({ type: 'over', o: r })),
      ...S.transfers.filter((r) => r.st === 'PENDING_APPROVAL').map((r) => ({ type: 'transfer', o: r })),
    ].sort((a, b) => (a.o.at < b.o.at ? -1 : 1));
    const needs = S.resv.filter((r) => r.st === 'PENDING_APPROVAL' && r.wait);

    const navDef = [
      ['list', 'Budget list'],
      ['plan', 'Plan budget', S.plans.filter((x) => (role === 'manager' ? x.st === 'RETURNED' && mine(x) : x.st === 'SUBMITTED')).length],
      [
        'adjust',
        'Adjust budget',
        S.adjs.filter((x) => (role === 'manager' ? x.st === 'RETURNED' && mine(x) : x.st === 'SUBMITTED')).length,
      ],
      ['use', 'Try a budget'],
      ['history', 'History'],
      ['transfer', 'Transfer', needs.length],
      ['approval', 'Approval inbox', reqs.length],
      ['fiscal', 'Fiscal year'],
      ['attributes', 'Attributes'],
    ];
    const nav = navDef
      .filter((n) => allow[n[0]])
      .map(([k, label, count]) => {
        const on = scr === k || (k === 'list' && (scr === 'detail' || scr === 'form')) || (k === 'fiscal' && scr === 'prep');
        return {
          label,
          count: count ? String(count) : '',
          cur: on ? 'page' : undefined,
          bg: on ? '#2C4252' : 'transparent',
          fg: on ? '#FFFFFF' : '#C9D4DB',
          go: () => go(k, k === 'plan' ? { plId: '' } : k === 'adjust' ? { adId: '' } : {}),
        };
      });

    /* list: year > company > G/L source > G/L account > budget */
    const q = (S.q || '').trim().toLowerCase(),
      dept = S.dept || '',
      ly = S.ly || '',
      lsrc = S.lsrc || '',
      lco = S.lco || '';
    const hasBase = (b, yy) => this.bal(b.id, yy).base > 0;
    const inYear = (b, yy) =>
      hasBase(b, yy) || (S.years[yy] === 'OPEN' && (live(b, yy) || S.showEnded) && allY.some((n) => n < yy && hasBase(b, n)));
    const match = S.budgets.filter(
      (b) =>
        (!scoped || owns(b)) &&
        (!lco || b.co === lco) &&
        (!lsrc || gla(b.gl).src === lsrc) &&
        (!dept || av(b, 'department') === (dept === 'none' ? '' : dept)) &&
        (!S.cost || av(b, 'costType') === (S.cost === 'none' ? '' : S.cost)) &&
        (!q ||
          (b.id + b.co + b.name + glName(b.gl) + b.owners.map((o) => o.n).join() + b.attrs.map((a) => a.v).join())
            .toLowerCase()
            .includes(q)),
    );
    const xp = S.xp || {},
      rows = [];
    const grp = (lv, k, label, items, dflt, chip) => {
      const on = !!q || (xp[k] ?? S.xpAll ?? dflt),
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
        toggle: () => set({ xp: { ...xp, [k]: !on } }),
      });
      return on;
    };
    allY
      .slice()
      .reverse()
      .filter((yy) => !ly || String(yy) === ly)
      .forEach((yy) => {
        const it = match.filter((b) => inYear(b, yy)).map((b) => ({ b, g: gla(b.gl), s: this.bal(b.id, yy) }));
        if (!it.length || !grp(0, String(yy), String(yy), it, yy === 2026 || !!ly, S.years[yy])) return;
        COS.forEach((co) => {
          const ic = it.filter((x) => x.b.co === co);
          if (!ic.length || !grp(1, yy + '|' + co, co, ic, true)) return;
          SRC.forEach((src) => {
            const is = ic.filter((x) => x.g.src === src);
            if (!is.length || !grp(2, yy + '|' + co + '|' + src, src, is, true)) return;
            GL.filter((g) => g.co === co && g.src === src).forEach((g) => {
              const ig = is.filter((x) => x.g.key === g.key).sort((a, b) => a.b.name.localeCompare(b.b.name));
              if (!ig.length || !grp(3, yy + '|' + g.key, g.code + ' ' + g.name, ig, true)) return;
              ig.forEach(({ b, s }) =>
                rows.push({
                  key: yy + '|' + b.id,
                  isG: false,
                  isB: true,
                  lv: 4,
                  yy,
                  name: b.name,
                  pad: '8px 14px 8px 114px',
                  bg: '#FFFFFF',
                  fw: 400,
                  a1:
                    [av(b, 'department'), av(b, 'category')].filter(Boolean).join(' · ') ||
                    (av(b, 'costType') || av(b, 'project') ? '' : 'Not set'),
                  a2: [av(b, 'costType'), av(b, 'project')].filter(Boolean).join(' · '),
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
                  open: () => go('detail', { bid: b.id, y: yy, tab: 'overview' }),
                }),
              );
            });
          });
        });
      });

    /* detail */
    const B = byId(bid),
      bs = this.bal(B.id, y),
      tabK = S.tab ?? p.tab ?? 'overview';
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
        sys: r.sys,
        ref: r.ref,
        at: r.at,
        amt: fmt(r.amt),
        fx: r.fx || '',
        act: r.act != null ? fmt(r.act) : '–',
        st: r.st,
        cls: STC[r.st],
        note: r.st === 'PENDING_APPROVAL' ? fmt(r.held) + ' held, ' + fmt(r.over) + ' pending' : '',
      }));
    const laterSet = allY.filter((n) => n > 2026 && this.bal(B.id, n).base);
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
    const saveForm = () => {
      const e = {};
      if (!F.name.trim()) e.name = 'Enter a budget name';
      else if (F.co && nameUsed(F.name, F.co, F.editing)) e.name = F.co + ' already has a budget with this name';
      if (!F.co) e.co = 'Select a company';
      if (!F.gl) e.gl = 'Select a G/L source and account';
      if (!F.editing && !F.amt) e.amt = 'Enter an amount';
      if (!F.owners.length) e.owner = 'Add at least one owner';
      if (Object.keys(e).length) return set({ fErr: e });
      const id = F.editing || newId();
      const nb = {
        ...(F.editing ? byId(F.editing) : {}),
        id,
        co: F.co,
        name: F.name.trim(),
        gl: F.gl,
        owners: F.owners,
        attrs: F.attrs.map((a) => ({ k: a.k, v: a.v.trim() })),
      };
      go('detail', {
        budgets: F.editing ? S.budgets.map((b) => (b.id === id ? nb : b)) : [...S.budgets, nb],
        bid: id,
        tab: F.editing ? 'info' : 'overview',
        form: null,
        ...(F.editing ? {} : { y: fY, ledger: led({ b: id, y: fY, t: 'ALLOCATE', amt: F.amt, ref: 'FY' + fY }) }),
        toast: F.editing
          ? nb.name + ' saved'
          : nb.name + ' created in ' + nb.co + ' with ID ' + id + ' and ' + fmt(F.amt) + ' for ' + fY + '.',
      });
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
    const aAmt = S.aAmt ?? as.base,
      used = as.res + as.con,
      aAfter = aAmt + as.tr - used,
      aDiff = aAmt - as.base;
    const aErr = locked
      ? y + ' is CLOSED. Amounts can no longer change.'
      : aDiff && aAfter < 0
        ? 'The new amount is below what is already reserved and consumed'
        : '';
    const saveAlloc = () =>
      set({
        ledger: led({ b: aId, y, t: as.base ? 'ADJUST' : 'ALLOCATE', amt: aDiff, ref: S.aReason || 'FY' + y }),
        aOpen: false,
        aAmt: null,
        aReason: '',
        toast: AB.name + ' ' + y + ' set to ' + fmt(aAmt),
      });

    /* transfer */
    const T =
      S.tf ||
      (p.prefill === 'yes'
        ? { y: 2027, from: 'bgt_2tr9e5cd', to: 'bgt_m0a7x4jp', amt: 50000, reason: 'Covers TR-26-0144' }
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
      cur = scr === 'approval' && reqs.find((r) => r.o.id === oid);
    const atype = S.atype || '';
    let dr = { show: false, lines: [] };
    if (cur) {
      const o = cur.o,
        L = (k, v, w, c) => ({ k, v, w: w || 400, c: c || '#15222D' });
      const close = { openId: '', note: '', dErr: '' },
        note = S.note || '';
      const fin = (what, o2) => set({ ...close, done: [{ id: o.id, what, note }, ...S.done], ...o2 });
      const base = { show: true, by: o.by + ' · ' + o.at, note, setNote: ev('note'), err: S.dErr || '', close: () => set(close) };
      const need = (fn) => () => (note.trim() ? fn() : set({ dErr: 'Enter a reason before rejecting' }));
      if (cur.type === 'over') {
        const s = this.bal(o.b, o.y),
          after = s.av - o.over,
          up = (x) => S.resv.map((r) => (r.id === o.id ? { ...r, ...x } : r));
        dr = {
          ...base,
          kind: 'Over budget',
          cls: 'amber',
          title: byId(o.b).name,
          sub: coOf(o.b) + ' · ' + o.y,
          ref: o.sys + ' ' + o.ref + ' (' + o.id + ')',
          lines: [
            L('Amount ± transfers', fmt(s.al)),
            L('Available now', fmt(s.av), 400, avc(s.av)),
            L('Requested', fmt(o.amt)),
            L('Already held', fmt(o.held)),
            L('Awaiting approval', fmt(o.over), 600),
            L('Available after approval', fmt(after), 600, avc(after)),
          ],
          info:
            after >= 0
              ? 'There is now enough budget to approve this without overspending'
              : o.wait
                ? 'Transfer requested. Waiting for it to be submitted and approved.'
                : '',
          cta: after >= 0 ? 'Approve ' + fmt(o.over) : 'Approve ' + fmt(-after) + ' over budget',
          off: false,
          ok: () =>
            fin('Approved ' + fmt(o.over) + ' over-budget request', {
              ledger: led({ b: o.b, y: o.y, t: 'RESERVE', amt: o.over, ref: o.id }),
              resv: up({ held: o.amt, over: 0, st: 'HELD', wait: false }),
              toast: o.id + ' approved, full ' + fmt(o.amt) + ' held',
            }),
          canAsk: after < 0 && !o.wait,
          ask: () => set({ ...close, resv: up({ wait: true }), toast: 'Accounting was asked to transfer into ' + nm(o.b) }),
          rejectCta: 'Reject and release the ' + fmt(o.held) + ' held',
          no: need(() =>
            fin('Rejected ' + fmt(o.over) + ' over-budget request', {
              ledger: led({ b: o.b, y: o.y, t: 'RELEASE', amt: o.held, ref: o.id }),
              resv: up({ held: 0, over: 0, st: 'RELEASED', wait: false }),
              toast: o.id + ' rejected',
            }),
          ),
        };
      } else {
        const f = this.bal(o.from, o.y),
          t = this.bal(o.to, o.y),
          up = (x) => S.transfers.map((r) => (r.id === o.id ? { ...r, st: x, dBy: me, dAt: NOW, dNote: note } : r)),
          short = f.av < o.amt;
        dr = {
          ...base,
          kind: 'Transfer',
          cls: 'blue',
          title: 'Transfer ' + fmt(o.amt) + ' THB',
          sub: o.id + ' · ' + coOf(o.from) + ' · ' + o.y,
          ref: o.reason,
          lines: [
            L(nm(o.from) + ' now', fmt(f.av)),
            L(nm(o.from) + ' after approval', fmt(f.av - o.amt) + ' (' + fmt(-o.amt) + ')', 600, DOWN),
            L(nm(o.to) + ' now', fmt(t.av), 400, avc(t.av)),
            L(nm(o.to) + ' after approval', fmt(t.av + o.amt) + ' (' + signed(o.amt) + ')', 600, UP),
          ],
          info: short ? 'The source no longer has enough available, so this cannot be approved' : '',
          cta: 'Approve transfer',
          off: short,
          canAsk: false,
          rejectCta: 'Reject',
          ok: () =>
            fin('Approved transfer of ' + fmt(o.amt), {
              ledger: led(
                { b: o.from, y: o.y, t: 'TRANSFER_OUT', amt: o.amt, ref: o.id },
                { b: o.to, y: o.y, t: 'TRANSFER_IN', amt: o.amt, ref: o.id },
              ),
              transfers: up('APPROVED'),
              toast: o.id + ' approved',
            }),
          no: need(() => fin('Rejected transfer of ' + fmt(o.amt), { transfers: up('REJECTED'), toast: o.id + ' rejected' })),
        };
      }
    }

    /* fiscal */
    const outs = (yy) => S.resv.filter((r) => r.y === yy && (r.st === 'HELD' || r.st === 'PENDING_APPROVAL')),
      out = outs(y),
      ys = S.years[y];
    const setYear = (v) => set({ years: { ...S.years, [y]: v }, confirm: false, ack: false, toast: y + ' is now ' + v });
    const heldSum = fmt(out.reduce((a, r) => a + r.held, 0));
    const fx = {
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
        rel: () =>
          set({
            ledger: led({ b: r.b, y: r.y, t: 'RELEASE', amt: r.held, ref: r.id }),
            resv: S.resv.map((x) => (x.id === r.id ? { ...x, held: 0, over: 0, st: 'RELEASED', wait: false } : x)),
            toast: r.id + ' released, ' + fmt(r.held) + ' returned to ' + nm(r.b),
          }),
      })),
    };

    /* try a budget */
    const uWho = role === 'owner' ? me : S.uWho || PEOPLE[0],
      uDemo = p.prefill === 'use';
    const uList = S.budgets.filter((b) => live(b, y) && canUse(uWho, b)).map((b) => ({ b, s: this.bal(b.id, y) }));
    const uPick = uList.find((x) => x.b.id === (S.uB ?? (uDemo ? 'bgt_m0a7x4jp' : ''))) || uList[0];
    const uAmt = S.uAmt ?? (uDemo ? 200000 : 0),
      uSys = S.uSys || 'Travel Request';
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
    const sR = S.resv.find((r) => r.id === S.sId && r.st === 'HELD'),
      sAmt = S.sAmt ?? (sR ? sR.held : 0),
      sBad = sR && sAmt > sR.held;
    const us = {
      who: uWho,
      pickWho: role === 'accounting',
      setWho: (e) => set({ uWho: e.target.value, uB: '', sId: '', toast: '' }),
      people: PEOPLE.map((n) => ({ n })),
      dept: PD[uWho],
      setY: (e) => set({ y: e.target.value, sId: '', toast: '' }),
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
          dup = S.resv.find((r) => r.sys === uSys && r.ref === ref);
        if (dup) return set({ toast: ref + ' was already sent as ' + dup.id + '. Nothing was reserved twice.' });
        const id = 'RSV-' + (Math.max(...S.resv.map((r) => +r.id.slice(4))) + 1),
          b = uPick.b.id;
        set({
          resv: [
            ...S.resv,
            {
              id,
              b,
              y,
              amt: uAmt,
              held: uHold,
              over: uOver,
              st: uOver ? 'PENDING_APPROVAL' : 'HELD',
              at: NOW.slice(0, 10),
              sys: uSys,
              ref,
              by: uWho,
            },
          ],
          ledger: led({ b, y, t: 'RESERVE', amt: uHold, ref: id, by: uSys }),
          uB: b,
          uAmt: 0,
          uRef: undefined,
          toast: uOver
            ? id + ' created: ' + fmt(uHold) + ' held, ' + fmt(uOver) + ' waiting for approval. View as Approver to decide it.'
            : id + ' created: ' + fmt(uHold) + ' held',
        });
      },
      rows: S.resv
        .filter((r) => r.by === uWho && r.y === y)
        .slice()
        .reverse()
        .map((r) => ({
          id: r.id,
          name: nm(r.b),
          ref: r.sys + ' ' + r.ref,
          amt: fmt(r.amt),
          held: r.st === 'SETTLED' || r.st === 'RELEASED' ? '–' : fmt(r.held),
          act: r.act != null ? fmt(r.act) : '–',
          st: r.st,
          cls: STC[r.st],
          canS: r.st === 'HELD' && yst !== 'CLOSED',
          canR: r.st === 'HELD' || r.st === 'PENDING_APPROVAL',
          bg: sR && sR.id === r.id ? '#E2ECF6' : '#FFFFFF',
          settle: () => set({ sId: r.id, sAmt: undefined, toast: '' }),
          rel: () =>
            set({
              ledger: led({ b: r.b, y: r.y, t: 'RELEASE', amt: r.held, ref: r.id, by: r.sys }),
              resv: S.resv.map((x) => (x.id === r.id ? { ...x, held: 0, over: 0, st: 'RELEASED', wait: false } : x)),
              sId: '',
              toast: r.id + ' released, ' + fmt(r.held) + ' returned to ' + nm(r.b),
            }),
        })),
      sOn: !!sR,
      sId: sR ? sR.id : '',
      sHeld: sR ? fmt(sR.held) : '',
      sAmt: inp(sAmt),
      setS: (e) => set({ sAmt: num(e.target.value) }),
      sOff: !sAmt || sBad,
      sClose: () => set({ sId: '' }),
      sMsg: !sR
        ? ''
        : sBad
          ? 'The actual is higher than the reserved amount. The rule for this case is not decided yet.'
          : sAmt
            ? fmt(sAmt) + ' consumed, ' + fmt(sR.held - sAmt) + ' returned to ' + nm(sR.b)
            : 'Enter the actual amount',
      sc: sBad ? '#A3231B' : '#44515B',
      sGo: () =>
        set({
          ledger: led(
            { b: sR.b, y: sR.y, t: 'CONSUME', amt: sAmt, ref: sR.id, by: 'ERP Adapter' },
            { b: sR.b, y: sR.y, t: 'RELEASE', amt: sR.held - sAmt, ref: sR.id, by: 'ERP Adapter' },
          ),
          resv: S.resv.map((x) => (x.id === sR.id ? { ...x, act: sAmt, st: 'SETTLED' } : x)),
          sId: '',
          toast: sR.id + ' settled at ' + fmt(sAmt) + (sR.held > sAmt ? ', ' + fmt(sR.held - sAmt) + ' released' : ''),
        }),
    };
    us.noRows = !us.rows.length;

    /* history */
    const hT = S.hTab || 'use',
      hq = (S.hq || '').trim().toLowerCase(),
      hy = S.hy || '',
      he = S.he || '',
      hco = S.hco || '',
      hf = S.hf || '',
      hto = S.hto || '',
      hn = S.hn || 15;
    const seen = (id) => !scoped || owns(byId(id)),
      inDates = (d) => (!hf || d.slice(0, 10) >= hf) && (!hto || d.slice(0, 10) <= hto),
      hit = (...a) => !hq || a.join(' ').toLowerCase().includes(hq);
    const EV = { RESERVE: 'Reserved', CONSUME: 'Used', RELEASE: 'Released' };
    const hUse = S.ledger
      .map((e, i) => ({ e, i, r: S.resv.find((x) => x.id === e.ref) }))
      .filter(
        ({ e, r }) =>
          r &&
          EV[e.t] &&
          seen(e.b) &&
          (!hco || coOf(e.b) === hco) &&
          (!hy || String(e.y) === hy) &&
          (!he || e.t === he) &&
          inDates(e.at) &&
          hit(e.ref, r.sys, r.ref, r.by, e.by, nm(e.b), coOf(e.b), glName(byId(e.b).gl)),
      )
      .sort((a, b) => (a.e.at === b.e.at ? b.i - a.i : a.e.at < b.e.at ? 1 : -1));
    const hTr = S.transfers
      .filter(
        (t) =>
          (seen(t.from) || seen(t.to)) &&
          (!hco || coOf(t.from) === hco) &&
          (!hy || String(t.y) === hy) &&
          (!he || t.st === he) &&
          inDates(t.at) &&
          hit(t.id, nm(t.from), coOf(t.from), nm(t.to), coOf(t.to), t.reason, t.by, t.dBy),
      )
      .slice()
      .sort((a, b) => (a.id < b.id ? 1 : -1));
    const hSum = (t) => fmt(hUse.reduce((a, x) => a + (x.e.t === t ? x.e.amt : 0), 0)),
      hLen = hT === 'use' ? hUse.length : hTr.length;
    const evh = (k) => (e) => set({ [k]: e.target.value, hn: 15 });
    const hi = {
      isUse: hT === 'use',
      isTr: hT === 'transfer',
      tabs: [
        ['use', 'Use'],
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
      filtered: !!(hq || hco || hy || he || hf || hto),
      clear: () => set({ hq: '', hco: '', hy: '', he: '', hf: '', hto: '', hn: 15 }),
      evs: (hT === 'use'
        ? Object.keys(EV).map((k) => [k, EV[k]])
        : [
            ['PENDING_APPROVAL', 'Pending approval'],
            ['APPROVED', 'Approved'],
            ['REJECTED', 'Rejected'],
          ]
      ).map(([v, t]) => ({ v, t })),
      evLabel: hT === 'use' ? 'Event' : 'Status',
      sums:
        hT === 'use'
          ? [
              ['Reserved', hSum('RESERVE')],
              ['Used', hSum('CONSUME')],
              ['Released', hSum('RELEASE')],
            ].map(([k, v]) => ({ k, v }))
          : [
              ['Approved', 'APPROVED'],
              ['Pending approval', 'PENDING_APPROVAL'],
              ['Rejected', 'REJECTED'],
            ].map(([k, st]) => ({ k, v: fmt(hTr.filter((t) => t.st === st).reduce((a, t) => a + t.amt, 0)) })),
      use:
        hT !== 'use'
          ? []
          : hUse
              .slice(0, hn)
              .map(({ e, r }) => ({
                at: e.at,
                ev: EV[e.t],
                cls: LTC[e.t],
                name: nm(e.b),
                co: coOf(e.b),
                y: String(e.y),
                id: e.ref,
                ref: r.sys + ' ' + r.ref,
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
          : hTr
              .slice(0, hn)
              .map((t) => ({
                id: t.id,
                at: t.at,
                outA: fmt(-t.amt),
                inA: signed(t.amt),
                outC: t.st === 'APPROVED' ? DOWN : FLAT,
                inC: t.st === 'APPROVED' ? UP : FLAT,
                moved: t.st === 'APPROVED',
                fromN: nm(t.from),
                fromC: coOf(t.from),
                toN: nm(t.to),
                toC: coOf(t.to),
                y: String(t.y),
                amt: fmt(t.amt),
                reason: t.reason,
                by: t.by,
                st: t.st,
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
    const unset = (yy) => S.budgets.filter((b) => live(b, yy) && !this.bal(b.id, yy).base);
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
          cur = this.bal(b.id, PT).base,
          d = dft[b.id] || {},
          act = cur ? 'set' : d.act || 'go';
        return { b, pv, cur, act, usedAmt: pv.res + pv.con, amt: cur || (act === 'go' ? (d.amt ?? pv.base) : 0) };
      })
      .sort((a, b) => (a.act === 'set') - (b.act === 'set'));
    const pIs = (a) => pAll.filter((r) => r.act === a),
      pGo = pIs('go'),
      pBad = pGo.filter((r) => !r.amt),
      pEnd = pIs('end'),
      pSkip = pIs('skip');
    const pSum = (f) => pAll.reduce((a, r) => a + f(r), 0),
      pPrev = pSum((r) => r.pv.base),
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
                    ? r.pv.base
                    : pMode === 'used'
                      ? r.usedAmt
                      : pMode === 'zero'
                        ? 0
                        : Math.round((r.pv.base * (1 + pctN / 100)) / 100) * 100,
              },
            ]),
          ),
        ),
      rows: pAll.map((r) => ({
        name: r.b.name,
        co: r.b.co,
        prev: r.pv.base ? fmt(r.pv.base) : '–',
        used: r.pv.al ? fmt(r.usedAmt) : '–',
        pct: r.pv.al ? r.pv.pct : '',
        isSet: r.act === 'set',
        isOpen: r.act !== 'set',
        isGo: r.act === 'go',
        notGo: r.act !== 'go',
        act: r.act,
        amt: r.act === 'go' ? inp(r.amt) : '',
        shown: r.act === 'set' ? fmt(r.cur) : '–',
        bc: r.act === 'go' && !r.amt ? '#A3231B' : '#A9B4BC',
        diff:
          r.act === 'end'
            ? 'Ends after ' + PV
            : r.act === 'skip'
              ? 'No amount in ' + PT
              : r.amt
                ? delta(r.amt, r.pv.base)
                : 'Enter an amount',
        dc: r.act === 'go' && !r.amt ? DOWN : r.amt ? chg(r.amt - r.pv.base) : FLAT,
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
        const ended = pEnd.map((r) => r.b.id);
        go('fiscal', {
          y: PT,
          years: { ...S.years, [PT]: S.years[PT] || 'OPEN' },
          ledger: led(...pGo.map((r) => ({ b: r.b.id, y: PT, t: 'ALLOCATE', amt: r.amt, ref: 'FY' + PT }))),
          budgets: S.budgets.map((b) => (ended.includes(b.id) ? { ...b, last: PV } : b)),
          prep: { ...drafts, [PT]: {} },
          prepY: undefined,
          toast: PT + ' is ready: ' + cnt(pGo.length) + ' set' + (ended.length ? ', ' + ended.length + ' ending after ' + PV : ''),
        });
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
    const upP = (o) => set({ plans: S.plans.map((x) => (x.id === PL.id ? { ...x, ...o } : x)), plErr: '', confirm: false, toast: '' }),
      upL = (lid, o) => upP({ lines: PL.lines.map((l) => (l.id === lid ? { ...l, ...o } : l)) });
    const real = (id) => S.budgets.find((b) => b.id === id),
      openPl = (yy) =>
        S.plans
          .filter((x) => x.y === yy && x.st !== 'APPROVED')
          .flatMap((x) => x.lines.map((l) => l.b))
          .filter(Boolean);
    const plTot = (x, f) => x.lines.reduce((a, l) => a + (f(l) || 0), 0),
      cats = (S.adefs.find((d) => d.k === 'category') || { opts: [] }).opts;
    /* starting a plan */
    const nY = Number(S.npY ?? (future.includes(2027) ? 2027 : future[0])),
      nM = S.npM || 'last',
      nA = S.npA || 'same',
      nP = S.npP ?? '5',
      nBad = nM === 'last' && nA === 'pct' && (nP.trim() === '' || !isFinite(Number(nP)) || Number(nP) < -100);
    const mineB = S.budgets.filter(
        (b) => b.co === npCo && av(b, 'department') === MGR.dept && live(b, nY) && this.bal(b.id, nY - 1).base > 0,
      ),
      nCopy = mineB.filter((b) => !this.bal(b.id, nY).base && !openPl(nY).includes(b.id)),
      nLeft = mineB.length - nCopy.length;
    const start = (b, yy, how) => {
      const v = this.bal(b.id, yy - 1);
      return how === 'used' ? v.res + v.con : how === 'pct' ? Math.round((v.base * (1 + Number(nP) / 100)) / 100) * 100 : v.base;
    };
    const lineOf = (l) => {
      const b = l.b ? real(l.b) : null,
        v = l.b ? this.bal(l.b, PL.y - 1) : null,
        c = l.b ? this.bal(l.b, PL.y) : null;
      return { l, b, prev: v ? v.base : 0, used: v ? v.res + v.con : 0, cur: c ? c.base : 0, curUsed: c ? c.res + c.con - c.tr : 0 };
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
      return lDup(l) ? PL.co + ' already has a budget with this name' : !l.gl ? 'Choose the G/L account' : '';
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
        const id = 'PLN-' + String(Math.max(0, ...S.plans.map((x) => +x.id.slice(4))) + 1).padStart(3, '0');
        go('plan', {
          plId: id,
          plans: [
            ...S.plans,
            {
              id,
              y: nY,
              co: npCo,
              dept: MGR.dept,
              by: me,
              st: 'DRAFT',
              at: '',
              lines:
                nM === 'blank'
                  ? [{ id: 1, name: '', cat: '', cost: 'OPEX', amt: 0, reason: '' }]
                  : nCopy.map((b, i) => ({ id: i + 1, b: b.id, amt: start(b, nY, nA), reason: '' })),
            },
          ],
        });
      },
      back: () => go('plan', { plId: '' }),
      id: PL ? PL.id : '',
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
          cost: b ? av(b, 'costType') : l.cost,
          cc: (b ? [av(b, 'category'), av(b, 'costType')] : [l.cat, l.cost]).filter(Boolean).join(' · ') || 'Not set',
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
          gl: b ? 'G/L ' + glName(b.gl) : '',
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
      cats: cats.map((o) => ({ o })),
      noLines: !!PL && !PL.lines.length,
      addNew: () =>
        upP({
          lines: [...PL.lines, { id: Math.max(0, ...PL.lines.map((l) => l.id)) + 1, name: '', cat: '', cost: 'OPEX', amt: 0, reason: '' }],
        }),
      more: !PL
        ? []
        : S.budgets
            .filter((b) => b.co === PL.co && av(b, 'department') === PL.dept && live(b, PL.y) && !openPl(PL.y).includes(b.id))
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
                amt: this.bal(b.id, PL.y).base || this.bal(b.id, PL.y - 1).base,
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
        go('plan', {
          plId: '',
          plTry: false,
          plans: S.plans.map((x) =>
            x.id === PL.id
              ? {
                  ...x,
                  st: 'SUBMITTED',
                  at: NOW.slice(0, 10),
                  note: '',
                  dBy: '',
                  dAt: '',
                  lines: x.lines.map(({ ok, appr, ...l }) => l),
                  vers: addVer(
                    x,
                    x.lines.map(({ ok, appr, ...l }) => l),
                    me,
                  ),
                }
              : x,
          ),
          toast: PL.id + ' v' + ((PL.vers || []).length + 1) + ' sent to Accounting: ' + items(LN.length) + ', ' + fmt(reqT) + ' THB',
        });
      },
      del: () => go('plan', { plId: '', plans: S.plans.filter((x) => x.id !== PL.id), toast: PL.id + ' deleted' }),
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
        go('plan', {
          plId: '',
          plTry: false,
          plans: S.plans.map((x) =>
            x.id === PL.id
              ? { ...x, st: 'RETURNED', note: n, dBy: me, dAt: NOW, vers: endVer(x, { st: 'RETURNED', dBy: me, dAt: NOW, note: n }) }
              : x,
          ),
          toast: PL.id + ' returned to ' + PL.by,
        });
      },
      approve: () => {
        if (plBad) return set({ plTry: true, plErr: items(plBad) + ' to fix before approving', confirm: false });
        if (rejN && !(S.plNote || '').trim()) return set({ plErr: 'Write a comment to explain the rejected items', confirm: false });
        if (!S.confirm) return set({ confirm: true, plErr: '' });
        const made = [],
          ents = [],
          lines = LN.map(({ l, b, cur }) => {
            if (!okL(l)) return { ...l, ok: false };
            let id = l.b;
            if (!b) {
              id = newId();
              made.push({
                id,
                co: PL.co,
                name: l.name.trim(),
                gl: l.gl,
                owners: [{ t: 'department', n: dn(PL.dept, PL.co) }],
                attrs: defs(PL.dept, l.cat, l.cost, ''),
              });
            }
            ents.push({ b: id, y: PL.y, t: cur ? 'ADJUST' : 'ALLOCATE', amt: apA(l) - cur, ref: PL.id });
            return { ...l, b: id, ok: true, appr: apA(l), wasNew: !b };
          });
        go('plan', {
          plId: '',
          plTry: false,
          budgets: [...S.budgets, ...made],
          ledger: led(...ents),
          years: { ...S.years, [PL.y]: S.years[PL.y] || 'OPEN' },
          plans: S.plans.map((x) =>
            x.id === PL.id
              ? {
                  ...x,
                  lines,
                  st: 'APPROVED',
                  note: (S.plNote || '').trim(),
                  dBy: me,
                  dAt: NOW,
                  vers: endVer(x, { st: 'APPROVED', dBy: me, dAt: NOW, note: (S.plNote || '').trim() }),
                }
              : x,
          ),
          toast:
            PL.id +
            ' approved: ' +
            made.length +
            ' created, ' +
            (ents.length - made.length) +
            ' existing updated, ' +
            fmt(apT) +
            ' THB for ' +
            PL.y,
        });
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
    const adPut = (o) => set({ adjs: S.adjs.map((x) => (x.id === AJ.id ? { ...x, ...o } : x)), adErr: '', confirm: false, toast: '' }),
      adEnd = (id, o, toast) => go('adjust', { adId: '', adjs: S.adjs.map((x) => (x.id === id ? { ...x, ...o } : x)), toast });
    const adOne = (n) => n + (n === 1 ? ' budget' : ' budgets'),
      adDelta = (l, yy) => l.done ?? l.amt - (l.from ?? this.bal(l.b, yy).al);
    const adRows = !AJ
      ? []
      : (adMode === 'edit'
          ? S.budgets.filter((b) => b.co === AJ.co && av(b, 'department') === AJ.dept && live(b, AJ.y) && this.bal(b.id, AJ.y).base > 0)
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
            req = l && adMode !== 'edit' ? l.amt - l.from : 0,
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
        const id = 'ADJ-' + String(Math.max(0, ...S.adjs.map((x) => +x.id.slice(4))) + 1).padStart(3, '0');
        go('adjust', {
          adId: id,
          adjs: [...S.adjs, { id, y: Number(S.adY ?? 2026), co: adCo, dept: MGR.dept, by: me, st: 'DRAFT', at: '', reason: '', lines: [] }],
        });
      },
      rows: adAll
        .slice()
        .sort((a, b) => (a.id < b.id ? 1 : -1))
        .map((x) => {
          const n = x.lines.reduce((a, l) => a + (x.st === 'APPROVED' ? l.done || 0 : adDelta(l, x.y)), 0);
          return {
            id: x.id,
            ver: vName(x),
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
            (k) => k.amt - k.from,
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
        const sent = adCh.map((r) => ({ b: r.b.id, from: r.v.al, amt: r.l.amt, note: r.l.note }));
        adEnd(
          AJ.id,
          { st: 'SUBMITTED', at: NOW.slice(0, 10), dBy: '', dAt: '', dNote: '', lines: sent, vers: addVer(AJ, sent, me, AJ.reason) },
          AJ.id +
            ' v' +
            ((AJ.vers || []).length + 1) +
            ' sent to Accounting: ' +
            adOne(adCh.length) +
            ', net ' +
            signed(adUp + adDn) +
            ' THB',
        );
      },
      del: () => go('adjust', { adId: '', adjs: S.adjs.filter((x) => x.id !== AJ.id), toast: AJ.id + ' deleted' }),
      note: S.adNote || '',
      setNote: ev('adNote'),
      noOk: !AJ || adRej === adRows.length || S.years[AJ.y] !== 'OPEN',
      confirm: !!S.confirm && adMode === 'review',
      cancel: () => set({ confirm: false }),
      cta: S.confirm ? 'Confirm and apply ' + adOne(adCh.length) : 'Approve and apply',
      ret: () => {
        const n = (S.adNote || '').trim();
        if (!n) return set({ adErr: 'Write what the manager should change' });
        adEnd(
          AJ.id,
          {
            st: 'RETURNED',
            dBy: me,
            dAt: NOW,
            dNote: n,
            vers: endVer(AJ, { st: 'RETURNED', dBy: me, dAt: NOW, note: n }),
            lines: AJ.lines.map((l) => ({ b: l.b, amt: l.amt, note: l.note })),
          },
          AJ.id + ' returned to ' + AJ.by,
        );
      },
      approve: () => {
        if (adBad) return set({ adErr: adOne(adBad) + ' to fix before applying', confirm: false });
        if (adRej && !(S.adNote || '').trim()) return set({ adErr: 'Write a comment to explain the rejected budgets', confirm: false });
        if (!S.confirm) return set({ confirm: true, adErr: '' });
        go('adjust', {
          adId: '',
          ledger: led(...adCh.map((r) => ({ b: r.b.id, y: AJ.y, t: 'ADJUST', amt: r.d, ref: AJ.id }))),
          adjs: S.adjs.map((x) =>
            x.id === AJ.id
              ? {
                  ...x,
                  st: 'APPROVED',
                  dBy: me,
                  dAt: NOW,
                  dNote: (S.adNote || '').trim(),
                  vers: endVer(x, { st: 'APPROVED', dBy: me, dAt: NOW, note: (S.adNote || '').trim() }),
                  lines: adRows.map((r) => ({ ...r.l, ok: r.ok, done: r.d })),
                }
              : x,
          ),
          toast: AJ.id + ' applied: ' + adOne(adCh.length) + ' changed, net ' + signed(adUp + adDn) + ' THB',
        });
      },
    };

    /* versions of a plan or an adjustment */
    const VO = PL || AJ,
      vIsPlan = !!PL,
      vEdit = !!VO && (plMode === 'edit' || adMode === 'edit'),
      vers = VO ? VO.vers || [] : [];
    const vAll = [
      ...vers.map((v) => ({ key: String(v.n), t: 'v' + v.n, lines: v.lines, reason: v.reason })),
      ...(vEdit && vers.length ? [{ key: 'draft', t: 'Current draft', lines: VO.lines, reason: VO.reason || '' }] : []),
    ];
    const vR = vAll.find((v) => v.key === S.vcR) || vAll[vAll.length - 1],
      vL = vAll.find((v) => v.key === S.vcL && v !== vR) || vAll[Math.max(0, vAll.indexOf(vR) - 1)];
    const vVal = (l) => (vIsPlan ? l.amt : l.amt - (l.from ?? this.bal(l.b, VO.y).al)),
      vShow = vIsPlan ? fmt : signed,
      vKey = (l) => (vIsPlan ? l.id : l.b),
      vLabel = (l) => (l.b && !l.wasNew ? (real(l.b) || {}).name : l.name) || 'Unnamed budget';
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
                    ['cost', 'Cost type'],
                    ['reason', 'Reason'],
                    ['note', 'Note'],
                  ]
                    .filter(([f]) => (a[f] || '') !== (b[f] || '') && !(f === 'name' && a.b !== b.b))
                    .map(([f, n]) => n + ': ' + (a[f] || 'empty') + ' → ' + (b[f] || 'empty'))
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
      totLabel: vIsPlan ? 'Requested' : 'Net change',
      canCmp: vAll.length > 1,
      rows: vers
        .slice()
        .reverse()
        .map((v) => ({
          v: 'v' + v.n,
          at: v.at,
          by: v.by,
          n: String(v.lines.length),
          tot: vShow(v.lines.reduce((a, l) => a + vVal(l), 0)),
          st: v.st,
          cls: PST[v.st],
          out: v.dBy ? 'by ' + v.dBy + ', ' + v.dAt : 'Waiting for Accounting',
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
      reason: vL && vR && !vIsPlan && vL.reason !== vR.reason ? 'Reason: ' + (vL.reason || 'empty') + ' → ' + (vR.reason || 'empty') : '',
      canRestore: vRestorable,
      ask: vRestorable && !!S.vcAsk,
      askNo: () => set({ vcAsk: false }),
      restoreCta: !vRestorable ? '' : S.vcAsk ? 'Yes, replace my draft with ' + vL.t : 'Restore ' + vL.t,
      restore: () => {
        if (!S.vcAsk) return set({ vcAsk: true });
        const back = {
            lines: vL.lines.map(({ from, ok, appr, done, ...l }) => (vIsPlan ? l : { ...l, amt: this.bal(l.b, VO.y).al + (l.amt - from) })),
            ...(vIsPlan ? {} : { reason: vL.reason }),
          },
          f = (x) => (x.id === VO.id ? { ...x, ...back } : x);
        set({
          ...(vIsPlan ? { plans: S.plans.map(f) } : { adjs: S.adjs.map(f) }),
          vcAsk: false,
          vcL: '',
          vcR: '',
          toast: VO.id + ': draft replaced with ' + vL.t,
        });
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
      rm: () => set({ adefs: S.adefs.filter((d) => d.k !== atK), atK: 'category', atD: null, atErr: '', toast: atK + ' removed' }),
      save: () => {
        const k = D.k.trim();
        if (!/^[A-Za-z][A-Za-z0-9_]*$/.test(k)) return set({ atErr: 'Name: start with a letter, then letters, numbers or underscores' });
        if (S.adefs.some((d) => d !== atO && d.k.toLowerCase() === k.toLowerCase()))
          return set({ atErr: 'An attribute with this name already exists' });
        if (D.type === 'list' && !D.opts.length) return set({ atErr: 'Add at least one option' });
        const nd = { ...D, k, opts: D.type === 'list' ? D.opts : [] };
        set({
          adefs: atO ? S.adefs.map((d) => (d === atO ? nd : d)) : [...S.adefs, nd],
          atK: k,
          atD: null,
          atN: '',
          atErr: '',
          toast: k + ' saved. It now appears on the budget form.',
        });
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
      }[role],
      pl,
      nav,
      y: String(y),
      yearStatus: ys,
      yearCls: STC[ys],
      yearLocked: locked,
      can: { acc: role === 'accounting' },
      is: {
        list: scr === 'list',
        detail: scr === 'detail',
        form: scr === 'form',
        transfer: scr === 'transfer',
        approval: scr === 'approval',
        fiscal: scr === 'fiscal',
        attributes: scr === 'attributes',
        prep: scr === 'prep',
        use: scr === 'use',
        history: scr === 'history',
        plan: scr === 'plan',
        adjust: scr === 'adjust',
      },
      ad,
      vc,
      at,
      pr,
      us,
      hi,
      yrs: allY.map((n) => ({ y: String(n) })),
      openYrs: allY.filter((n) => S.years[n] === 'OPEN').map((n) => ({ y: String(n) })),
      showEnded: !!S.showEnded,
      setShowEnded: (e) => set({ showEnded: e.target.checked }),
      hasEnded: S.budgets.some((b) => b.last && allY.some((n) => n > b.last && S.years[n] === 'OPEN')),
      setRole: (e) => {
        const r = e.target.value;
        go(r === 'approver' ? 'approval' : r.startsWith('manager') ? 'plan' : 'list', { role: r, tf: null, plId: '', adId: '' });
      },
      setY: (e) => set({ y: e.target.value, aAmt: null, confirm: false, ack: false }),
      toast: S.toast || '',
      clearToast: () => set({ toast: '' }),
      goList: () => go('list'),
      q: S.q || '',
      setQ: ev('q'),
      dept,
      setDept: ev('dept'),
      cost: S.cost || '',
      setCost: ev('cost'),
      ly,
      setLy: ev('ly'),
      lsrc,
      setLsrc: ev('lsrc'),
      srcs: SRC.map((v) => ({ v })),
      cos: COS.map((v) => ({ v })),
      lco,
      setLco: (e) => set({ lco: e.target.value, dept: '' }),
      depts: (lco ? DEPTS[lco] : [...new Set(COS.flatMap((c) => DEPTS[c]))]).map((v) => ({ v })),
      expandAll: () => set({ xp: {}, xpAll: true }),
      collapseAll: () => set({ xp: {}, xpAll: false }),
      rows,
      noRows: !rows.length,
      clearFilter: () => set({ q: '', dept: '', cost: '', ly: '', lsrc: '', lco: '' }),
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
          set({
            budgets: S.budgets.map((b) => (b.id === B.id ? { ...b, last: b.last ? null : 2026 } : b)),
            toast: B.last ? B.name + ' continues again' : B.name + ' will end after 2026',
          }),
        isAcc: role === 'accounting',
        used: isUsed(B.id),
        lockNote: role === 'accounting' && isUsed(B.id),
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
          go('form', { fErr: {}, form: { editing: B.id, name: B.name, co: B.co, id: B.id, gl: B.gl, owners: B.owners, attrs: B.attrs } }),
        alloc: () => set({ aOpen: !S.aOpen, aAmt: null, aReason: '', toast: '' }),
        amtOpen: !!S.aOpen && role === 'accounting',
        amtOff: locked || !live(B, y),
        transfer: () => go('transfer', { tf: { y, from: '', to: B.id, amt: bs.pend, reason: '' } }),
      },
      tabs: [
        ['overview', 'Overview by year'],
        ['ledger', 'Ledger'],
        ['reservations', 'Reservations'],
        ['info', 'Owners & attributes'],
      ].map(([k, label]) => ({
        label,
        on: tabK === k,
        w: tabK === k ? 600 : 400,
        sh: tabK === k ? 'inset 0 -3px 0 #1E4B7A' : 'none',
        go: () => set({ tab: k }),
      })),
      tab: { overview: tabK === 'overview', ledger: tabK === 'ledger', reservations: tabK === 'reservations', info: tabK === 'info' },
      tabEmpty: (tabK === 'ledger' && !ledger.length) || (tabK === 'reservations' && !resv.length),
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
        name: F.name,
        id: F.id,
        locked: !!F.editing,
        isNew: !F.editing,
        setName: (e) => sf({ name: e.target.value }),
        src: fSrc,
        setSrc: (e) => sf({ src: e.target.value, gl: '' }),
        co: F.co,
        eCo: fe.co || '',
        setCo: (e) => {
          const c = e.target.value;
          sf({
            co: c,
            src: '',
            gl: '',
            attrs: F.attrs.map((a) => (a.k === 'department' && !(DEPTS[c] || []).includes(a.v) ? { ...a, v: '' } : a)),
          });
        },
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
        ownHint:
          ot === 'person'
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
          opts: (d.k === 'department' ? DEPTS[F.co] || [] : d.opts).map((o) => ({ o })),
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
        now: as.base ? fmt(as.base) : 'Not set',
        diff: signed(aDiff),
        dc: chg(aDiff),
        used: fmt(used),
        after: fmt(aAfter),
        reason: S.aReason || '',
        setReason: ev('aReason'),
        err: aErr,
        off: !!aErr || !aDiff,
        type: as.base ? 'ADJUST' : 'ALLOCATE',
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
          const id = 'TRF-0' + (12 + S.transfers.length);
          set({
            transfers: [
              { id, from: T.from, to: T.to, y: ty, amt: T.amt, reason: T.reason, by: me, at: NOW.slice(0, 10), st: 'PENDING_APPROVAL' },
              ...S.transfers,
            ],
            tf: { y: ty, co: tCo, from: '', to: '', amt: 0, reason: '' },
            toast: id + ' sent for approval. The money moves once it is approved.',
          });
        },
      },
      transfers: tShow.map((t) => ({
        ...t,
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
        .map(({ type, o }) => ({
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
        })),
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
