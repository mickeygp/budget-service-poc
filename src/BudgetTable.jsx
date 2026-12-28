import React from 'react';

// Year > company > pools, then G/L source > G/L account > budget. Used by Budget list and Budget Summary.
export default function BudgetTable({ rows, className, style }) {
  return (
    <div className={className} style={{ overflow: 'auto', ...style }}>
      <table className="t" style={{ minWidth: '1040px' }}>
        <thead>
          <tr>
            <th scope="col" style={{ width: '33%' }}>
              Year / company / source or pools / G/L account / budget
            </th>
            <th scope="col" style={{ width: '13%' }}>
              Attributes
            </th>
            <th scope="col" style={{ width: '11%' }}>
              Owner
            </th>
            <th scope="col" className="n" style={{ width: '9%' }}>
              Amount
            </th>
            <th scope="col" className="n" style={{ width: '8%' }}>
              Reserved
            </th>
            <th scope="col" className="n" style={{ width: '9%' }}>
              Consumed
            </th>
            <th scope="col" className="n" style={{ width: '9%' }}>
              Available
            </th>
            <th scope="col" style={{ width: '8%' }}>
              Usage
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <React.Fragment key={i}>
              <tr>
                <th scope="row" style={{ background: r.bg, padding: r.pad }}>
                  {r.isG ? (
                    <button
                      onClick={r.toggle}
                      aria-expanded={r.on}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '8px',
                        width: '100%',
                        minHeight: '28px',
                        padding: '0',
                        border: '0',
                        background: 'none',
                        textAlign: 'left',
                        fontWeight: r.fw,
                        fontSize: r.fs,
                      }}
                    >
                      <svg
                        width="12"
                        height="12"
                        viewBox="0 0 12 12"
                        aria-hidden="true"
                        style={{ flex: 'none', transform: `rotate(${r.rot})` }}
                      >
                        <path d="M4 2l4 4-4 4" fill="none" stroke="currentColor" strokeWidth="1.8" />
                      </svg>
                      <span>{r.label}</span>
                      <span style={{ fontWeight: '400', fontSize: '12.5px', color: '#44515B', whiteSpace: 'nowrap' }}>{r.sub}</span>
                      {r.chip ? <span className={`c ${r.cls}`}>{r.chip}</span> : null}
                    </button>
                  ) : null}
                  {r.isB ? (
                    <button className="l" onClick={r.open} aria-pressed={r.sel} style={{ padding: '0' }}>
                      {r.name}
                    </button>
                  ) : null}
                </th>
                <td style={{ background: r.bg, fontSize: '13.5px' }}>
                  {r.a1}
                  <div style={{ fontSize: '12.5px', color: '#44515B' }}>{r.a2}</div>
                </td>
                <td style={{ background: r.bg, fontSize: '13.5px' }}>{r.owners}</td>
                <td className="n" style={{ background: r.bg, fontWeight: r.fw }}>
                  {r.alloc}
                </td>
                <td className="n" style={{ background: r.bg, fontWeight: r.fw }}>
                  {r.res}
                </td>
                <td className="n" style={{ background: r.bg, fontWeight: r.fw }}>
                  {r.con}
                </td>
                <td className="n" style={{ background: r.bg, fontWeight: '600', color: r.avc }}>
                  {r.av}
                  {r.pend ? <div style={{ fontSize: '12.5px', fontWeight: '500', color: '#744300' }}>{r.pend} pending</div> : null}
                </td>
                <td style={{ background: r.bg }}>
                  <div
                    role="img"
                    aria-label={`Used ${r.pct}`}
                    style={{ display: 'flex', height: '8px', background: '#D9E0E4', borderRadius: '2px', overflow: 'hidden' }}
                  >
                    <div style={{ width: r.wc, background: '#1E4B7A' }}></div>
                    <div style={{ width: r.wr, background: 'repeating-linear-gradient(135deg, #E8982B 0 3px, #FBD9A3 3px 6px)' }}></div>
                  </div>
                  <div style={{ fontSize: '12.5px', color: '#44515B' }}>{r.pct}</div>
                </td>
              </tr>
            </React.Fragment>
          ))}
        </tbody>
      </table>
    </div>
  );
}
