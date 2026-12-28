import React from 'react';
import BudgetTable from './BudgetTable.jsx';

// The browser keeps the thumb inside the track, so marks move in from both ends by half a thumb.
const pos = (f) => `calc(${f * 100}% + ${(0.5 - f) * 20}px)`;
const small = { fontSize: '12.5px', color: '#44515B' };

function DateField({ id, f }) {
  return (
    <input
      id={id}
      className="f"
      type="date"
      min={f.min}
      max={f.max}
      value={f.value}
      disabled={f.disabled}
      onChange={f.change}
      onBlur={f.done}
      aria-describedby="sdate-err"
      style={{ width: '142px' }}
    />
  );
}

// Budget Summary: drag through the days of one budget year. Read only.
export default function Summary({ s }) {
  if (s.none)
    return (
      <>
        <h1 style={{ margin: '0', fontSize: '26px', fontWeight: '600' }}>Budget Summary</h1>
        <div style={{ padding: '24px', textAlign: 'center', background: '#FFFFFF', borderRadius: '8px' }}>No budget has an amount yet.</div>
      </>
    );
  return (
    <>
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'end', gap: '12px' }}>
        <h1 style={{ margin: '0', fontSize: '26px', fontWeight: '600' }}>Budget Summary</h1>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <label htmlFor="sy" style={{ fontSize: '13px' }}>
            Budget year
          </label>
          <select id="sy" className="f" value={s.y} onChange={s.setY} style={{ width: '110px' }}>
            {s.yrs.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
          <span className={`c ${s.cls}`}>{s.st}</span>
        </div>
      </div>

      <section
        aria-label="Timeline"
        className="tl"
        style={{
          background: '#FFFFFF',
          border: '1px solid #D5DCE0',
          borderRadius: '8px',
          padding: '12px 16px',
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px 16px' }}>
          <div style={{ flex: '1 1 260px' }}>
            <span style={{ fontSize: '18px', fontWeight: '600', fontVariantNumeric: 'tabular-nums' }}>{s.day}</span>
            {s.isNow ? <span style={{ marginLeft: '8px' }}>Today</span> : null}
            <div style={small}>{s.hot}</div>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
            <button className="b" onClick={s.prev} disabled={!s.prev}>
              Previous entry
            </button>
            <button className="b" onClick={s.next} disabled={!s.next}>
              Next entry
            </button>
            <button className="b" onClick={s.toEnd} disabled={!s.toEnd}>
              Latest
            </button>
            <button className="b p" onClick={s.save}>
              Export Excel
            </button>
          </div>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px 12px', marginTop: '8px', fontSize: '13px' }}>
          <label htmlFor="sdate">Go to date</label>
          <DateField id="sdate" f={s.go} />
          <label htmlFor="swin" style={{ marginLeft: '4px' }}>
            Timeline window
          </label>
          <select id="swin" className="f" value={s.win} onChange={s.setWin} style={{ width: '118px' }}>
            <option value="0">Full range</option>
            <option value="90">90 days</option>
            <option value="30">30 days</option>
            <option value="7">7 days</option>
            {s.custom ? <option value={s.win}>{s.custom}</option> : null}
          </select>
          <span style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px' }}>
            <button className="b" onClick={s.earlier} disabled={!s.earlier}>
              Earlier
            </button>
            <label htmlFor="sfrom">From</label>
            <DateField id="sfrom" f={s.from} />
            <label htmlFor="sto">to</label>
            <DateField id="sto" f={s.to} />
            <button className="b" onClick={s.later} disabled={!s.later}>
              Later
            </button>
          </span>
          <span id="sdate-err" role="status" style={{ color: '#A3231B' }}>
            {s.dateErr}
          </span>
        </div>
        <input
          type="range"
          className="sl"
          aria-label="Day"
          aria-valuetext={s.day}
          min="0"
          max={s.n}
          step="1"
          value={s.i}
          disabled={!s.n}
          onChange={s.slide}
        />
        <div aria-hidden="true" style={{ position: 'relative', height: '32px', ...small }}>
          {s.marks.map((m) => (
            <i
              key={m.d}
              style={{
                position: 'absolute',
                left: pos(m.at),
                top: '0',
                width: '3px',
                height: '9px',
                marginLeft: '-1.5px',
                background: m.on ? '#C46A00' : '#1E4B7A',
              }}
            ></i>
          ))}
          {s.ticks.map((t) => (
            <span
              key={t.d}
              style={{
                position: 'absolute',
                left: pos(t.at),
                top: '12px',
                transform: t.at < 0.03 ? 'none' : t.at > 0.97 ? 'translateX(-100%)' : 'translateX(-50%)',
                whiteSpace: 'nowrap',
              }}
            >
              {t.t}
            </span>
          ))}
        </div>
      </section>

      <section aria-label="Budgets" style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
        <div style={{ fontSize: '13px', color: '#44515B' }}>
          Amounts at the end of the selected day. Names, owners, attributes and G/L accounts are the current ones.
          {s.past ? ' Amounts waiting for approval show only on the last day.' : ''}
        </div>
        <BudgetTable rows={s.rows} className="sum" style={{ maxHeight: '52vh' }} />
      </section>

      <section aria-label="Budget log" style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '4px 16px' }}>
          <h2 style={{ margin: '0', fontSize: '18px', fontWeight: '600' }}>Budget log</h2>
          <span style={{ fontSize: '13px', color: '#44515B' }}>
            {s.sel ? s.sel + ' only' : 'All budgets. Select a budget above to see only its entries.'}
          </span>
          {s.sel ? (
            <button className="l" onClick={s.clear} style={{ padding: '4px 0' }}>
              Show all budgets
            </button>
          ) : null}
        </div>
        {s.log.length ? (
          <div className="sum" style={{ overflow: 'auto', maxHeight: '52vh' }}>
            <table className="t" style={{ minWidth: '860px' }}>
              <thead>
                <tr>
                  <th scope="col">Date</th>
                  <th scope="col">Event</th>
                  <th scope="col">Budget</th>
                  <th scope="col">Reference</th>
                  <th scope="col">By</th>
                  <th scope="col" className="n">
                    Amount (THB)
                  </th>
                </tr>
              </thead>
              <tbody>
                {s.log.map((r, i) => (
                  <tr key={i} style={{ background: r.hot ? '#FFF4DF' : undefined }}>
                    <td className="m">{r.at}</td>
                    <td>
                      <span className={`c ${r.cls}`}>{r.ev}</span>
                    </td>
                    <th scope="row">
                      {r.name}
                      <div style={small}>{r.co}</div>
                    </th>
                    <td>
                      {r.id}
                      <div style={small}>{r.doc}</div>
                      {r.note ? <div style={small}>{r.note}</div> : null}
                    </td>
                    <td>
                      {r.by}
                      <div style={small}>{r.via ? 'via ' + r.via : ''}</div>
                    </td>
                    <td className="n" style={{ fontWeight: '600', color: r.ac }}>
                      {r.amt}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div style={{ padding: '24px', textAlign: 'center', background: '#FFFFFF', borderRadius: '8px' }}>No entries up to this day.</div>
        )}
      </section>
    </>
  );
}
