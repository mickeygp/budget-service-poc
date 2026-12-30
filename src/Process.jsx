import React from 'react';
import { Chart } from './Chart.jsx';
import { budgetRoots, itemRoots } from './chart.js';

const soft = { fontSize: '12.5px', color: '#44515B' };
const card = { background: '#FFFFFF', border: '1px solid #D5DCE0', borderRadius: '8px', padding: '16px 24px' };
const row = { display: 'flex', flexWrap: 'wrap', alignItems: 'end', gap: '12px 16px' };
const col = { display: 'flex', flexDirection: 'column', gap: '12px' };
const right = { textAlign: 'right' };
const bad = { fontSize: '12.5px', color: '#A3231B' };

const Title = ({ children, sub }) => (
  <div>
    <h1 style={{ margin: '0', fontSize: '26px', fontWeight: '600' }}>{children}</h1>
    <div style={{ color: '#44515B' }}>{sub}</div>
  </div>
);
const H2 = ({ children }) => <h2 style={{ margin: '0', fontSize: '16px', fontWeight: '600' }}>{children}</h2>;
const Empty = ({ children }) => <div style={{ ...card, textAlign: 'center' }}>{children}</div>;
const Chip = ({ r }) => <span className={`c ${r.cls}`}>{r.st}</span>;

// heads: a text, or [text] for a number column.
const Table = ({ heads, width, children, foot }) => (
  <div style={{ overflowX: 'auto' }}>
    <table className="t" style={{ minWidth: width }}>
      <thead>
        <tr>
          {heads.map((h) => (
            <th key={h} scope="col" className={Array.isArray(h) ? 'n' : undefined}>
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>{children}</tbody>
      {foot}
    </table>
  </div>
);
// The rows in two parts. children: (rows) => a table.
const Parts = ({ rows, what, children }) =>
  [
    ['In progress', rows.filter((r) => !r.done)],
    ['Finished', rows.filter((r) => r.done)],
  ].map(([title, list]) => (
    <section key={title} style={col} aria-label={title}>
      <H2>
        {title} ({list.length})
      </H2>
      {list.length ? children(list) : <Empty>{title === 'Finished' ? `No finished ${what} yet.` : `No ${what} in progress.`}</Empty>}
    </section>
  ));
const Id = ({ id, open }) => (
  <th scope="row" style={{ whiteSpace: 'nowrap' }}>
    {open ? (
      <button className="l" style={{ padding: '0' }} onClick={open}>
        {id}
      </button>
    ) : (
      id
    )}
  </th>
);

// Title, status, what happens next and the facts of one document.
const Head = ({ d, name, children }) => (
  <>
    <div>
      <button className="l" onClick={d.back}>
        Back to the list
      </button>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px 12px' }}>
        <h1 style={{ margin: '0', fontSize: '26px', fontWeight: '600' }}>
          {d.id} {name}
        </h1>
        <Chip r={d} />
      </div>
      <div style={{ color: '#44515B' }}>Next: {d.next}</div>
    </div>
    <section style={{ ...card, display: 'flex', flexWrap: 'wrap', gap: '12px 32px' }} aria-label="Details">
      {d.facts.map(([k, v]) => (
        <div key={k}>
          <div style={soft}>{k}</div>
          <div style={{ overflowWrap: 'anywhere' }}>{v}</div>
        </div>
      ))}
    </section>
    {children}
  </>
);

const Reason = ({ id, label, value, onChange }) => (
  <div style={{ flex: '1 1 280px' }}>
    <label htmlFor={id}>{label}</label>
    <input id={id} className="f" maxLength={400} value={value} onChange={onChange} />
  </div>
);

/* ---------- PR ---------- */

export function PurchaseRequests({ s }) {
  if (s.form) return <RequestForm f={s.form} />;
  if (s.one) return <Request d={s.one} />;
  return (
    <>
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '12px' }}>
        <Title sub="Submitting a request reserves the budget of every item.">Purchase request</Title>
        {s.canNew ? (
          <button className="b p" onClick={s.create}>
            Create purchase request
          </button>
        ) : null}
      </div>
      <Parts rows={s.rows} what="purchase request">
        {(rows) => (
          <Table heads={['PR', 'Title', 'Requested by', 'Vendor', ['Amount'], 'Status', 'Next']} width="740px">
            {rows.map((r) => (
              <tr key={r.id}>
                <Id id={r.id} open={r.open} />
                <td style={{ overflowWrap: 'anywhere' }}>{r.title}</td>
                <td>
                  {r.by}
                  <div style={soft}>
                    {r.dept} · {r.at}
                  </div>
                </td>
                <td>{r.vendor}</td>
                <td className="n">{r.amt}</td>
                <td>
                  <Chip r={r} />
                </td>
                <td>{r.next}</td>
              </tr>
            ))}
          </Table>
        )}
      </Parts>
    </>
  );
}

function RequestForm({ f }) {
  return (
    <>
      <Title sub="Prices are in THB with VAT.">Create purchase request</Title>
      <section style={{ ...card, ...row }} aria-label="Request">
        <div style={{ flex: '2 1 260px' }}>
          <label htmlFor="pc1">Title</label>
          <input id="pc1" className="f" maxLength={200} value={f.title} onChange={f.setTitle} />
        </div>
        <div style={{ flex: '1 1 140px' }}>
          <label htmlFor="pc2">Vendor</label>
          <select id="pc2" className="f" value={f.vendor} onChange={f.setVendor}>
            {f.vendors.map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </div>
        <div style={{ flex: '0 1 110px' }}>
          <label htmlFor="pc3">Budget year</label>
          <select id="pc3" className="f" value={f.y} onChange={f.setY}>
            {f.years.map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </div>
        <div style={{ flex: '0 1 160px' }}>
          <label htmlFor="pc4">Needed on (optional)</label>
          <input id="pc4" type="date" className="f" value={f.need} onChange={f.setNeed} />
        </div>
        <Reason id="pc5" label="Note (optional)" value={f.note} onChange={f.setNote} />
      </section>
      <Table
        heads={['Item', ['Quantity'], ['Price each'], ['Amount / Available'], 'Budget', 'Action']}
        width="960px"
        foot={
          <tfoot>
            <tr>
              <td colSpan={3}>Total</td>
              <td className="n">{f.total}</td>
              <td colSpan={2} />
            </tr>
          </tfoot>
        }
      >
        {f.lines.map((l, i) => (
          <tr key={i}>
            <td>
              <input className="f" aria-label={`Item ${i + 1}`} maxLength={200} value={l.item} onChange={l.setItem} />
            </td>
            <td style={{ width: '100px' }}>
              <input className="f" aria-label={`Quantity ${i + 1}`} inputMode="numeric" style={right} value={l.qty} onChange={l.setQty} />
            </td>
            <td style={{ width: '140px' }}>
              <input className="f" aria-label={`Price ${i + 1}`} inputMode="numeric" style={right} value={l.price} onChange={l.setPrice} />
            </td>
            <td className="n">
              <span style={l.over ? { color: bad.color } : undefined}>{l.amt}</span>
              {l.room ? ' / ' + l.room : null}
              {l.over ? <div style={bad}>{l.over}</div> : null}
            </td>
            <td style={{ width: '300px' }}>
              <select className="f" aria-label={`Budget ${i + 1}`} value={l.b} onChange={l.setB}>
                <option value="">Select a budget</option>
                {f.budgets.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.label}
                  </option>
                ))}
              </select>
            </td>
            <td>
              {l.remove ? (
                <button className="l" onClick={l.remove} aria-label={`Remove item ${i + 1}`}>
                  Remove
                </button>
              ) : null}
            </td>
          </tr>
        ))}
      </Table>
      <div>
        <button className="b" onClick={f.add}>
          Add item
        </button>
      </div>
      <div role="status" style={col}>
        {f.over ? (
          <section style={{ ...card, ...col, borderColor: bad.color }} aria-label="Over budget">
            <H2>Over budget by {f.over.total}</H2>
            <Table heads={['Budget', ['This request'], ['Available'], ['Over budget']]} width="560px">
              {f.over.rows.map((r) => (
                <tr key={r.id}>
                  <td>
                    {r.name}, {r.co}
                  </td>
                  <td className="n">{r.amt}</td>
                  <td className="n">{r.av}</td>
                  <td className="n" style={{ color: bad.color }}>
                    {r.over}
                  </td>
                </tr>
              ))}
            </Table>
            <div>You can still submit. The amount over budget waits for the Approver and the rest is reserved now.</div>
          </section>
        ) : null}
        {f.msg ? <div>{f.msg}</div> : null}
      </div>
      <div style={{ display: 'flex', gap: '8px' }}>
        <button className="b p" onClick={f.go} disabled={f.bad}>
          Submit and reserve
        </button>
        <button className="b" onClick={f.cancel}>
          Cancel
        </button>
      </div>
    </>
  );
}

function Request({ d }) {
  return (
    <Head d={d} name={d.title}>
      {d.decide ? (
        <section style={{ ...card, ...row }} aria-label="Decision">
          <Reason id="pc6" label="Note (required to reject)" value={d.decide.why} onChange={d.decide.setWhy} />
          <button className="b p" onClick={d.decide.yes}>
            Approve
          </button>
          <button className="b d" onClick={d.decide.no} disabled={d.decide.noOff}>
            Reject and return budget
          </button>
        </section>
      ) : null}
      {d.order ? (
        <div>
          <button className="b p" onClick={d.order}>
            Go to To order
          </button>
        </div>
      ) : null}
      {d.drop ? (
        <section style={{ ...card, ...row }} aria-label="Cancel item">
          <Reason id="pc7" label={`Reason for ${d.drop.id}`} value={d.drop.why} onChange={d.drop.setWhy} />
          <button className="b d" onClick={d.drop.go} disabled={d.drop.off}>
            Confirm
          </button>
          <button className="b" onClick={d.drop.back}>
            Back
          </button>
        </section>
      ) : null}
      <Table
        heads={['Item', 'Budget', ['Quantity'], ['Price each'], ['Amount'], ['Still reserved'], 'Next']}
        width="800px"
        foot={
          <tfoot>
            <tr>
              <td colSpan={4}>Total</td>
              <td className="n">{d.total}</td>
              <td colSpan={2} />
            </tr>
          </tfoot>
        }
      >
        {d.lines.map((l) => (
          <tr key={l.id}>
            <th scope="row" style={{ overflowWrap: 'anywhere' }}>
              {l.item}
              <div style={{ ...soft, whiteSpace: 'nowrap' }}>{l.id}</div>
              {l.drop ? <div style={bad}>{l.drop}</div> : null}
            </th>
            <td>
              {l.budget}
              <div style={{ ...soft, whiteSpace: 'nowrap' }}>
                {l.rsv} <Chip r={l} />
              </div>
              {l.over ? <div style={bad}>{l.over}</div> : null}
            </td>
            <td className="n">
              {l.qty}
              <div style={soft}>{l.ordered} ordered</div>
              <div style={soft}>{l.got} received</div>
            </td>
            <td className="n">{l.price}</td>
            <td className="n">{l.amt}</td>
            <td className="n">
              {l.held}
              <div style={soft}>{l.used} used</div>
            </td>
            <td>
              {l.next}
              {l.cut ? (
                <div>
                  <button className="l" style={{ padding: '0' }} onClick={l.cut} aria-label={`${l.cutText} ${l.id}`}>
                    {l.cutText}
                  </button>
                </div>
              ) : null}
            </td>
          </tr>
        ))}
      </Table>
      <ItemMap key={d.id} rows={d.map} />
    </Head>
  );
}

/* ---------- PO ---------- */

export function PurchaseOrders({ s }) {
  if (s.one) return <Order d={s.one} />;
  return (
    <>
      <Title sub="Combine or split approved items into orders. An order does not change the reserved budget.">Purchase order</Title>
      <div role="tablist" style={{ display: 'flex', gap: '4px', borderBottom: '1px solid #A9B4BC' }}>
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
            {t.label}{' '}
            {t.count ? (
              <span className="c amber" aria-label={`${t.count} need your action`}>
                {t.count}
              </span>
            ) : null}
          </button>
        ))}
      </div>
      {s.pool ? (
        s.pool.length ? (
          s.pool.map((g) => <Pool key={g.key} g={g} />)
        ) : (
          <Empty>No approved item is waiting for an order.</Empty>
        )
      ) : (
        <>
          {s.needs ? (
            <div style={{ background: '#FCEACB', color: '#5E3600', borderRadius: '6px', padding: '10px 16px', fontWeight: '500' }}>
              {s.needs === 1 ? '1 order needs' : `${s.needs} orders need`} your action
            </div>
          ) : null}
          <Parts rows={s.rows} what="purchase order">
            {(rows) => (
              <Table heads={['PO', 'Vendor', 'From', ['Amount'], 'Status', 'Next']} width="700px">
                {rows.map((r) => (
                  <tr key={r.id} style={{ background: r.todo ? '#FFF8EB' : undefined }}>
                    <Id id={r.id} open={r.open} />
                    <td>
                      {r.vendor}
                      <div style={soft}>
                        {r.co}, {r.src}
                      </div>
                    </td>
                    <td>
                      {r.from}
                      <div style={soft}>{r.at}</div>
                    </td>
                    <td className="n">{r.amt}</td>
                    <td>
                      <Chip r={r} />
                    </td>
                    <td>
                      {r.todo ? (
                        <button className="b p" onClick={r.open} aria-label={`${r.todo}, ${r.id}`}>
                          {r.todo}
                        </button>
                      ) : (
                        r.next
                      )}
                      {r.todo ? (
                        <div>
                          <span className="c amber">Needs your action</span>
                        </div>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </Table>
            )}
          </Parts>
        </>
      )}
    </>
  );
}

function Pool({ g }) {
  return (
    <section style={col} aria-label={`${g.title}, ${g.sub}`}>
      <div>
        <H2>{g.title}</H2>
        <div style={soft}>{g.sub}</div>
      </div>
      <Table heads={['Item', 'Request', 'Budget', ['Order quantity'], ['Order price']]} width="740px">
        {g.lines.map((l) => (
          <tr key={l.id} style={{ background: l.on ? '#E2ECF6' : undefined }}>
            <th scope="row">
              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: g.canAct ? 'pointer' : 'default' }}>
                {g.canAct ? <input type="checkbox" checked={l.on} onChange={l.pick} style={{ width: '18px', height: '18px' }} /> : null}
                {l.item}
              </label>
              {l.err ? <div style={bad}>{l.err}</div> : null}
            </th>
            <td>
              <button className="l" style={{ padding: '0' }} onClick={l.open}>
                {l.id}
              </button>{' '}
              {l.title}
              <div style={soft}>{l.who}</div>
            </td>
            <td>{l.budget}</td>
            {['qty', 'price'].map((k) => (
              <td key={k} className="n">
                {l.on ? (
                  <input
                    className="f"
                    aria-label={`Order ${k === 'qty' ? 'quantity' : 'price'} for ${l.id}`}
                    inputMode="numeric"
                    style={{ width: '110px', textAlign: 'right' }}
                    value={l[k]}
                    onChange={k === 'qty' ? l.setQty : l.setPrice}
                  />
                ) : null}
                <div style={soft}>{k === 'qty' ? `${l.left} left to order` : `${l.max} requested`}</div>
              </td>
            ))}
          </tr>
        ))}
      </Table>
      {g.canAct ? (
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px 16px' }}>
          <button className="b p" onClick={g.go} disabled={g.off}>
            Issue PO
          </button>
          <button className="b" onClick={g.all}>
            {g.allOn ? 'Clear selection' : 'Select all'}
          </button>
          <span>
            {g.n} selected, {g.total} THB
          </span>
        </div>
      ) : null}
    </section>
  );
}

function Order({ d }) {
  const { end } = d;
  return (
    <Head d={d} name={d.vendor}>
      {d.send || d.receive || d.invoice ? (
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px 12px' }}>
          {d.send ? (
            <button className="b p" onClick={d.send}>
              Send to vendor
            </button>
          ) : null}
          {d.receive ? (
            <button className="b p" onClick={d.receive}>
              Receive goods
            </button>
          ) : null}
          {d.invoice ? (
            <>
              <button className="b p" onClick={d.invoice.go}>
                {d.invoice.cta}
              </button>
              <span style={soft}>{d.invoice.hint}</span>
            </>
          ) : null}
        </div>
      ) : null}
      <Table
        heads={['Item', 'Request', 'Budget', ['Ordered'], ['Received'], ['Price each'], ['Amount']]}
        width="740px"
        foot={
          <tfoot>
            <tr>
              <td colSpan={6}>Total</td>
              <td className="n">{d.total}</td>
            </tr>
          </tfoot>
        }
      >
        {d.lines.map((l) => (
          <tr key={l.id}>
            <th scope="row">{l.item}</th>
            <td>
              {l.open ? (
                <button className="l" style={{ padding: '0' }} onClick={l.open}>
                  {l.pr}
                </button>
              ) : (
                l.pr
              )}
              <div style={soft}>{l.who}</div>
            </td>
            <td>{l.budget}</td>
            <td className="n">{l.qty}</td>
            <td className="n">{l.got}</td>
            <td className="n">{l.price}</td>
            <td className="n">{l.amt}</td>
          </tr>
        ))}
      </Table>
      {end ? (
        <section style={{ ...card, ...col }} aria-label="End this order">
          <H2>{end.close ? 'Close this order' : 'Cancel this order'}</H2>
          {end.close ? (
            <>
              <div>{end.close.msg}</div>
              {end.close.warn.length ? (
                <div style={{ background: '#FCEACB', color: '#5E3600', borderRadius: '6px', padding: '8px 12px' }}>
                  Not finished yet. Enter a reason to close it anyway. Later invoices cannot be matched after the budget is returned.
                  <ul style={{ margin: '4px 0 0', paddingLeft: '20px' }}>
                    {end.close.warn.map((w) => (
                      <li key={w}>{w}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </>
          ) : (
            <div>The items go back to To order and their budget stays reserved.</div>
          )}
          <div style={row}>
            <Reason id="pc8" label="Reason" value={end.why} onChange={end.setWhy} />
            {end.close ? (
              <button className="b p" onClick={end.close.go} disabled={end.close.off}>
                Close PO
              </button>
            ) : null}
            {end.cancel ? (
              <button className="b d" onClick={end.cancel.go} disabled={end.cancel.off}>
                Cancel PO
              </button>
            ) : null}
          </div>
        </section>
      ) : null}
      <ItemMap key={d.id} rows={d.map} />
    </Head>
  );
}

/* ---------- GR ---------- */

export function GoodsReceipts({ s }) {
  const { form: f } = s;
  return (
    <>
      <Title sub="The requester confirms what arrived. Procurement can do it for them.">Goods receipt</Title>
      <section style={col} aria-label="In progress">
        <H2>In progress ({s.waiting.length})</H2>
        {s.waiting.length ? (
          <Table heads={['PO', 'Vendor', 'Items', 'Sent', 'Action']} width="720px">
            {s.waiting.map((r) => (
              <tr key={r.id} style={{ background: r.on ? '#E2ECF6' : undefined }}>
                <Id id={r.id} open={r.open} />
                <td>{r.vendor}</td>
                <td>{r.items}</td>
                <td>{r.sent}</td>
                <td>
                  {r.pick ? (
                    <button className="l" onClick={r.pick} aria-label={`Receive ${r.id}`}>
                      Receive
                    </button>
                  ) : (
                    'Requester receives'
                  )}
                </td>
              </tr>
            ))}
          </Table>
        ) : (
          <Empty>No order is waiting for goods.</Empty>
        )}
      </section>
      {f ? (
        <section style={{ ...card, ...col }} aria-label="Receive goods">
          <H2>
            Receive {f.id}, {f.vendor}
          </H2>
          <Table heads={['Item', ['Left to receive'], ['Received now']]} width="480px">
            {f.lines.map((l) => (
              <tr key={l.id}>
                <th scope="row">
                  {l.item}
                  <div style={soft}>{l.who}</div>
                  {l.err ? <div style={bad}>{l.err}</div> : null}
                </th>
                <td className="n">{l.max}</td>
                <td className="n">
                  <input
                    className="f"
                    aria-label={`Received now, ${l.item}`}
                    inputMode="numeric"
                    style={{ width: '110px', textAlign: 'right' }}
                    value={l.qty}
                    onChange={l.setQty}
                  />
                </td>
              </tr>
            ))}
          </Table>
          <div style={row}>
            <Reason id="pc9" label="Note (optional)" value={f.note} onChange={f.setNote} />
            <button className="b p" onClick={f.go} disabled={f.off}>
              Save receipt
            </button>
            <button className="b" onClick={f.back}>
              Cancel
            </button>
          </div>
        </section>
      ) : null}
      <H2>Finished ({s.rows.length})</H2>
      {s.rows.length ? (
        <Table heads={['GR', 'PO', 'Items', 'Received by', 'Note']} width="720px">
          {s.rows.map((r) => (
            <tr key={r.id}>
              <Id id={r.id} />
              <td>
                <button className="l" style={{ padding: '0' }} onClick={r.open}>
                  {r.po}
                </button>
                <div style={soft}>{r.vendor}</div>
              </td>
              <td>{r.items}</td>
              <td>
                {r.by}
                <div style={soft}>{r.at}</div>
              </td>
              <td style={{ overflowWrap: 'anywhere' }}>{r.note || '–'}</td>
            </tr>
          ))}
        </Table>
      ) : (
        <Empty>No goods receipt yet.</Empty>
      )}
    </>
  );
}

/* ---------- map ---------- */

const HOW = 'Drag to move. Pinch, or hold Ctrl or Cmd and scroll, to zoom.';

// From the projects and budgets to the invoice of each item.
function ItemMap({ rows }) {
  return (
    <section style={col} aria-label="Map">
      <div>
        <H2>Map</H2>
        <div style={soft}>Where the money of each item comes from and where it went. Projects are found through the budget. {HOW}</div>
      </div>
      <Chart roots={itemRoots(rows)} height={560} />
    </section>
  );
}

// Everything connected to one budget in one year.
export function BudgetMap({ m }) {
  return (
    <section style={col} aria-label="Map">
      <div style={soft}>
        Above: where the amount comes from. Below: money moved to other budgets, and each request with its orders, receipts and invoices.
        Only approved changes are shown. {HOW}
      </div>
      <Chart key={m.key} roots={budgetRoots(m)} height={620} />
    </section>
  );
}
