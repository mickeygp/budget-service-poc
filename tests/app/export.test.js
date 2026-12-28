import { expect, test } from 'bun:test';
import write from 'write-excel-file/node';
import { summaryFile, summarySheets } from '../../src/export.js';

const d = {
  year: 2026,
  status: 'OPEN',
  day: '2026-08-28',
  now: '2026-12-28',
  viewer: 'Natcha Srisuk',
  only: '',
  past: true,
  budgets: [
    {
      id: 'b1',
      name: '=1+1',
      type: 'Standard',
      co: 'Company A',
      src: 'Peak',
      code: '0400',
      gl: 'Freight',
      category: '',
      costType: 'OPEX',
      owners: 'MKT',
      al: 100,
      res: 20,
      con: 30,
      av: 50,
      pend: 0,
    },
    {
      id: 'b2',
      name: 'Two',
      type: 'Pool',
      co: 'Company A',
      src: '',
      code: '',
      gl: '',
      category: '',
      costType: '',
      owners: 'IT',
      al: 0,
      res: 0,
      con: 0,
      av: 0,
      pend: 0,
    },
  ],
  log: [
    {
      at: '2026-08-28 16:05',
      ev: 'Reserved',
      bid: 'b1',
      name: '=1+1',
      co: 'Company A',
      id: 'RSV-1',
      type: 'Purchase Request',
      prov: 'ProcureApp',
      pid: 'pr_1',
      note: '=1+1',
      by: 'A',
      via: '',
      amount: 20,
      effect: -20,
      hot: true,
    },
  ],
};
const cells = (row) => row.map((c) => (c && typeof c === 'object' ? c.value : c));

test('the export has numbers, text codes and clock times', async () => {
  const [budgets, log, about] = summarySheets(d);
  expect(cells(budgets.data[1])).toEqual([
    'b1',
    '=1+1',
    'Standard',
    'Company A',
    'Peak',
    '0400',
    'Freight',
    null,
    'OPEX',
    'MKT',
    100,
    20,
    30,
    50,
    null,
    0.5,
  ]);
  expect(budgets.data[1][1].type).toBe(String); // never a formula
  expect(cells(budgets.data[2]).slice(2, 7)).toEqual(['Pool', 'Company A', null, null, null]);
  expect(budgets.data[2].at(-1)).toBeNull(); // no amount, no percentage
  expect(log.data[1][0].value.toISOString()).toBe('2026-08-28T16:05:00.000Z');
  expect(cells(log.data[0])).toEqual([
    'Date',
    'Event',
    'Budget ID',
    'Budget',
    'Company',
    'Request ID',
    'Type',
    'Provider',
    'Provider ID',
    'By',
    'Via',
    'Note',
    'Amount',
    'Effect on available',
    'On this day',
  ]);
  expect(cells(log.data[1]).slice(5, 9)).toEqual(['RSV-1', 'Purchase Request', 'ProcureApp', 'pr_1']);
  expect(log.data[1][11]).toEqual({ value: '=1+1', type: String }); // never a formula
  expect(cells(log.data[1]).slice(-3)).toEqual([20, -20, 'Yes']);
  expect(Object.fromEntries(about.data.map(cells))).toMatchObject({ 'End of day': '2026-08-28', 'Total available': 50 });
  for (const s of [budgets, log]) for (const row of s.data) expect(row.length).toBe(s.columns.length);
  expect(summaryFile(d)).toBe('budget-summary-2026-at-2026-08-28.xlsx');
  expect((await write(summarySheets(d)).toBuffer()).subarray(0, 2).toString()).toBe('PK');
});

test('pending approval is exported only for the last day', () => {
  expect(summarySheets({ ...d, past: false })[0].data[1][14].value).toBe(0);
});
