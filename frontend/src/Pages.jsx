import { useEffect, useState } from 'react'
import { PieChart, Pie, Cell, Tooltip, BarChart, Bar, XAxis, YAxis, Legend, ResponsiveContainer } from 'recharts'
import { Volume2 } from 'lucide-react'
import { api, explain } from './api'
import { speak } from './voice'
import { Button, Field, Modal, Notice, PageIntro, Stat, inr, labelize } from './ui'
const COLORS = ['#496B55', '#6E8B78', '#8C4E3A', '#C98770', '#A8B8A6', '#5E6158', '#D7CBBF']
const CATS = ['pension', 'fd_interest', 'rental', 'family_support', 'groceries', 'healthcare', 'utilities', 'household', 'transport', 'recurring', 'other']
const monthLabel = m => {
  const [y, mo] = String(m).split('-')
  const d = new Date(Number(y), Number(mo) - 1, 1)
  return Number.isNaN(d.getTime()) ? m : d.toLocaleDateString('en-IN', { month: 'short', year: 'numeric' })
}
function Transactions({ rows }) {
  if (!rows?.length) return <p className="empty">No entries yet.</p>
  return <ul className="tx-list">{rows.map(r => <li key={r.id}>
    <div>
      <p className="tx-title">{labelize(r.category)}</p>
      <p className="tx-meta">{r.date} · {r.kind === 'income' ? 'Income' : 'Expense'}{r.source === 'demo' ? ' · Demo' : r.source === 'voice' ? ' · Voice' : ''}</p>
    </div>
    <p className="tx-amt">{r.kind === 'income' ? '+' : '−'}{inr(r.amount)}</p>
  </li>)}</ul>
}
export function Finances({ sum, onChange, preset }) {
  const [f, setF] = useState({ kind: 'expense', category: 'groceries', amount: '' })
  const [note, setNote] = useState('')
  const [err, setErr] = useState('')
  const [ask, setAsk] = useState(false)
  useEffect(() => { if (preset?.kind) setF(s => ({ ...s, kind: preset.kind })) }, [preset])
  if (!sum) return <p className="empty">Your finances are still loading.</p>
  const add = async e => {
    e.preventDefault()
    setErr(''); setNote('')
    if (!+f.amount) { setErr('Enter an amount before saving.'); return }
    try {
      await api.post('/api/transactions', { items: [{ ...f, amount: +f.amount }], source: 'manual' })
      setF({ ...f, amount: '' }); setNote('Entry added.'); onChange()
    } catch (ex) { setErr('Could not save that entry. ' + ex.message) }
  }
  const wipe = async () => {
    try { await api.del('/api/transactions'); setAsk(false); setNote('All stored entries were deleted.'); onChange() }
    catch (ex) { setAsk(false); setErr('Could not delete entries. ' + ex.message) }
  }
  const months = sum.monthly.map(row => ({ ...row, label: monthLabel(row.month) }))
  return <div className="stack">
    <PageIntro title="My finances">Income, expenses, and balance for this month, from the entries Sahay already stores.</PageIntro>
    <section className="stats" aria-label="This month">
      <Stat label="Total income" value={inr(sum.income)} note="This month" />
      <Stat label="Total expenses" value={inr(sum.expense)} note="This month" />
      <Stat label="Available balance" value={inr(sum.balance)} note="Income minus expenses" />
    </section>
    <p className="muted">{sum.demo_count} demo entries · {sum.recorded_count} entries recorded by you. Insights compare both kinds.</p>
    {sum.insight && <Notice title="This month">{sum.insight}</Notice>}
    {note && <Notice tone="good" title={note} />}
    {err && <Notice tone="caution" title="Something needs attention">{err}</Notice>}
    <section className="card">
      <h2>Expenses by category</h2>
      {sum.by_category.length === 0 ? <p className="empty">No expenses recorded this month.</p> : <div className="chart">
        <ResponsiveContainer>
          <PieChart>
            <Pie data={sum.by_category.map(d => ({ ...d, name: labelize(d.name) }))} dataKey="value" nameKey="name" outerRadius={88}>
              {sum.by_category.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
            </Pie>
            <Tooltip formatter={v => inr(v)} />
            <Legend />
          </PieChart>
        </ResponsiveContainer>
      </div>}
    </section>
    <section className="card">
      <h2>Last 3 months</h2>
      <div className="chart">
        <ResponsiveContainer>
          <BarChart data={months}>
            <XAxis dataKey="label" tick={{ fill: '#5E6158', fontSize: 14 }} />
            <YAxis tick={{ fill: '#5E6158', fontSize: 14 }} />
            <Tooltip formatter={v => inr(v)} />
            <Legend />
            <Bar dataKey="income" fill="#496B55" radius={[4, 4, 0, 0]} />
            <Bar dataKey="expense" fill="#C98770" radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </section>
    <section className="card">
      <h2>Add an entry</h2>
      <form onSubmit={add} className="form-grid cols-4" style={{ marginTop: '.9rem' }}>
        <Field label="Type">
          <select className="field" value={f.kind} onChange={e => setF({ ...f, kind: e.target.value })}>
            <option value="expense">Expense</option>
            <option value="income">Income</option>
          </select>
        </Field>
        <Field label="Category">
          <select className="field" value={f.category} onChange={e => setF({ ...f, category: e.target.value })}>
            {CATS.map(c => <option key={c} value={c}>{labelize(c)}</option>)}
          </select>
        </Field>
        <Field label="Amount">
          <input id="amount" className="field" type="number" inputMode="decimal" min="0" placeholder="0" value={f.amount} onChange={e => setF({ ...f, amount: e.target.value })} />
        </Field>
        <Button type="submit">Add</Button>
      </form>
    </section>
    <section className="card"><h2>Recent entries</h2><div style={{ marginTop: '.4rem' }}><Transactions rows={sum.recent} /></div></section>
    <div><Button variant="danger" onClick={() => setAsk(true)}>Delete all my data</Button></div>
    {ask && <Modal title="Delete all stored entries?" onClose={() => setAsk(false)}>
      <p className="lede">This removes every entry, including demo entries. This cannot be undone.</p>
      <div className="modal-actions">
        <Button variant="danger" onClick={wipe}>Delete everything</Button>
        <Button variant="ghost" onClick={() => setAsk(false)}>Keep my entries</Button>
      </div>
    </Modal>}
  </div>
}

// ---------------------------------------------------------------- Tax and Government schemes
const Problem = ({ title, msg, retry }) => <div className="stack">
  <Notice tone="caution" title={title}>{msg}</Notice>
  {retry && <div><Button variant="secondary" onClick={retry}>Try again</Button></div>}
</div>

export function Tax() {
  const [f, setF] = useState({ age: '', pension: '', fd: '', other: '' })
  const [res, setRes] = useState(null)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const go = async e => {
    e.preventDefault()
    setErr(''); setRes(null); setBusy(true)
    try {
      setRes(await api.post('/api/tax/estimate', {
        age: f.age ? Math.floor(+f.age) : null,
        pension_annual: f.pension ? +f.pension : null,
        fd_interest_annual: f.fd ? +f.fd : null,
        other_income_annual: +f.other || 0,
      }))
    } catch (x) { setErr(explain(x)) }
    finally { setBusy(false) }
  }
  const num = (label, k) => <Field label={label}>
    <input className="field" type="number" min="0" inputMode="numeric" value={f[k]} onChange={e => setF({ ...f, [k]: e.target.value })} />
  </Field>
  return <div className="stack">
    <PageIntro title="Tax assistant">An illustrative estimate for a pensioner. It is not tax advice, so please confirm on the official site.</PageIntro>
    <section className="card">
      <h2>Tax estimate (illustrative)</h2>
      <form onSubmit={go} className="stack" style={{ marginTop: '.9rem' }}>
        {num('Your age', 'age')}
        {num('Pension in a year (₹)', 'pension')}
        {num('FD interest in a year (₹)', 'fd')}
        {num('Other income in a year (₹, optional)', 'other')}
        <div><Button type="submit" disabled={busy}>{busy ? 'Working' : 'Show estimate'}</Button></div>
      </form>
    </section>
    {err && <Problem title="The estimate could not be made" msg={err} />}
    {res?.missing && <Notice tone="caution" title="A little more information is needed">Please fill in: {res.missing.map(labelize).join(', ')}.</Notice>}
    {res?.new_regime && <>
      <Notice tone="caution" title="Not yet verified">
        {res.status} Financial year in file: {res.fy}. Checked by Claude on: {res.checked_on || 'not recorded'}. Verified by you: {res.verified_on || 'not yet'}.
      </Notice>
      <section className="stats" aria-label="Estimated tax">
        <Stat label="New regime" value={inr(res.new_regime.tax_with_cess)} note={`Taxable income ${inr(res.new_regime.taxable_income)}`} />
        <Stat label="Old regime" value={inr(res.old_regime.tax_with_cess)} note={`Taxable income ${inr(res.old_regime.taxable_income)}`} />
      </section>
      <section className="card">
        <h2>What this estimate leaves out</h2>
        <ul style={{ marginTop: '.6rem' }}>{res.assumptions.map((a, i) => <li key={i}>{a}</li>)}</ul>
      </section>
      {res.tips?.length > 0 && <section className="card">
        <h2>Good to know for senior citizens</h2>
        <ul style={{ marginTop: '.6rem' }}>{res.tips.map(t => <li key={t.id}>{t.text} <span className="muted">({t.confidence})</span></li>)}</ul>
      </section>}
      <p><a href={res.official_link} target="_blank" rel="noreferrer">Official site: incometax.gov.in</a></p>
    </>}
    <p className="muted">You can also ask by voice in Talk to Sahay, for example: “FD ke interest par tax lagta hai kya?”</p>
  </div>
}

export function Govt() {
  const [d, setD] = useState(null)
  const [err, setErr] = useState('')
  const [loading, setLoading] = useState(true)
  const load = () => {
    setLoading(true); setErr('')
    api.get('/api/schemes').then(setD).catch(e => setErr(explain(e))).finally(() => setLoading(false))
  }
  useEffect(() => { load() }, [])
  if (loading) return <p className="empty">Loading schemes…</p>
  if (err) return <Problem title="Schemes could not be loaded" msg={err} retry={load} />
  if (!d?.schemes?.length) return <Problem title="No schemes found" msg="The schemes.json file has no schemes in it." retry={load} />
  return <div className="stack">
    <PageIntro title="Government guide">Schemes that may help senior citizens. Always confirm details on the official website.</PageIntro>
    {d.schemes.map(s => <section className="card" key={s.id || s.name}>
      <h2>{s.name}</h2>
      <p className="lede">{s.summary}</p>
      {s.facts?.length > 0 && <ul style={{ marginTop: '.6rem' }}>{s.facts.map((x, i) => <li key={i}>{x}</li>)}</ul>}
      <p className="muted" style={{ marginTop: '.6rem' }}>{s.level} · {s.category}</p>
      <p className="muted">
        {s.verified_on ? `Verified by you on ${s.verified_on}.` : 'Not yet verified by you. Please check the official site.'}
        {s.checked_on && ` Claude checked on ${s.checked_on} against: ${s.checked_against}.`}
      </p>
      <p style={{ marginTop: '.6rem' }}><a href={s.official_link} target="_blank" rel="noreferrer">Official website</a></p>
    </section>)}
    {d.note && <p className="muted">{d.note}</p>}
  </div>
}

export function Safety({ lang, fam, setFam }) {
  const [t, setT] = useState('')
  const [r, setR] = useState(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const go = async () => {
    setBusy(true); setErr('')
    try { setR(await api.post('/api/explain', { text: t, lang })) }
    catch (e) { setErr('That message could not be checked. ' + e.message) }
    finally { setBusy(false) }
  }
  const readOut = () => speak([r.risk_label, ...r.flags, ...r.verify_steps].join(' '), lang)
  const shared = [['summary', 'Monthly summary'], ['reminders', 'Important reminders'], ['alerts', 'Safety alerts']].filter(([k]) => fam[k])
  return <div className="stack">
    <PageIntro title="Family and safety">Choose what a trusted person may see, and ask Sahay to explain a message in plain language.</PageIntro>
    <section className="card">
      <h2>Family sharing</h2>
      <p className="lede">Nothing is shared by default, and this choice stays on this device. It is not connected to a family member.</p>
      {shared.length === 0
        ? <p style={{ marginTop: '.8rem' }}>Nothing is shared.</p>
        : <p style={{ marginTop: '.8rem' }}>You have chosen to share: {shared.map(([, l]) => l).join(', ')}. This is still not sent to anyone.</p>}
      <div style={{ marginTop: '.6rem' }}>
        {[['summary', 'Monthly summary'], ['reminders', 'Important reminders'], ['alerts', 'Safety alerts']].map(([k, l]) =>
          <label key={k} className="check"><input type="checkbox" checked={fam[k]} onChange={e => setFam({ ...fam, [k]: e.target.checked })} />{l}</label>)}
      </div>
      <div style={{ marginTop: '.6rem' }}><Button variant="ghost" onClick={() => setFam({ summary: false, reminders: false, alerts: false })}>Stop sharing everything</Button></div>
    </section>
    <section className="card">
      <h2>Explain this message</h2>
      <p className="lede">Paste a bank SMS, notice, or other message. Sahay looks for common warning signs. This is a text check, not a guarantee.</p>
      <div style={{ marginTop: '.9rem' }} className="stack">
        <Field label="Message">
          <textarea value={t} onChange={e => setT(e.target.value)} rows={5} placeholder="Paste the message here" className="field" />
        </Field>
        <div><Button onClick={go} disabled={!t.trim() || busy}>{busy ? 'Checking' : 'Explain it'}</Button></div>
        {err && <Notice tone="caution" title="Could not check the message">{err}</Notice>}
        {r && <div className="stack">
          <Notice tone={r.level ? 'caution' : 'good'} title={r.level ? 'Warning signs found' : 'No common warning signs'}>{r.risk_label}</Notice>
          <p>{r.explanation}</p>
          {r.flags.length > 0 && <div><p className="tx-title">What stood out</p><ul>{r.flags.map((x, i) => <li key={i}>{x}</li>)}</ul></div>}
          <div><p className="tx-title">Safe next steps</p><ol>{r.verify_steps.map((x, i) => <li key={i}>{x}</li>)}</ol></div>
          <p className="muted">{r.disclaimer}</p>
          <div><Button variant="secondary" onClick={readOut}><Volume2 size={18} aria-hidden="true" /> Read aloud</Button></div>
        </div>}
      </div>
    </section>
  </div>
}
export function TransactionsPreview({ rows }) {
  return <Transactions rows={rows} />
}