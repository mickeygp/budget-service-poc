import React from 'react';

const soft = { fontSize: '12.5px', color: '#44515B' };
const line = { whiteSpace: 'nowrap' };
const card = {
  background: '#FFFFFF',
  border: '1px solid #D5DCE0',
  borderRadius: '8px',
  padding: '16px 24px',
};

const Invoice = ({ r }) => (
  <>
    <th scope="row" style={line}>
      {r.no}
      <div style={soft}>{r.vendor}</div>
      <div style={soft}>{r.on}</div>
    </th>
    <td style={line}>
      {r.sys}
      <div style={soft}>{r.co}</div>
    </td>
    <td style={line}>{r.ref}</td>
    <td className="n">{r.amt}</td>
  </>
);

const Heads = () => (
  <>
    <th scope="col">Invoice</th>
    <th scope="col">Source</th>
    <th scope="col">Reference</th>
    <th scope="col" className="n">
      Amount
    </th>
  </>
);

// Matches the invoices of the ERP to reservations. s: the "st" part of the view model in BudgetApp.jsx.
export default function Settle({ s }) {
  return (
    <>
      <div>
        <h1 style={{ margin: '0', fontSize: '26px', fontWeight: '600' }}>Settle</h1>
        <div>Match each ERP invoice to the reservations it uses. Amounts are in THB with VAT, before withholding tax.</div>
      </div>
      <div
        role="tablist"
        style={{
          display: 'flex',
          gap: '4px',
          borderBottom: '1px solid #A9B4BC',
        }}
      >
        {s.tabs.map((t) => (
          <button
            key={t.label}
            role="tab"
            aria-selected={t.on}
            onClick={t.go}
            style={{
              height: '44px',
              padding: '0 20px',
              border: '0',
              background: 'none',
              fontWeight: t.on ? 600 : 400,
              boxShadow: t.on ? 'inset 0 -3px 0 #1E4B7A' : 'none',
            }}
          >
            {t.label}
          </button>
        ))}
      </div>
      {s.pick ? <Match p={s.pick} /> : null}
      {s.undo ? <Undo u={s.undo} /> : null}
      {s.rows.length ? (
        <div style={{ overflowX: 'auto' }}>
          <table className="t" style={{ minWidth: '760px' }}>
            <thead>
              <tr>
                <Heads />
                {s.matched ? <th scope="col">Reservation</th> : null}
                {s.matched ? <th scope="col">Matched</th> : null}
                {s.canAct ? <th scope="col">Action</th> : null}
              </tr>
            </thead>
            <tbody>
              {s.rows.map((r) => (
                <tr key={r.id} style={{ background: r.sel ? '#E2ECF6' : undefined }}>
                  <Invoice r={r} />
                  {s.matched ? (
                    <td>
                      {r.parts.map((m) => (
                        <div key={m.id}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <button className="l" style={{ padding: '0' }} onClick={m.open}>
                              {m.id}
                            </button>
                            <span className={`c ${m.cls}`}>{m.st}</span>
                            {m.amt}
                          </div>
                          <div style={soft}>{m.budget}</div>
                        </div>
                      ))}
                    </td>
                  ) : null}
                  {s.matched ? (
                    <td>
                      {r.by}
                      <div style={soft}>{r.at}</div>
                    </td>
                  ) : null}
                  {s.canAct ? (
                    <td>
                      {r.act ? (
                        <button className="l" onClick={r.act} aria-label={`${s.matched ? 'Undo match of' : 'Match'} ${r.no}`}>
                          {s.matched ? 'Undo' : 'Match'}
                        </button>
                      ) : (
                        <span style={soft}>Year is closed</span>
                      )}
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div style={{ ...card, textAlign: 'center' }}>{s.matched ? 'No invoice is matched yet.' : 'No invoice is waiting.'}</div>
      )}
    </>
  );
}

function Match({ p }) {
  return (
    <section style={{ ...card, display: 'flex', flexDirection: 'column', gap: '12px' }}>
      <h2 style={{ margin: '0', fontSize: '18px', fontWeight: '600' }}>
        Match {p.no}, {p.amt} THB
      </h2>
      {p.warn ? <div style={{ background: '#FCEACB', color: '#5E3600', borderRadius: '6px', padding: '8px 12px' }}>{p.warn}</div> : null}
      <div style={{ maxWidth: '480px' }}>
        <label htmlFor="st1">Find a reservation</label>
        <input id="st1" className="f" placeholder="PO, PR, RSV, budget or requester" value={p.q} onChange={p.setQ} />
      </div>
      {p.list.length ? (
        <div style={{ overflow: 'auto', maxHeight: '420px' }}>
          <table className="t" style={{ minWidth: '640px' }}>
            <thead>
              <tr>
                <th scope="col">Reservation</th>
                <th scope="col">Request</th>
                <th scope="col">Budget</th>
                <th scope="col" className="n">
                  Still reserved
                </th>
                <th scope="col" className="n">
                  This invoice
                </th>
              </tr>
            </thead>
            <tbody>
              {p.list.map((r) => (
                <tr key={r.id} style={{ background: r.on ? '#E2ECF6' : undefined }}>
                  <th scope="row" style={line}>
                    <label
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '8px',
                        cursor: 'pointer',
                      }}
                    >
                      <input type="checkbox" checked={r.on} onChange={r.pick} style={{ width: '18px', height: '18px' }} />
                      <span className="m">{r.id}</span>
                    </label>
                    {r.hint ? <span className="c blue">Same reference</span> : null}
                  </th>
                  <td>
                    {r.doc}
                    <div style={soft}>{r.who}</div>
                    {r.refs ? <div style={soft}>{r.refs}</div> : null}
                  </td>
                  <td>
                    {r.budget}
                    <div style={soft}>{r.y}</div>
                  </td>
                  <td className="n">
                    {r.held}
                    <div style={soft}>{r.used} used</div>
                  </td>
                  <td className="n">
                    {r.on ? (
                      <input
                        className="f"
                        aria-label={`Amount for ${r.id}`}
                        inputMode="numeric"
                        value={r.amt}
                        onChange={r.setAmt}
                        style={{ width: '120px', textAlign: 'right' }}
                      />
                    ) : (
                      '–'
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div>
          No open reservation of {p.co} in {p.sys} fits this search.
        </div>
      )}
      <div role="status" style={{ color: p.bad ? '#A3231B' : '#44515B' }}>
        {p.msg}
      </div>
      <div style={{ display: 'flex', gap: '8px' }}>
        <button className="b p" onClick={p.go} disabled={p.off}>
          Match invoice
        </button>
        <button className="b" onClick={p.cancel}>
          Cancel
        </button>
      </div>
    </section>
  );
}

function Undo({ u }) {
  return (
    <section
      style={{
        ...card,
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'end',
        gap: '12px 16px',
      }}
    >
      <div style={{ flex: '1 1 280px' }}>
        <h2 style={{ margin: '0', fontSize: '16px', fontWeight: '600' }}>Undo the match of {u.no}</h2>
        <div style={{ fontSize: '13px', color: '#44515B' }}>{u.msg}</div>
      </div>
      <div style={{ flex: '1 1 240px' }}>
        <label htmlFor="st2">Reason</label>
        <input id="st2" className="f" maxLength={400} value={u.why} onChange={u.setWhy} />
      </div>
      <button className="b d" onClick={u.go} disabled={u.off}>
        Undo match
      </button>
      <button className="b" onClick={u.cancel}>
        Cancel
      </button>
    </section>
  );
}

// Stands in for the ERP on the Try a budget screen. f: the "us.inv" part of the view model.
export function InvoiceForm({ f }) {
  const Text = ({ id, label, ...rest }) => (
    <div style={{ flex: '1 1 150px' }}>
      <label htmlFor={id}>{label}</label>
      <input id={id} className="f" {...rest} />
    </div>
  );
  const Pick = ({ id, label, list, ...rest }) => (
    <div style={{ flex: '1 1 130px' }}>
      <label htmlFor={id}>{label}</label>
      <select id={id} className="f" {...rest}>
        {list.map((o) => (
          <option key={o} value={o}>
            {o}
          </option>
        ))}
      </select>
    </div>
  );
  return (
    <section style={{ ...card, display: 'flex', flexDirection: 'column', gap: '12px' }}>
      <div>
        <h2 style={{ margin: '0', fontSize: '16px', fontWeight: '600' }}>Send an invoice from the ERP</h2>
        <div style={{ fontSize: '13px', color: '#44515B' }}>Simulates D365BC or Peak. The invoice then waits in Settle.</div>
      </div>
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'end',
          gap: '12px',
        }}
      >
        {Pick({
          id: 'iv1',
          label: 'Source',
          list: f.srcs,
          value: f.src,
          onChange: f.setSrc,
        })}
        {Pick({
          id: 'iv2',
          label: 'Company',
          list: f.cos,
          value: f.co,
          onChange: f.setCo,
        })}
        {Text({
          id: 'iv3',
          label: 'Invoice number',
          value: f.no,
          onChange: f.setNo,
          maxLength: 100,
        })}
        {Text({
          id: 'iv4',
          label: 'Vendor',
          value: f.vendor,
          onChange: f.setVendor,
          maxLength: 200,
        })}
        {Text({
          id: 'iv5',
          label: 'Invoice date',
          type: 'date',
          value: f.on,
          onChange: f.setOn,
        })}
        {Text({
          id: 'iv6',
          label: 'Amount with VAT (THB)',
          inputMode: 'numeric',
          value: f.amt,
          onChange: f.setAmt,
          style: { textAlign: 'right' },
        })}
        {Text({
          id: 'iv7',
          label: 'Reference (optional)',
          placeholder: 'PO, PR or RSV',
          value: f.ref,
          onChange: f.setRef,
          maxLength: 200,
        })}
        <button className="b p" onClick={f.go} disabled={f.off}>
          Send invoice
        </button>
      </div>
    </section>
  );
}
