// "At a glance" scorecard: each visible topic's headline metric and year,
// with a comparison figure where one exists for the same year, doubling
// as the jump nav. District pages compare to Wisconsin; school pages
// compare to their district. Deliberately neutral — no good/bad coloring,
// since "higher" is worse for some metrics. Raw counts never get a
// comparison (a school's enrollment next to its district's says nothing).
import { fmtValue, fmtYear } from '../lib/meta'
import { latestCell } from './TopicSection'

const jumpTo = (id) =>
  document.getElementById(id)?.scrollIntoView({
    behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
    block: 'start',
  })

// stackCompare: put the comparison on its own line — for labels too long
// to share a line with the year at desktop tile width ("District").
export default function SnapshotGrid({ topics, doc, compareDoc, compareLabel, stackCompare = false }) {
  return (
    <nav className="snapshot-grid" aria-label="At a glance — jump to topic">
      {topics.map((t) => {
        const meta = t.metrics[t.defaultMetric]
        const mine = latestCell(doc, t.id, t.defaultMetric)
        const other = latestCell(compareDoc, t.id, t.defaultMetric)
        const showOther = other && mine && other.year === mine.year
          && !other.cell.suppressed && meta.kind !== 'count'
        // Hidden separators give the stacked spans sentence breaks for
        // screen readers while the accessible name stays the visible text
        // (an aria-label that rewords it breaks voice control).
        return (
          <button key={t.id} className="snapshot-tile" onClick={() => jumpTo(t.id)}>
            <span className="snapshot-label">{t.label}</span>
            <span className="visually-hidden">: </span>
            <span className="snapshot-value">
              {!mine ? '—' : mine.cell.suppressed ? 'Suppressed' : fmtValue(mine.cell.value, meta.kind)}
            </span>
            <span className="visually-hidden">, </span>
            <span className="snapshot-sub">
              {meta.label}
              <span className="visually-hidden">, </span>
              <br />
              {mine ? fmtYear(mine.year) : ''}
              {showOther && (stackCompare ? <br /> : ' · ')}
              {showOther && `${compareLabel} ${fmtValue(other.cell.value, meta.kind)}`}
            </span>
          </button>
        )
      })}
    </nav>
  )
}
