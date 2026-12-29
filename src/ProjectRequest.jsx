import React, { useState } from 'react';
import { ACTIONS, parseSigned } from './project.js';

const soft = { fontSize: '13px', color: '#44515B' };
const alert = { color: '#A3231B', fontSize: '13px' };
const card = {
  background: '#FFFFFF',
  border: '1px solid #D5DCE0',
  borderRadius: '8px',
  padding: '20px 24px',
  display: 'flex',
  flexDirection: 'column',
  gap: '14px',
};
const row = { display: 'flex', flexWrap: 'wrap', alignItems: 'end', gap: '12px' };

// A change can be negative. The text stays as typed while the field has the focus, so a lone minus is not lost.
function SignedAmount({ shown, onAmount, ...rest }) {
  const [text, setText] = useState(null);
  return (
    <input
      {...rest}
      value={text ?? shown}
      onChange={(e) => {
        setText(e.target.value);
        onAmount(parseSigned(e.target.value));
      }}
      onBlur={() => setText(null)}
    />
  );
}

function Pick({ label, value, onChange, options, empty }) {
  return (
    <select className="f" aria-label={label} value={value} onChange={onChange}>
      <option value="">{empty}</option>
      {options.map((o) => (
        <option key={o.id} value={o.id}>
          {o.name}
        </option>
      ))}
    </select>
  );
}

function List({ s }) {
  return (
    <>
      <div>
        <h1 style={{ margin: '0', fontSize: '26px', fontWeight: '600' }}>Project Request</h1>
        <div style={{ color: '#44515B' }}>{s.intro}</div>
      </div>
      {s.isMgr ? (
        <section style={card} aria-label="New project request">
          <div style={row}>
            {s.cos.length > 1 ? (
              <div style={{ flex: '0 1 150px' }}>
                <label htmlFor="pqc">Company</label>
                <select id="pqc" className="f" value={s.nCo} onChange={s.setNCo}>
                  {s.cos.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}
            <div style={{ flex: '0 1 110px' }}>
              <label htmlFor="pqy">Year</label>
              <select id="pqy" className="f" value={s.nY} onChange={s.setNY}>
                {s.years.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </div>
            <button className="b p" onClick={s.create}>
              New project request
            </button>
          </div>
          <div style={soft}>One request is for one budget year. A longer project asks again next year.</div>
        </section>
      ) : null}
      <div style={{ overflowX: 'auto' }}>
        <table className="t" style={{ minWidth: '940px' }}>
          <thead>
            <tr>
              <th scope="col">Request</th>
              <th scope="col">Title</th>
              <th scope="col">Year</th>
              <th scope="col">Requested by</th>
              <th scope="col" className="n">
                Project uses
              </th>
              <th scope="col">Status</th>
              <th scope="col">Action</th>
            </tr>
          </thead>
          <tbody>
            {s.rows.map((r) => (
              <tr key={r.id}>
                <th scope="row" className="m" style={{ whiteSpace: 'nowrap' }}>
                  {r.id} <span style={{ fontWeight: '600' }}>{r.ver}</span>
                </th>
                <td style={{ overflowWrap: 'anywhere' }}>{r.title}</td>
                <td>{r.y}</td>
                <td>
                  {r.by}
                  <div style={soft}>
                    {r.dept} · {r.at}
                  </div>
                </td>
                <td className="n" style={{ fontWeight: '600' }}>
                  {r.uses}
                </td>
                <td>
                  <span className={`c ${r.cls}`}>{r.st}</span>
                </td>
                <td>
                  <button className="l" onClick={r.open} aria-label={`${r.act} ${r.id}`}>
                    {r.act}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {s.rows.length ? null : (
        <div style={{ padding: '24px', textAlign: 'center', background: '#FFFFFF', borderRadius: '8px' }}>No project requests yet.</div>
      )}
    </>
  );
}

function HeadForm({ s }) {
  return (
    <section style={card} aria-label="Project details">
      <div>
        <label htmlFor="pqt">Title</label>
        <input id="pqt" className="f" maxLength={200} value={s.head.title} onChange={s.setHead('title')} />
        <div role="alert" style={alert}>
          {s.errors.title}
        </div>
      </div>
      <div>
        <label htmlFor="pqd">Description</label>
        <textarea
          id="pqd"
          className="f"
          maxLength={4000}
          value={s.head.desc}
          onChange={s.setHead('desc')}
          placeholder="Why this project is needed and what it delivers"
          style={{ height: '110px' }}
        ></textarea>
        <div role="alert" style={alert}>
          {s.errors.desc}
        </div>
      </div>
      <div style={{ ...row, alignItems: 'start' }}>
        <div style={{ flex: '0 1 170px' }}>
          <label htmlFor="pqs">Start date (optional)</label>
          <input id="pqs" className="f" type="date" max="9999-12-31" value={s.head.start} onChange={s.setHead('start')} />
        </div>
        <div style={{ flex: '0 1 170px' }}>
          <label htmlFor="pqe">End date (optional)</label>
          <input id="pqe" className="f" type="date" max="9999-12-31" value={s.head.end} onChange={s.setHead('end')} />
          <div role="alert" style={alert}>
            {s.errors.dates}
          </div>
        </div>
        <div style={{ flex: '0 1 170px' }}>
          <label htmlFor="pqp">Projection (optional)</label>
          <input
            id="pqp"
            className="f"
            inputMode="numeric"
            value={s.head.proj}
            onChange={s.setHead('proj')}
            style={{ textAlign: 'right' }}
          />
          <div style={soft}>Expected income</div>
        </div>
        <div style={{ flex: '0 1 170px' }}>
          <label htmlFor="pqk">Cost (optional)</label>
          <input
            id="pqk"
            className="f"
            inputMode="numeric"
            value={s.head.cost}
            onChange={s.setHead('cost')}
            style={{ textAlign: 'right' }}
          />
          <div style={soft}>Expected total cost</div>
        </div>
        <div>
          <div style={soft}>Margin</div>
          <div style={{ fontSize: '18px', fontWeight: '600', lineHeight: '40px', fontVariantNumeric: 'tabular-nums' }}>
            {s.margin || '–'}
          </div>
        </div>
      </div>
      <div style={soft}>Projection, cost and margin are for information. They do not change any budget.</div>
    </section>
  );
}

function HeadView({ s }) {
  return (
    <section style={card} aria-label="Project details">
      <div style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{s.head.desc}</div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px 40px', fontVariantNumeric: 'tabular-nums' }}>
        {[
          ['Start', s.head.start],
          ['End', s.head.end],
          ['Projection', s.head.proj],
          ['Cost', s.head.cost],
          ['Margin', s.margin],
        ].map(([k, x]) => (
          <div key={k}>
            <div style={soft}>{k}</div>
            <div style={{ fontWeight: '600' }}>{x || '–'}</div>
          </div>
        ))}
      </div>
    </section>
  );
}

function EditLines({ s }) {
  return (
    <>
      <div style={{ overflowX: 'auto' }}>
        <table className="t" style={{ minWidth: '1060px' }}>
          <thead>
            <tr>
              <th scope="col" style={{ width: '15%' }}>
                Action
              </th>
              <th scope="col" style={{ width: '32%' }}>
                Budget
              </th>
              <th scope="col" className="n" style={{ width: '16%' }}>
                Amount (THB)
              </th>
              <th scope="col" style={{ width: '20%' }}>
                Note
              </th>
              <th scope="col" style={{ width: '9%' }}>
                Creates
              </th>
              <th scope="col" style={{ width: '8%' }}>
                <br />
              </th>
            </tr>
          </thead>
          <tbody>
            {s.lines.map((r, i) => (
              <tr key={r.id}>
                <td>
                  <select
                    className="f"
                    aria-label={`Action of budget ${i + 1}`}
                    value={r.act}
                    onChange={r.setAct}
                    style={{ padding: '0 6px' }}
                  >
                    {ACTIONS.map(([k, name]) => (
                      <option key={k} value={k}>
                        {name}
                      </option>
                    ))}
                  </select>
                </td>
                <td>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    {r.act === 'NEW' ? (
                      <>
                        <input
                          className="f"
                          aria-label="New budget name"
                          placeholder="New budget name"
                          maxLength={200}
                          value={r.name}
                          onChange={r.setName}
                        />
                        <div style={{ display: 'flex', gap: '6px' }}>
                          <select className="f" aria-label="Type" value={r.type} onChange={r.setType}>
                            <option value="STANDARD">Standard</option>
                            <option value="POOL">Pool</option>
                          </select>
                          <Pick
                            label="Category"
                            empty="Category"
                            value={r.cat}
                            onChange={r.setCat}
                            options={s.cats.map((c) => ({ id: c, name: c }))}
                          />
                        </div>
                      </>
                    ) : null}
                    {r.act === 'TRANSFER' ? (
                      <Pick label="Transfer from" empty="From which budget" value={r.fromId} onChange={r.setFrom} options={r.budgets} />
                    ) : null}
                    {r.act !== 'NEW' ? (
                      <Pick
                        label={r.act === 'TRANSFER' ? 'Transfer to' : 'Budget'}
                        empty={r.act === 'TRANSFER' ? 'To which budget' : 'Which budget'}
                        value={r.b}
                        onChange={r.setB}
                        options={r.budgets}
                      />
                    ) : null}
                  </div>
                  <div role="alert" style={alert}>
                    {r.err}
                  </div>
                  <div style={soft}>{r.info}</div>
                </td>
                <td className="n">
                  {r.act === 'CHANGE' ? (
                    <SignedAmount
                      className="f"
                      aria-label="Change, with minus to reduce"
                      placeholder="+ or −"
                      shown={r.signed}
                      onAmount={r.setAmt}
                      style={{ textAlign: 'right', color: r.color }}
                    />
                  ) : (
                    <input
                      className="f"
                      aria-label="Amount"
                      inputMode="numeric"
                      value={r.plain}
                      onChange={r.typeAmt}
                      style={{ textAlign: 'right' }}
                    />
                  )}
                  <div style={{ color: '#744300', fontSize: '12.5px', whiteSpace: 'normal' }}>{r.warn}</div>
                </td>
                <td>
                  <input className="f" aria-label="Note" maxLength={500} value={r.note} onChange={r.setNote} />
                </td>
                <td>{r.creates}</td>
                <td>
                  <button className="l" onClick={r.remove} aria-label={`Remove budget ${i + 1} from the project`}>
                    Remove
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div>
        <button className="b" onClick={s.add}>
          Add budget
        </button>
      </div>
    </>
  );
}

function ViewLines({ s }) {
  return (
    <div style={{ overflowX: 'auto' }}>
      <table className="t" style={{ minWidth: '940px' }}>
        <thead>
          <tr>
            <th scope="col">Action</th>
            <th scope="col">Budget</th>
            <th scope="col">From</th>
            <th scope="col" className="n">
              Amount (THB)
            </th>
            {s.mode === 'review' ? (
              <>
                <th scope="col" className="n">
                  Budget now
                </th>
                <th scope="col" className="n">
                  Available now
                </th>
              </>
            ) : null}
            <th scope="col">Creates</th>
            <th scope="col">Note</th>
          </tr>
        </thead>
        <tbody>
          {s.lines.map((r) => (
            <tr key={r.id}>
              <td>{r.action}</td>
              <th scope="row" style={{ overflowWrap: 'anywhere' }}>
                {r.budget}
                <div style={soft}>{r.kind}</div>
              </th>
              <td>
                {r.from}
                {r.act === 'TRANSFER' ? (
                  <div style={{ fontSize: '13px', color: '#A3231B' }}>
                    {r.fromAmt}
                    {s.mode === 'review' ? <span style={{ color: '#44515B' }}> of {r.fromAv} available</span> : null}
                  </div>
                ) : null}
              </td>
              <td className="n" style={{ fontWeight: '600', color: r.color }}>
                {r.amt}
              </td>
              {s.mode === 'review' ? (
                <>
                  <td className="n">{r.al}</td>
                  <td className="n">
                    {r.av}
                    <div style={{ color: '#744300', fontSize: '12.5px', whiteSpace: 'normal' }}>{r.warn}</div>
                  </td>
                </>
              ) : null}
              <td>{r.creates}</td>
              <td style={{ overflowWrap: 'anywhere' }}>{r.note}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Totals({ t }) {
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px 40px', fontVariantNumeric: 'tabular-nums' }}>
      {[
        ['Project uses', t.uses],
        ['New money', t.fresh],
        ['Moved', t.moved],
        ['Already in budget', t.have],
      ].map(([k, x]) => (
        <div key={k}>
          <div style={soft}>{k}</div>
          <div style={{ fontSize: '18px', fontWeight: '600' }}>{x}</div>
        </div>
      ))}
      {t.reduced ? (
        <div>
          <div style={soft}>Reduced</div>
          <div style={{ fontSize: '18px', fontWeight: '600', color: '#A3231B' }}>{t.reduced}</div>
        </div>
      ) : null}
    </div>
  );
}

// Names the project that a plan, an adjustment or a transfer comes from.
export function ProjectBadge({ p }) {
  if (!p) return null;
  const style = { fontSize: '12.5px', fontFamily: 'inherit', padding: '2px 0', whiteSpace: 'normal', overflowWrap: 'anywhere' };
  return (
    <div>
      {p.open ? (
        <button className="l" onClick={p.open} style={style}>
          {p.text}
        </button>
      ) : (
        <span style={style}>{p.text}</span>
      )}
    </div>
  );
}

function Created({ rows }) {
  return (
    <section style={card} aria-label="Created requests">
      <h2 style={{ margin: '0', fontSize: '18px', fontWeight: '600' }}>Created requests</h2>
      {rows.length ? (
        <div style={{ overflowX: 'auto' }}>
          <table className="t" style={{ minWidth: '760px' }}>
            <thead>
              <tr>
                <th scope="col">Request</th>
                <th scope="col">Type</th>
                <th scope="col">Budgets</th>
                <th scope="col">Status</th>
                <th scope="col" className="n">
                  Requested
                </th>
                <th scope="col" className="n">
                  Now
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <th scope="row" className="m">
                    {r.open ? (
                      <button className="l" onClick={r.open} style={{ fontFamily: 'inherit' }}>
                        {r.id}
                      </button>
                    ) : (
                      r.id
                    )}
                  </th>
                  <td>{r.kind}</td>
                  <td>
                    <details>
                      <summary style={{ cursor: 'pointer' }}>{r.lines.length === 1 ? '1 budget' : r.lines.length + ' budgets'}</summary>
                      {r.lines.map((l, i) => (
                        <div key={i} style={{ fontSize: '13px' }}>
                          {l.name}: <span style={{ color: l.askedC }}>{l.asked}</span>
                          {l.now !== l.asked ? (
                            <>
                              {' → '}
                              <span style={{ color: l.nowC }}>{l.now}</span>
                            </>
                          ) : null}
                        </div>
                      ))}
                    </details>
                  </td>
                  <td>
                    <span className={`c ${r.cls}`}>{r.st}</span>
                  </td>
                  <td className="n" style={{ color: r.askedC }}>
                    {r.asked}
                  </td>
                  <td className="n" style={{ fontWeight: '600', color: r.nowC }}>
                    {r.now}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div>This project only uses money that is already in its budgets, so nothing was created.</div>
      )}
    </section>
  );
}

// All the budget of one project in one request. s: the "pq" part of the view model in BudgetApp.jsx.
export default function ProjectRequest({ s }) {
  if (s.mode === 'list') return <List s={s} />;
  const edit = s.mode === 'edit';
  return (
    <>
      <div>
        <button className="l" onClick={s.back}>
          Back to project requests
        </button>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '4px 12px' }}>
          <h1 style={{ margin: '0', fontSize: '26px', fontWeight: '600', overflowWrap: 'anywhere' }}>{s.title}</h1>
          <span className={`c ${s.cls}`}>{s.st}</span>
          <span style={{ fontSize: '16px', fontWeight: '600', color: '#44515B' }}>{s.ver}</span>
        </div>
        <div style={{ color: '#44515B' }}>
          <span className="m">{s.id}</span> · {s.dept} · {s.y} · {s.by} · {s.sent}
        </div>
      </div>
      {s.decided ? (
        <div style={{ background: s.st === 'RETURNED' ? '#FADFDC' : '#ECF0F2', borderRadius: '6px', padding: '10px 14px' }}>
          <span style={{ fontWeight: '600' }}>{s.decided}</span>
          <div>{s.decidedNote}</div>
        </div>
      ) : null}
      {edit ? <HeadForm s={s} /> : <HeadView s={s} />}
      {edit ? <EditLines s={s} /> : <ViewLines s={s} />}
      {s.st === 'APPROVED' ? <Created rows={s.created} /> : null}
      <section aria-label="Summary" style={card}>
        <Totals t={s.totals} />
        {s.mode === 'review' ? (
          <div>
            <label htmlFor="pqn">Comment to the manager</label>
            <textarea
              id="pqn"
              className="f"
              value={s.note}
              onChange={s.setNote}
              placeholder="Required when returning the request"
            ></textarea>
          </div>
        ) : null}
        {edit || s.mode === 'review' ? (
          <div style={soft}>Approving a project does not move money yet. It creates requests that Accounting and the Approver decide.</div>
        ) : null}
        <div role="alert" style={{ color: '#A3231B' }}>
          {s.err}
        </div>
        {edit ? (
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px 16px' }}>
            <button className="b p" onClick={s.submit}>
              Submit for approval
            </button>
            {s.canDelete ? (
              <button className="b d" onClick={s.del}>
                Delete draft
              </button>
            ) : null}
            <span style={soft}>Changes are saved as you type.</span>
          </div>
        ) : null}
        {s.mode === 'review' ? (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
            <button className="b p" onClick={s.approve}>
              Approve
            </button>
            <button className="b d" onClick={s.ret}>
              Return
            </button>
          </div>
        ) : null}
      </section>
    </>
  );
}
