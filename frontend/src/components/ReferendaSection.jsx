// Referenda history table for one district — every school-funding ballot
// question since 1990 from DPI's WiSFPR database. An event list, not a
// trend chart; upcoming votes (status "Before the Vote Date") are shown
// as scheduled. Loads lazily; a load failure shows a retry note in the
// section's place (a silently missing section reads as "no referenda").
import { useEffect, useState } from 'react'
import { loadReferenda } from '../lib/data'
import { downloadCSV, referendaCSV, slugify } from '../lib/csv'
import { fmtValue } from '../lib/meta'

const TYPE_LABELS = {
  ID: 'Capital (debt)',
  NR: 'Operating, non-recurring',
  RR: 'Operating, recurring',
  R1: 'Operating, recurring',
  R2: 'Operating, recurring',
}

const fmtDate = (iso) =>
  new Date(`${iso}T12:00:00`).toLocaleDateString('en-US', {
    year: 'numeric', month: 'short', day: 'numeric',
  })

// DPI marks a referendum "Before the Vote Date" until results are filed.
// Once that date has passed, calling it "scheduled" would be false — the
// vote happened and this data simply predates the result.
function Result({ e, asOf }) {
  if (e.status === 'Before the Vote Date') {
    return e.vote_date > asOf
      ? <span className="ref-upcoming">Vote scheduled</span>
      : <span className="ref-upcoming" title="This vote has been held; the result was not yet filed when this data was pulled.">Result pending</span>
  }
  // Only Passed/Failed get outcome styling — other statuses (Election
  // Cancelled, ...) are not voter decisions. The yes-% renders only when
  // BOTH counts are real numbers; the schema allows nulls.
  const cls = e.status === 'Passed' ? 'ref-passed'
    : e.status === 'Failed' ? 'ref-failed'
    : 'ref-upcoming'
  const total = e.yes_votes != null && e.no_votes != null ? e.yes_votes + e.no_votes : 0
  return (
    <span className={cls}>
      {e.status}
      {total > 0 && (
        <span className="ref-votes">
          {/* One decimal: whole-number rounding printed "Failed (50% yes)". */}
          {' '}({((100 * e.yes_votes) / total).toFixed(1)}% yes)
        </span>
      )}
    </span>
  )
}

// Today as YYYY-MM-DD in local time, comparable with vote_date strings.
// Many districts file ballot summaries in ALL CAPS; set those in sentence
// case so the table doesn't shout. Mixed-case summaries pass through.
const tidy = (brief) =>
  /[a-z]/.test(brief) ? brief : brief.charAt(0) + brief.slice(1).toLowerCase()

const today = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

// The ballot question in DPI's words. Long ones are clamped to two lines;
// a tap, click or Enter opens the full text (it used to be hover-only,
// which touch and keyboard readers could never reach).
function Brief({ text }) {
  const [open, setOpen] = useState(false)
  const shown = tidy(text)
  if (shown.length <= 110) return <span className="ref-brief">{shown}</span>
  return (
    <button
      type="button"
      className={`ref-brief ref-brief-toggle${open ? ' open' : ''}`}
      aria-expanded={open}
      onClick={() => setOpen(!open)}
    >
      {shown}
      <span className="ref-brief-more">{open ? ' Show less' : ' Show full question'}</span>
    </button>
  )
}

const SOURCE = 'Wisconsin DPI, School Finance Referenda database (WiSFPR)'

export default function ReferendaSection({ code, districtLabel }) {
  const [doc, setDoc] = useState(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let alive = true
    setDoc(null)
    setFailed(false)
    loadReferenda(code).then(
      (d) => alive && setDoc(d),
      (e) => { console.error(e); if (alive) setFailed(true) },
    )
    return () => { alive = false }
  }, [code, attempt])

  // A failed load is not "no referenda": say the section is missing.
  if (failed) {
    return (
      <section className="topic-section" id="referenda">
        <div className="topic-head"><div><h3>Referenda</h3></div></div>
        <p className="derived-note" role="alert">
          Couldn't load the referenda history just now.{' '}
          <button className="peer-clear" onClick={() => setAttempt((n) => n + 1)}>Try again</button>
        </p>
      </section>
    )
  }
  if (!doc) return null
  // Loaded and empty is a finding, not a gap: say so.
  if (!doc.referenda.length) {
    return (
      <section className="topic-section" id="referenda">
        <div className="topic-head"><div><h3>Referenda</h3></div></div>
        <p className="chart-empty">
          DPI's records show no school-funding ballot questions for {districtLabel} since 1990.
        </p>
      </section>
    )
  }
  const events = [...doc.referenda].reverse() // newest first
  const asOf = today()
  const upcoming = doc.referenda.filter((e) => e.status === 'Before the Vote Date' && e.vote_date > asOf)
  const passed = doc.referenda.filter((e) => e.status === 'Passed').length
  const decided = doc.referenda.filter((e) => ['Passed', 'Failed'].includes(e.status)).length

  return (
    <section className="topic-section" id="referenda">
      <div className="topic-head">
        <div>
          <h3>Referenda</h3>
          <p className="topic-sublabel">
            Every school-funding ballot question since 1990 — {passed} of {decided} passed
            {upcoming.length > 0 && ` · next vote ${fmtDate(upcoming[0].vote_date)}`}
          </p>
        </div>
        <div className="chart-actions">
          <button
            className="csv-button"
            onClick={() => downloadCSV(
              `wpr-${slugify(districtLabel)}-referenda.csv`,
              referendaCSV(doc.referenda, districtLabel, SOURCE, doc.generated.slice(0, 10)),
            )}
          >
            ↓ CSV
          </button>
        </div>
      </div>
      <div className="data-table-scroll">
        <table className="referenda-table">
          <caption className="visually-hidden">
            {districtLabel} school funding referenda
          </caption>
          <thead>
            <tr>
              <th scope="col">Vote</th>
              <th scope="col">Type</th>
              <th scope="col">Amount</th>
              <th scope="col">Result</th>
            </tr>
          </thead>
          <tbody>
            {events.map((e, i) => (
              <tr key={`${e.vote_date}-${i}`}>
                <td className="mono">
                  {fmtDate(e.vote_date)}
                  {/* Phones hide the Type column; the type rides under the date. */}
                  <span className="ref-type-inline">
                    {TYPE_LABELS[e.type_code] ?? e.type}
                    {e.brief && <Brief text={e.brief} />}
                  </span>
                </td>
                <td>
                  {TYPE_LABELS[e.type_code] ?? e.type}
                  {/* What the question asked, in DPI's words; clamped, full text on hover. */}
                  {e.brief && <Brief text={e.brief} />}
                </td>
                {/* 0 means DPI has no amount on file, not a $0 question. */}
                <td className="mono">{e.amount ? fmtValue(e.amount, 'dollars') : '—'}</td>
                <td><Result e={e} asOf={asOf} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="derived-note">
        Amounts are as recorded by DPI: the debt to be issued for capital
        questions; the total across the years requested for non-recurring
        operating questions; and the permanent yearly increase for recurring
        ones. Descriptions are the districts' ballot summaries. Source: DPI
        school district referenda database; recent entries are district-reported.
      </p>
    </section>
  )
}
