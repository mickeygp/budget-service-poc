import React from 'react';

const soft = { fontSize: '13px', color: '#44515B' };
const card = { background: '#FFFFFF', border: '1px solid #D5DCE0', borderRadius: '8px' };

// Turns a pool into standard budgets. s: the "sp" part of the view model in BudgetApp.jsx.
export default function SplitPool({ s }) {
  return (
    <>
      <div>
        <button className="l" onClick={s.cancel}>
          Back to {s.name}
        </button>
        <h1 style={{ margin: '0', fontSize: '26px', fontWeight: '600' }}>
          Split {s.name}, {s.y}
        </h1>
        <div>
          {s.co} · {s.av} THB available in this pool
        </div>
      </div>
      <div style={{ overflowX: 'auto' }}>
        <table className="t" style={{ minWidth: '860px' }}>
          <thead>
            <tr>
              <th scope="col" style={{ width: '24%' }}>
                Budget name
              </th>
              <th scope="col" style={{ width: '28%' }}>
                G/L account
              </th>
              <th scope="col" style={{ width: '24%' }}>
                Owners
              </th>
              <th scope="col" className="n" style={{ width: '16%' }}>
                Amount (THB)
              </th>
              <th scope="col" style={{ width: '8%' }}>
                <br />
              </th>
            </tr>
          </thead>
          <tbody>
            {s.rows.map((r, i) => (
              <tr key={i}>
                <td>
                  <input
                    className="f"
                    aria-label={`Name of budget ${i + 1}`}
                    placeholder="Budget name"
                    maxLength={200}
                    value={r.name}
                    onChange={r.setName}
                  />
                  <div role="alert" style={{ color: '#A3231B', fontSize: '13px' }}>
                    {r.err}
                  </div>
                </td>
                <td>
                  <div style={{ display: 'flex', gap: '6px' }}>
                    <select
                      className="f"
                      aria-label={`G/L account source of budget ${i + 1}`}
                      value={r.src}
                      onChange={r.setSrc}
                      style={{ padding: '0 6px', maxWidth: '104px' }}
                    >
                      <option value="">Source</option>
                      {s.srcs.map((o) => (
                        <option key={o} value={o}>
                          {o}
                        </option>
                      ))}
                    </select>
                    <select
                      className="f"
                      aria-label={`G/L account of budget ${i + 1}`}
                      value={r.gl}
                      onChange={r.setGl}
                      disabled={!r.src}
                      style={{ padding: '0 6px' }}
                    >
                      <option value="">G/L account</option>
                      {r.gls.map((g) => (
                        <option key={g.c} value={g.c}>
                          {g.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </td>
                <td>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                    {r.owners.map((o) => (
                      <span
                        key={o.t + o.n}
                        className="c grey"
                        style={{ display: 'flex', alignItems: 'center', gap: '4px', padding: '0 0 0 10px' }}
                      >
                        {o.n}
                        <button
                          onClick={o.rm}
                          aria-label={`Remove ${o.n} from budget ${i + 1}`}
                          style={{ width: '32px', height: '32px', border: '0', background: 'none', fontSize: '17px' }}
                        >
                          ×
                        </button>
                      </span>
                    ))}
                    <select className="f" aria-label={`Add an owner to budget ${i + 1}`} value="" onChange={r.addOwner}>
                      <option value="">Add an owner</option>
                      {r.choices.map((c) => (
                        <optgroup key={c.label} label={c.label}>
                          {c.names.map((n) => (
                            <option key={n} value={c.t + '|' + n}>
                              {n}
                            </option>
                          ))}
                        </optgroup>
                      ))}
                    </select>
                  </div>
                </td>
                <td>
                  <input
                    className="f"
                    aria-label={`Amount of budget ${i + 1}`}
                    inputMode="numeric"
                    value={r.amt}
                    onChange={r.setAmt}
                    style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}
                  />
                </td>
                <td>
                  <button className="l" onClick={r.rm} aria-label={`Remove budget ${i + 1}`}>
                    Remove
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: '12px 32px' }}>
        <button className="b" onClick={s.add}>
          Add budget
        </button>
        <div style={{ display: 'flex', gap: '32px', fontVariantNumeric: 'tabular-nums', textAlign: 'right' }}>
          <div>
            <div style={soft}>Total</div>
            <div style={{ fontSize: '18px', fontWeight: '600' }}>{s.total}</div>
          </div>
          <div>
            <div style={soft}>Left in the pool</div>
            <div style={{ fontSize: '18px', fontWeight: '600', color: s.leftC }}>{s.left}</div>
          </div>
        </div>
      </div>
      <section aria-label="Finish" style={{ ...card, padding: '20px 24px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
        <div>
          <label htmlFor="spn" style={{ fontWeight: '500' }}>
            Note (optional)
          </label>
          <input id="spn" className="f" maxLength={500} value={s.note} onChange={s.setNote} />
        </div>
        <div style={soft}>The new budgets can be used at once. A split needs no approval and cannot be undone here.</div>
        <div role="alert" style={{ color: '#A3231B' }}>
          {s.err}
        </div>
        <div style={{ display: 'flex', gap: '8px' }}>
          <button className="b p" onClick={s.send} disabled={s.off}>
            Split
          </button>
          <button className="b" onClick={s.cancel}>
            Cancel
          </button>
        </div>
      </section>
    </>
  );
}
