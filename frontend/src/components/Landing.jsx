import { Suspense, lazy, useEffect, useState } from 'react'
import Loading from './Loading'
import { loadDocs } from '../lib/data'
import { searchIndex } from '../lib/search'
import { COLORS, TOPICS, fmtValue, fmtYear } from '../lib/meta'
import { ACCENTS, LOGOS } from '../lib/logos'
import { NATIONAL_DOC, metricSeries } from '../lib/series'
import { seriesFromDoc } from '../lib/chartData'
import { indexedTrends } from '../lib/spark'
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

// The footnote under the cards names one year per stat. A district whose
// newest figure is older than that says so on the card, rather than
// passing an old number off as current.
function older(latest, year) {
  if (!latest || !year || latest.year === year) return null
  return <span className="stat-older"> ’{latest.year.slice(2, 4)}–{latest.year.slice(5)}</span>
}

// {year,value,suppressed} latests across districts -> min-max at the newest
// common year, suppressed/absent excluded.
function regionRange(districts, metric) {
  const rows = districts
    .map((d) => ({ d, l: d.summary.latest[metric] }))
    .filter(({ l }) => l && !l.suppressed)
  if (!rows.length) return null
  const year = rows.map(({ l }) => l.year).sort().at(-1)
  const current = rows.filter(({ l }) => l.year === year).sort((a, b) => a.l.value - b.l.value)
  const values = current.map(({ l }) => l.value)
  const mid = Math.floor(values.length / 2)
  // The median says where a typical district sits; the ends of the range
  // are often very small districts.
  const median = values.length % 2 ? values[mid] : (values[mid - 1] + values[mid]) / 2
  const who = ({ d, l }) => ({ label: d.label, code: d.dpi_code, value: l.value })
  return { year, min: values[0], max: values.at(-1), median,
    lowest: who(current[0]), highest: who(current.at(-1)), n: values.length }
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
// in embeds. Marathon (the flagship) is the default for a first visit.
// The choice is also remembered across visits, so a Wood County reader
// lands on Wood County next time. An explicit ?county= in the URL always
// wins. Storage can be blocked inside a third-party iframe — then the
// picker simply doesn't remember.
const SEARCH_LIMIT = 8
const COUNTY_KEY = 'wpr-education:county'
const storedCounty = () => {
  try { return window.localStorage.getItem(COUNTY_KEY) ?? '' } catch { return '' }
}
const setCountyHash = (county) => {
  try { window.localStorage.setItem(COUNTY_KEY, county) } catch { /* not remembered */ }
  // Always explicit, Marathon included: with another county remembered, a
  // bare '#/' would show that one, so picking Marathon must say so.
  window.location.hash = `#/?county=${encodeURIComponent(county)}`
}

// "18.8–21.06" for a multi-district county, a single figure for one.
function rangeText(range, kind) {
  if (!range) return null
  return range.min === range.max
    ? fmtValue(range.min, kind)
    : `${fmtValue(range.min, kind)}–${fmtValue(range.max, kind)}`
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

  const q = query.trim()
  const allMatches = searchIndex(districts, q, Infinity)
  const matches = allMatches.slice(0, SEARCH_LIMIT)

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
  const validCounty = (c) => c === 'all' || counties.includes(c)
  const remembered = storedCounty()
  const selected = validCounty(county) ? county : validCounty(remembered) ? remembered : 'Marathon'
  const shownCounties = selected === 'all' ? counties : [selected]

  const enrollLatests = districts.map((d) => d.summary.latest.total_enrollment)
    .filter((l) => l && !l.suppressed)
  const enrollYear = enrollLatests.map((l) => l.year).sort().at(-1)
  const combined = enrollLatests.filter((l) => l.year === enrollYear)
    .reduce((sum, l) => sum + l.value, 0)

  // Regional enrollment change, first reported year to newest.
  const regionCells = regionEnrollmentCells(districts)
  const regionYears = Object.keys(regionCells).sort()
  const enrollChange = regionYears.length > 1
    ? `${fmtValue(Math.round((regionCells[regionYears.at(-1)].value / regionCells[regionYears[0]].value - 1) * 1000) / 10, 'percent-change')} since ${fmtYear(regionYears[0])}`
    : ''

  // Every card's enrollment line on one scale: percent of the district's
  // own first year, with a vertical range shared by the whole roster — so a
  // 1% dip looks like a 1% dip and a 35% drop looks like one. (Scaled to
  // its own range, every line filled its box and looked equally steep.)
  const trends = indexedTrends(districts.map((d) => d.summary.enrollment_trend))
  const trendOf = (d) => trends.series[districts.indexOf(d)]

  const act = regionRange(districts, 'composite_avg')
  const grad = regionRange(districts, 'grad_rate_4yr')
  const abs = regionRange(districts, 'chronic_absenteeism_rate')
  const wiAct = stateLatest(state, 'act', 'composite_avg')
  const wiGrad = stateLatest(state, 'graduation', 'grad_rate_4yr')

  return (
    <div className="landing">
      <p className="lede">
        How are central Wisconsin's public schools doing? Explore test scores
        from third grade through the ACT, graduation, attendance, enrollment,
        spending and referendum history for {districts.length} districts — and
        their individual schools — across {counties.length} central Wisconsin
        counties. Every number comes from Wisconsin DPI data, set against the
        statewide picture.
      </p>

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
          placeholder="…or search a district or school"
          aria-label="Search districts and schools by name, or districts by county"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            // Enter opens the top result; Escape clears.
            if (e.key === 'Enter' && matches.length) window.location.hash = matches[0].href
            if (e.key === 'Escape') setQuery('')
          }}
        />
      </div>
      <p className="visually-hidden" role="status">
        {q ? `${allMatches.length} result${allMatches.length === 1 ? '' : 's'}${matches.length ? `. Press Enter to open ${matches[0].label}.` : ''}` : ''}
      </p>
      {q && (
        <div className="search-results" role="list">
          {matches.map((h) => (
            <a key={h.key} role="listitem" className="pill search-hit" href={h.href}>
              {h.label} <span className="search-hit-county">{h.kind === 'school' ? `school · ${h.sub}` : h.sub}</span>
            </a>
          ))}
          {matches.length > 0 && (
            <span className="search-empty">
              {allMatches.length > matches.length
                ? `Showing ${matches.length} of ${allMatches.length} — keep typing to narrow. `
                : ''}
              Enter opens {matches[0].label}.
            </span>
          )}
          {!matches.length && (
            <span className="search-empty">
              No district or school matches "{q}" — try fewer letters, or a county name.
            </span>
          )}
        </div>
      )}

      {shownCounties.map((county) => {
        const local = districts.filter((d) => d.county === county)
        const countyEnroll = local
          .map((d) => d.summary.latest.total_enrollment)
          .filter((l) => l && !l.suppressed && l.year === enrollYear)
          .reduce((sum, l) => sum + l.value, 0)
        // The headline cards above stay region-wide; this line gives the
        // selected county its own spread.
        const countyAct = rangeText(regionRange(local, 'composite_avg'), 'score')
        const countyGrad = rangeText(regionRange(local, 'grad_rate_4yr'), 'percent')
        return (
          <section key={county} className="county-section">
            <div className="county-head">
              <h3>{county} County</h3>
              <span className="county-meta">
                {local.length} district{local.length === 1 ? '' : 's'} ·{' '}
                {countyEnroll.toLocaleString('en-US')} students
                {countyAct && <> · ACT {countyAct}</>}
                {countyGrad && <> · graduation {countyGrad}</>}
              </span>
            </div>
            <div className="district-grid">
              {local.map((d) => {
                const s = d.summary
                // Say what the sparkline shows: the change from the first
                // reported year to the newest (suppressed years skipped).
                const trendYears = Object.keys(s.enrollment_trend).sort()
                  .filter((y) => s.enrollment_trend[y] != null)
                const first = s.enrollment_trend[trendYears[0]]
                const last = s.enrollment_trend[trendYears.at(-1)]
                const change = trendYears.length > 1 && first
                  ? fmtValue(Math.round((last / first - 1) * 1000) / 10, 'percent-change')
                  : null
                const since = trendYears.length ? `’${trendYears[0].slice(2, 4)}` : ''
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
                      <div><dt>Enrollment</dt><dd>{fmtLatest(s.latest.total_enrollment, 'count')}{older(s.latest.total_enrollment, enrollYear)}</dd></div>
                      <div><dt>ACT</dt><dd>{fmtLatest(s.latest.composite_avg, 'score')}{older(s.latest.composite_avg, act?.year)}</dd></div>
                      <div><dt>Grad rate</dt><dd>{fmtLatest(s.latest.grad_rate_4yr, 'percent')}{older(s.latest.grad_rate_4yr, grad?.year)}</dd></div>
                    </dl>
                    <div className="district-card-spark">
                      <Sparkline values={trendOf(d)} domain={trends.domain} height={40} color={ACCENTS[d.dpi_code] ?? '#3A867C'} />
                      <span className="spark-caption">
                        {change ? <>enrollment<br /><strong>{change}</strong> since {since}</> : `enrollment since ${since}`}
                      </span>
                    </div>
                  </a>
                )
              })}
            </div>
            <p className="card-years">
              Enrollment is {fmtYear(enrollYear)}
              {act && <>; ACT {fmtYear(act.year)}</>}
              {grad && <>; graduation rate {fmtYear(grad.year)}</>}
              . Enrollment trend lines share one scale, so steeper means a bigger change.
              {(wiAct || wiGrad) && (
                <>
                  {' '}Wisconsin, for comparison:
                  {wiAct && !wiAct.suppressed && <> ACT {fmtValue(wiAct.value, 'score')}</>}
                  {wiAct && wiGrad && ','}
                  {wiGrad && !wiGrad.suppressed && <> graduation rate {fmtValue(wiGrad.value, 'percent')}</>}.
                </>
              )}
              {local.some((d) => !d.summary.latest.composite_avg || !d.summary.latest.grad_rate_4yr)
                && ' A dash means the district has no such data (a K–8 district has no ACT).'}
            </p>
          </section>
        )
      })}
      {/* Regional context comes after the reader's own district: most
          people arrive looking for one place, and on a phone these four
          cards used to push the picker a full screen down. */}
      <h2 className="section-heading region-heading">The region at a glance</h2>
      <div className="headline-grid">
        <HeadlineCard
          title={`Students enrolled (${fmtYear(enrollYear)})`}
          big={combined.toLocaleString('en-US')}
          sub={`across ${districts.length} districts in ${counties.length} counties
${enrollChange}`}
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
            sub={`range · median ${fmtValue(Math.round(act.median * 10) / 10, 'score')}
Wisconsin ${fmtLatest(stateLatest(state, 'act', 'composite_avg'), 'score')}`}
            spark={stateTrend(state, 'act', 'composite_avg')}
            onExpand={() => setExpanded({
              title: 'ACT composite — Wisconsin',
              subtitle: 'Statewide average, grade-11 census ACT',
              topicId: 'act',
              kind: 'score',
              extremes: { range: act, kind: 'score' },
              seriesList: [wiSeries('act', 'composite_avg')],
            })}
          />
        )}
        {grad && (
          <HeadlineCard
            title={`4-year graduation (${fmtYear(grad.year)})`}
            big={`${fmtValue(grad.min, 'percent')}–${fmtValue(grad.max, 'percent')}`}
            sub={`range · median ${fmtValue(Math.round(grad.median * 10) / 10, 'percent')}
Wisconsin ${fmtLatest(stateLatest(state, 'graduation', 'grad_rate_4yr'), 'percent')}`}
            spark={stateTrend(state, 'graduation', 'grad_rate_4yr')}
            onExpand={() => setExpanded({
              title: '4-year graduation — Wisconsin & U.S.',
              subtitle: 'Regular diploma, 4-year adjusted cohort rate',
              topicId: 'graduation',
              kind: 'percent',
              extremes: { range: grad, kind: 'percent' },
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
            sub={`range · median ${fmtValue(Math.round(abs.median * 10) / 10, 'percent')}
Wisconsin ${fmtLatest(stateLatest(state, 'absenteeism', 'chronic_absenteeism_rate'), 'percent')}`}
            spark={stateTrend(state, 'absenteeism', 'chronic_absenteeism_rate')}
            onExpand={() => setExpanded({
              title: 'Chronic absenteeism — Wisconsin',
              subtitle: 'Students absent more than 10% of enrolled days',
              topicId: 'absenteeism',
              kind: 'percent',
              extremes: { range: abs, kind: 'percent' },
              seriesList: [wiSeries('absenteeism', 'chronic_absenteeism_rate')],
            })}
          />
        )}
      </div>
      <p className="spark-note">Small lines show the statewide trend (regional total for enrollment) — tap a card for the full chart.</p>

      {expanded && (
        <Suspense fallback={<Loading label="Loading chart…" />}>
          <KpiModal {...expanded} onClose={() => setExpanded(null)} />
        </Suspense>
      )}

    </div>
  )
}
