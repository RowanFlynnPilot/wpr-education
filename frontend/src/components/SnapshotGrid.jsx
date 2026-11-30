// "At a glance" scorecard: each visible topic's headline metric and year,
// with a comparison figure where one exists for the same year, doubling
// as the jump nav. District pages compare to Wisconsin; school pages
// compare to their district. Deliberately neutral — no good/bad coloring,
// since "higher" is worse for some metrics. Raw counts never get a
// comparison (a school's enrollment next to its district's says nothing).
import { breaksFor, fmtValue, fmtYear } from '../lib/meta'
import { scrollToEl } from '../lib/scroll'
import { yearChange } from '../lib/snapshot'
import { latestCell } from './TopicSection'

const jumpTo = (id) => scrollToEl(document.getElementById(id))

// stackCompare: put the comparison on its own line — for labels too long
// to share a line with the year at desktop tile width ("District").
export default function SnapshotGrid({ topics, doc, compareDoc, compareLabel, stackCompare = false }) {
  // A topic whose newest figure is three or more school years behind the
  // page's newest data is no longer being reported (a small district that
  // stopped offering AP in 2007-08). Showing it as a current number beside
  // 2024-25 figures would mislead, so the tile says "last reported".
  const startOf = (year) => Number(year.slice(0, 4))
  const latestYears = topics
    .map((t) => latestCell(doc, t.id, t.defaultMetric)?.year)
    .filter(Boolean)
  const newest = latestYears.length ? Math.max(...latestYears.map(startOf)) : null
  const isStale = (t) => {
    const mine = latestCell(doc, t.id, t.defaultMetric)
    return !!mine && newest - startOf(mine.year) >= 3
  }
  return (
    <nav className="snapshot-grid" aria-label="At a glance — jump to topic">
      {topics.map((t) => {
        const stale = isStale(t)
        const meta = t.metrics[t.defaultMetric]
        const mine = latestCell(doc, t.id, t.defaultMetric)
        const other = latestCell(compareDoc, t.id, t.defaultMetric)
        const showOther = other && mine && other.year === mine.year
          && !other.cell.suppressed && meta.kind !== 'count'
        // One-year change, only where the two years are honestly comparable
        // (see lib/snapshot.js); a topic no longer reported gets none.
        const change = stale ? null : yearChange(doc, t.id, t.defaultMetric, meta.kind, breaksFor(t.id, t.defaultMetric))
        // Hidden separators give the stacked spans sentence breaks for
        // screen readers while the accessible name stays the visible text
        // (an aria-label that rewords it breaks voice control).
        return (
          <button key={t.id} className={`snapshot-tile${stale ? ' stale' : ''}`} onClick={() => jumpTo(t.id)}>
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
              {mine ? `${stale ? 'last reported ' : ''}${fmtYear(mine.year)}` : ''}
              {showOther && (stackCompare ? <br /> : ' · ')}
              {showOther && `${compareLabel} ${fmtValue(other.cell.value, meta.kind)}`}
              {change && (
                <>
                  <span className="visually-hidden">, </span>
                  <br />
                  <span className="snapshot-change">{change.text} from {fmtYear(change.from)}</span>
                </>
              )}
            </span>
          </button>
        )
      })}
    </nav>
  )
}
