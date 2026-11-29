import { Suspense, lazy, useEffect, useState } from 'react'
import { loadDocs } from '../lib/data'
import { COLORS, TOPICS, fmtValue, fmtYear } from '../lib/meta'
import { ACCENTS, LOGOS } from '../lib/logos'
import { NATIONAL_DOC, metricSeries } from '../lib/series'
import { seriesFromDoc } from '../lib/chartData'
import Sparkline from './Sparkline'

// Pulls the recharts chunk — loaded only when a KPI card is opened.
const KpiModal = lazy(() => import('./KpiModal'))

// The landing renders entirely from index.json summaries + state.json —
// district files load only when a district page opens.

function fmtLatest(latest, kind) {
  if (!latest) return '—'
  if (latest.suppressed) return 'Suppressed'
  return fmtValue(latest.value, kind)
}

// {year,value,suppressed} latests across districts -> min-max at the newest
// common year, suppressed/absent excluded.
function regionRange(districts, metric) {
  const latests = districts.map((d) => d.summary.latest[metric]).filter((l) => l && !l.suppressed)
  if (!latests.length) return null
  const year = latests.map((l) => l.year).sort().at(-1)
  const values = latests.filter((l) => l.year === year).map((l) => l.value)
  return { year, min: Math.min(...values), max: Math.max(...values) }
}

function stateTrend(state, topicId, metric) {
  const years = state.topics[topicId] ?? {}
  return Object.keys(years)
    .sort()
    .map((y) => (years[y][metric]?.suppressed ? null : years[y][metric]?.value ?? null))
}

function stateLatest(state, topicId, metric) {
  const years = state.topics[topicId] ?? {}
  const have = Object.keys(years).filter((y) => metric in years[y]).sort()
  if (!have.length) return null
  const year = have.at(-1)
  const cell = years[year][metric]
  return { year, value: cell.value, suppressed: cell.suppressed }
}

// Combined regional enrollment per year (sum across included districts).
function regionEnrollmentCells(districts) {
  const perYear = {}
  for (const d of districts) {
    for (const [y, v] of Object.entries(d.summary.enrollment_trend)) {
      if (v != null) perYear[y] = (perYear[y] ?? 0) + v
    }
  }
  const cells = {}
  for (const y of Object.keys(perYear).sort()) {
    cells[y] = { value: perYear[y], suppressed: false }
  }
  return cells
}

const cellValues = (cells) =>
  Object.keys(cells).sort().map((y) => (cells[y].suppressed ? null : cells[y].value))

function HeadlineCard({ title, big, sub, spark, onExpand }) {
  return (
    <button
      type="button"
      className="headline-card"
      onClick={onExpand}
      aria-haspopup="dialog"
    >
      <span className="headline-expand" aria-hidden="true">⤢</span>
      <div className="headline-title">{title}</div>
      <span className="visually-hidden">: </span>
      <div className="headline-big">{big}</div>
      <span className="visually-hidden">, </span>
      {spark && <Sparkline values={spark} />}
      <div className="headline-sub">{sub}</div>
    </button>
  )
}

// The county focus lives in the hash (#/?county=Wood) so a selection
// survives back-navigation from a district page and can be deep-linked
// in embeds. Marathon (the flagship) is the clean-hash default.
const setCountyHash = (county) => {
  window.location.hash = county === 'Marathon' ? '#/' : `#/?county=${encodeURIComponent(county)}`
}

export default function Landing({ index, state, county }) {
  const districts = index.districts
  const [expanded, setExpanded] = useState(null)
  const [query, setQuery] = useState('')

  // Warm the district page while the reader is still choosing: its code
  // (incl. the chart library, ~108KB gzipped) loads when the browser is
  // idle, and a district's data file loads the moment a card is hovered,
  // focused or touched. Both are cached, so the click itself is instant.
  useEffect(() => {
    const warm = () => { import('./DistrictPage'); import('./TrendChart') }
    if ('requestIdleCallback' in window) {
      const id = requestIdleCallback(warm, { timeout: 4000 })
      return () => cancelIdleCallback(id)
    }
    const t = setTimeout(warm, 2500)
    return () => clearTimeout(t)
  }, [])
  const warmDistrict = (code) => () => { loadDocs([code]).catch(() => {}) }

  // Name matches first (starts-with before contains); county matches only
  // on prefix, so "ath" finds Athens without dragging in all of Marathon.
  const q = query.trim().toLowerCase()
  const byLabel = q
    ? districts
        .filter((d) => d.label.toLowerCase().includes(q))
        .sort((a, b) => b.label.toLowerCase().startsWith(q) - a.label.toLowerCase().startsWith(q))
    : []
  const byCounty = q
    ? districts.filter((d) => !byLabel.includes(d) && d.county.toLowerCase().startsWith(q))
    : []
  const matches = [...byLabel, ...byCounty].slice(0, 8)

  const wiSeries = (topicId, metric) => ({
    key: 'state',
    label: 'Wisconsin',
    color: COLORS.district,
    width: 2.8,
    cells: seriesFromDoc(state, topicId, metric),
  })
  const gradMeta = TOPICS.find((t) => t.id === 'graduation').metrics.grad_rate_4yr
  const nationCells = metricSeries(NATIONAL_DOC, 'graduation', 'grad_rate_4yr', gradMeta)

  // Marathon leads (the flagship county), the rest alphabetical.
  const counties = [...new Set(districts.map((d) => d.county))]
    .sort((a, b) => (a === 'Marathon' ? -1 : b === 'Marathon' ? 1 : a.localeCompare(b)))
  const selected = county === 'all' || counties.includes(county) ? county : 'Marathon'
  const shownCounties = selected === 'all' ? counties : [selected]

  const enrollLatests = districts.map((d) => d.summary.latest.total_enrollment)
    .filter((l) => l && !l.suppressed)
  const enrollYear = enrollLatests.map((l) => l.year).sort().at(-1)
  const combined = enrollLatests.filter((l) => l.year === enrollYear)
    .reduce((sum, l) => sum + l.value, 0)

  const act = regionRange(districts, 'composite_avg')
  const grad = regionRange(districts, 'grad_rate_4yr')
  const abs = regionRange(districts, 'chronic_absenteeism_rate')

  return (
    <div className="landing">
      <p className="lede">
        How are central Wisconsin's public schools doing? Explore test scores
        from third grade through the ACT, graduation, attendance, enrollment,
        spending and referendum history for {districts.length} districts — and
        their individual schools — across Marathon County and its eight
        neighbors. Every number comes from Wisconsin DPI data, set against the
        statewide picture.
      </p>

      <div className="headline-grid">
        <HeadlineCard
          title={`Students enrolled (${fmtYear(enrollYear)})`}
          big={combined.toLocaleString('en-US')}
          sub={`across ${districts.length} districts in 9 counties`}
          spark={cellValues(regionEnrollmentCells(districts))}
          onExpand={() => setExpanded({
            title: 'Students enrolled — regional total',
            subtitle: `Combined enrollment across all ${districts.length} districts`,
            topicId: 'enrollment',
            kind: 'count',
            seriesList: [{
              key: 'region', label: `Region (${districts.length} districts)`,
              color: COLORS.district, width: 2.8,
              cells: regionEnrollmentCells(districts),
            }],
          })}
        />
        {act && (
          <HeadlineCard
            title={`ACT composite (${fmtYear(act.year)})`}
            big={`${fmtValue(act.min, 'score')}–${fmtValue(act.max, 'score')}`}
            sub={`regional range
Wisconsin ${fmtLatest(stateLatest(state, 'act', 'composite_avg'), 'score')}`}
            spark={stateTrend(state, 'act', 'composite_avg')}
            onExpand={() => setExpanded({
              title: 'ACT composite — Wisconsin',
              subtitle: 'Statewide average, grade-11 census ACT',
              topicId: 'act',
              kind: 'score',
              seriesList: [wiSeries('act', 'composite_avg')],
            })}
          />
        )}
        {grad && (
          <HeadlineCard
            title={`4-year graduation (${fmtYear(grad.year)})`}
            big={`${fmtValue(grad.min, 'percent')}–${fmtValue(grad.max, 'percent')}`}
            sub={`regional range
Wisconsin ${fmtLatest(stateLatest(state, 'graduation', 'grad_rate_4yr'), 'percent')}`}
            spark={stateTrend(state, 'graduation', 'grad_rate_4yr')}
            onExpand={() => setExpanded({
              title: '4-year graduation — Wisconsin & U.S.',
              subtitle: 'Regular diploma, 4-year adjusted cohort rate',
              topicId: 'graduation',
              kind: 'percent',
              seriesList: [
                { key: 'nation', label: 'United States', color: '#55524A', dash: '2 4', width: 1.5, cells: nationCells },
                wiSeries('graduation', 'grad_rate_4yr'),
              ],
            })}
          />
        )}
        {abs && (
          <HeadlineCard
            title={`Chronically absent (${fmtYear(abs.year)})`}
            big={`${fmtValue(abs.min, 'percent')}–${fmtValue(abs.max, 'percent')}`}
            sub={`regional range
Wisconsin ${fmtLatest(stateLatest(state, 'absenteeism', 'chronic_absenteeism_rate'), 'percent')}`}
            spark={stateTrend(state, 'absenteeism', 'chronic_absenteeism_rate')}
            onExpand={() => setExpanded({
              title: 'Chronic absenteeism — Wisconsin',
              subtitle: 'Students absent more than 10% of enrolled days',
              topicId: 'absenteeism',
              kind: 'percent',
              seriesList: [wiSeries('absenteeism', 'chronic_absenteeism_rate')],
            })}
          />
        )}
      </div>
      <p className="spark-note">Small lines show the statewide trend (regional total for enrollment) — tap a card for the full chart.</p>

      {expanded && (
        <Suspense fallback={<div className="loading" role="status">Loading chart…</div>}>
          <KpiModal {...expanded} onClose={() => setExpanded(null)} />
        </Suspense>
      )}

      <h2 className="section-heading">Pick a district</h2>
      <div className="picker-row">
        <div className="county-picker">
          <label htmlFor="county-select">County</label>
          <select
            id="county-select"
            value={selected}
            onChange={(e) => setCountyHash(e.target.value)}
          >
            {counties.map((c) => (
              <option key={c} value={c}>
                {c} · {districts.filter((d) => d.county === c).length} districts
              </option>
            ))}
            <option value="all">All {counties.length} counties · {districts.length} districts</option>
          </select>
        </div>
        <input
          className="district-search"
          type="search"
          placeholder="…or search all 47 districts"
          aria-label="Search districts by name or county"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>
      <p className="visually-hidden" role="status">
        {q ? `${matches.length} district${matches.length === 1 ? '' : 's'} match` : ''}
      </p>
      {q && (
        <div className="search-results" role="list">
          {matches.map((d) => (
            <a key={d.dpi_code} role="listitem" className="pill search-hit" href={`#/${d.dpi_code}`}>
              {d.label} <span className="search-hit-county">{d.county}</span>
            </a>
          ))}
          {!matches.length && <span className="search-empty">No district matches "{query.trim()}"</span>}
        </div>
      )}

      {shownCounties.map((county) => {
        const local = districts.filter((d) => d.county === county)
        const countyEnroll = local
          .map((d) => d.summary.latest.total_enrollment)
          .filter((l) => l && !l.suppressed && l.year === enrollYear)
          .reduce((sum, l) => sum + l.value, 0)
        return (
          <section key={county} className="county-section">
            <div className="county-head">
              <h3>{county} County</h3>
              <span className="county-meta">
                {local.length} district{local.length === 1 ? '' : 's'} ·{' '}
                {countyEnroll.toLocaleString('en-US')} students
              </span>
            </div>
            <div className="district-grid">
              {local.map((d) => {
                const s = d.summary
                const trend = Object.keys(s.enrollment_trend).sort().map((y) => s.enrollment_trend[y])
                return (
                  <a
                    key={d.dpi_code}
                    className="district-card"
                    href={`#/${d.dpi_code}`}
                    onPointerEnter={warmDistrict(d.dpi_code)}
                    onFocus={warmDistrict(d.dpi_code)}
                    onTouchStart={warmDistrict(d.dpi_code)}
                    style={ACCENTS[d.dpi_code] ? { borderLeftColor: ACCENTS[d.dpi_code] } : undefined}
                  >
                    <div className="district-card-head">
                      {LOGOS[d.dpi_code] && (
                        <span className="logo-chip">
                          <img src={LOGOS[d.dpi_code]} alt="" />
                        </span>
                      )}
                      <div className="district-card-name">{d.label}</div>
                    </div>
                    <dl className="district-card-stats">
                      <div><dt>Enrollment</dt><dd>{fmtLatest(s.latest.total_enrollment, 'count')}</dd></div>
                      <div><dt>ACT</dt><dd>{fmtLatest(s.latest.composite_avg, 'score')}</dd></div>
                      <div><dt>Grad rate</dt><dd>{fmtLatest(s.latest.grad_rate_4yr, 'percent')}</dd></div>
                    </dl>
                    <div className="district-card-spark">
                      <Sparkline values={trend} color={ACCENTS[d.dpi_code] ?? '#3A867C'} />
                      <span className="spark-caption">enrollment since ’05</span>
                    </div>
                  </a>
                )
              })}
            </div>
          </section>
        )
      })}
    </div>
  )
}
