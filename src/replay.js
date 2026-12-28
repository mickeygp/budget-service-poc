// Budget Summary: what one budget year looked like at the end of a day. Days are 'YYYY-MM-DD' in Thai time,
// the same time zone as the "at" of a ledger entry in the snapshot.

const DAY = 86400000;
const ms = (day) => Date.parse(day + 'T00:00:00Z');
const max = (a, b) => (a > b ? a : b),
  min = (a, b) => (a < b ? a : b);

export const dayOf = (e) => e.at.slice(0, 10);
export const addDays = (day, n) => new Date(ms(day) + n * DAY).toISOString().slice(0, 10);
export const daysBetween = (a, b) => Math.round((ms(b) - ms(a)) / DAY);
export const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok' }).format(new Date());

// A budget year starts before 1 January when its amounts were set earlier, and stays open after
// 31 December while actuals still arrive. Every entry of the year is always inside the range.
export function replayRange(entries, year, status, now) {
  const days = entries.map(dayOf).sort(),
    first = days[0] || now,
    last = days.at(-1) || now;
  const end = max(last, status === 'CLOSED' ? min(now, year + '-12-31') : now);
  return { start: min(min(first, year + '-01-01'), end), end };
}

export const upTo = (entries, day) => entries.filter((e) => dayOf(e) <= day);
export const eventDays = (entries) => [...new Set(entries.map(dayOf))].sort();
