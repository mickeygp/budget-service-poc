// Excel file of one day in Budget Summary: the budgets, the log up to that day, and what the file covers.

const head = (names) => names.map((value) => ({ value, fontWeight: 'bold', backgroundColor: '#E1E9ED' }));
const money = (value) => ({ value, type: Number, format: '#,##0.00;[Red]-#,##0.00' });
// Excel has no time zones, so the Thai clock time is written as it is.
const time = (at) => ({ value: new Date(at.replace(' ', 'T') + ':00Z'), type: Date, format: 'yyyy-mm-dd hh:mm' });
const cols = (...widths) => widths.map((width) => ({ width }));

// d: {year, status, day, now, viewer, only, past, budgets, log}
export function summarySheets(d) {
  const sum = (k) => money(d.budgets.reduce((a, b) => a + b[k], 0));
  return [
    {
      sheet: 'Budgets',
      stickyRowsCount: 1,
      columns: cols(16, 28, 11, 13, 11, 13, 26, 16, 11, 36, 16, 16, 16, 16, 18, 9),
      data: [
        head([
          'Budget ID',
          'Budget',
          'Type',
          'Company',
          'G/L source',
          'G/L account',
          'G/L account name',
          'Category',
          'Cost type',
          'Owners',
          'Amount',
          'Reserved',
          'Consumed',
          'Available',
          'Pending approval',
          'Usage',
        ]),
        ...d.budgets.map((b) => [
          ...[b.id, b.name, b.type, b.co, b.src, b.code, b.gl, b.category, b.costType, b.owners].map((value) =>
            value ? { value, type: String } : null,
          ),
          money(b.al),
          money(b.res),
          money(b.con),
          money(b.av),
          // Not known for a day in the past.
          d.past ? null : money(b.pend),
          b.al ? { value: (b.res + b.con) / b.al, type: Number, format: '0%' } : null,
        ]),
      ],
    },
    {
      sheet: 'Log',
      stickyRowsCount: 1,
      columns: cols(17, 16, 16, 28, 13, 14, 18, 14, 18, 24, 20, 32, 16, 20, 14),
      data: [
        head([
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
        ]),
        ...d.log.map((e) => [
          time(e.at),
          ...[e.ev, e.bid, e.name, e.co, e.id, e.type, e.prov, e.pid, e.by, e.via, e.note].map((value) =>
            value ? { value, type: String } : null,
          ),
          money(e.amount),
          money(e.effect),
          e.hot ? 'Yes' : null,
        ]),
      ],
    },
    {
      sheet: 'About',
      columns: cols(24, 80),
      data: [
        ['Budget year', d.year],
        ['Year status now', d.status],
        ['End of day', d.day],
        ['Exported on', d.now],
        ['Viewed as', d.viewer],
        ['Log covers', d.only || 'All budgets in this file'],
        ['Currency', 'THB'],
        ['Total amount', sum('al')],
        ['Total reserved', sum('res')],
        ['Total consumed', sum('con')],
        ['Total available', sum('av')],
        [
          'Note',
          'Names, owners, attributes and G/L accounts are the current ones.' +
            (d.past ? ' Pending approval is not known for past days.' : ''),
        ],
      ].map(([k, v]) => [{ value: k, fontWeight: 'bold' }, typeof v === 'object' ? v : { value: v, align: 'left' }]),
    },
  ];
}

export const summaryFile = (d) => `budget-summary-${d.year}-at-${d.day}.xlsx`;

// The library is loaded only when someone exports.
export async function downloadSummary(d) {
  const { default: write } = await import('write-excel-file/browser');
  await write(summarySheets(d)).toFile(summaryFile(d));
}
