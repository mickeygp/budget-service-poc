import { expect, test } from 'bun:test';
import { followUps, margin, parseSigned, projectErrors, projectTotals, targetOf } from '../../src/project.js';

const L = [
  { id: 1, act: 'NEW', name: 'A', amt: 500000 },
  { id: 2, act: 'CHANGE', b: 'x', amt: 200000 },
  { id: 3, act: 'CHANGE', b: 'y', amt: -30000 },
  { id: 4, act: 'TRANSFER', from: 'z', b: 'w', amt: 100000 },
  { id: 5, act: 'USE', b: 'v', amt: 150000 },
];

test('a minus survives typing and pasting', () => {
  expect(['-', '-50000', '−50,000', '50,000', '', '+7'].map(parseSigned)).toEqual([0, -50000, -50000, 50000, 0, 7]);
});

test('totals count every baht once', () => {
  expect(projectTotals(L)).toEqual({ fresh: 700000, moved: 100000, have: 150000, uses: 950000, reduced: 30000 });
});

test('margin needs both numbers and may be negative', () => {
  expect([margin({ proj: 3, cost: 2 }), margin({ proj: 0, cost: 2 }), margin({ proj: 3 }), margin({})]).toEqual([1, -2, null, null]);
});

test('the target follows the action and the yearly amount', () => {
  const inPlan = (id) => id === 'x';
  expect(L.map((l) => targetOf(l, inPlan))).toEqual(['Plan', 'Plan', 'Adjust', 'Transfer', '']);
});

test('errors match the database rules', () => {
  const ctx = { balance: () => ({ al: 100, av: 100 }), inPlan: () => false, taken: (n) => n === 'Taken', yearExists: true };
  const at = (lines, c = {}) => projectErrors({ title: 'T', desc: 'D' }, lines, { ...ctx, ...c }).lines;
  expect(projectErrors({ title: ' ', desc: '', start: '2026-02-02', end: '2026-02-01' }, [], ctx)).toMatchObject({
    title: 'Enter a title',
    desc: 'Describe why this project is needed',
    dates: 'The end date is before the start date',
    ok: false,
  });
  expect(at([{ id: 1, act: 'NEW', name: '', amt: 1 }])).toEqual(['Enter a name']);
  expect(at([{ id: 1, act: 'NEW', name: 'Taken', amt: 1 }])).toEqual(['This name is already used in the company']);
  expect(at([{ id: 1, act: 'CHANGE', b: '', amt: 1 }])).toEqual(['Select a budget']);
  expect(at([{ id: 1, act: 'TRANSFER', from: '', b: 'x', amt: 1 }])).toEqual(['Select a source budget']);
  expect(at([{ id: 1, act: 'USE', b: 'x', amt: 0 }])).toEqual(['Enter an amount']);
  expect(
    at([
      { id: 1, act: 'TRANSFER', from: 'x', b: 'y', amt: 60 },
      { id: 2, act: 'TRANSFER', from: 'x', b: 'z', amt: 60 },
    ]),
  ).toEqual(['The source does not have enough available', 'The source does not have enough available']);
  expect(
    at([
      { id: 1, act: 'CHANGE', b: 'x', amt: 5 },
      { id: 2, act: 'TRANSFER', from: 'x', b: 'y', amt: 5 },
    ])[1],
  ).toBe('A budget cannot give and receive money in the same project');
  expect(at([{ id: 1, act: 'USE', b: 'x', amt: 5 }], { yearExists: false })).toEqual(['Only new money can be requested for this year']);
  expect(at([{ id: 1, act: 'USE', b: 'x', amt: 500 }])).toEqual(['']);
});

test('follow-ups show what was asked and what it is now', () => {
  const project = { id: 'PRJ-1', vers: [{ lines: L }] };
  const state = {
    budgets: [
      { id: 'x', name: 'X' },
      { id: 'y', name: 'Y' },
      { id: 'w', name: 'W' },
    ],
    plans: [
      { id: 'PLN-1', prj: 'PRJ-1', st: 'APPROVED', lines: [{ id: 1, name: 'A', amt: 500000, appr: 450000, ok: true }] },
      { id: 'PLN-2', lines: [] },
    ],
    adjs: [
      {
        id: 'ADJ-1',
        prj: 'PRJ-1',
        st: 'SUBMITTED',
        lines: [
          { b: 'x', from: 1000, amt: 201000 },
          { b: 'y', from: 50000, amt: 20000 },
        ],
      },
    ],
    transfers: [{ id: 'TRF-1', prj: 'PRJ-1', st: 'REJECTED', to: 'w', amt: 100000 }],
  };
  expect(followUps(state, project).map((f) => [f.id, f.kind, f.asked, f.now])).toEqual([
    ['PLN-1', 'Plan', 500000, 450000],
    ['ADJ-1', 'Adjust', 170000, 170000],
    ['TRF-1', 'Transfer', 100000, 0],
  ]);
});

test('every common way to write a negative amount is a reduction', () => {
  expect(['(50,000)', '–50,000', '50,000-', '+-50,000', ' ( 50,000 ) '].map(parseSigned)).toEqual(Array(5).fill(-50000));
});
