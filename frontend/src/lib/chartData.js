import { breaksFor } from './meta'

// A "series" is one line on a trend chart: a district doc (or the state
// doc) reduced to {year: cell} for one topic+metric.
export function seriesFromDoc(doc, topicId, metric) {
  const years = doc.topics[topicId] ?? {}
  const out = {}
  for (const [year, metrics] of Object.entries(years)) {
    if (metric in metrics) out[year] = metrics[metric]
  }
  return out
}

// Derived view: percent change vs the series' first non-suppressed year.
// Suppressed cells stay suppressed; the base year itself reads 0%.
export function pctChangeSeries(cells) {
  const years = Object.keys(cells).sort()
  const baseYear = years.find((y) => !cells[y].suppressed)
  if (!baseYear) return { ...cells }
  const base = cells[baseYear].value
  const out = {}
  for (const y of years) {
    out[y] = cells[y].suppressed
      ? cells[y]
      : { value: Math.round((cells[y].value / base - 1) * 1000) / 10, suppressed: false }
  }
  return out
}

// Comparability breaks split every series into visually separate segments:
// the break's school_year is the FIRST year of the new regime. Returns the
// segment index for a year given the sorted break years of the topic.
function segmentIndex(year, breakYears) {
  let seg = 0
  for (const by of breakYears) {
    if (year >= by) seg += 1
  }
  return seg
}

// Build recharts rows plus the list of dataKeys per input series.
//
// seriesList: [{key, cells: {year: cell}}]
// Returns {rows, seriesKeys: {key: [segmented dataKeys]}, years}
// Rows carry `${key}__s${n}` numeric values (null when suppressed/absent)
// and `${key}__sup` booleans so tooltips can say "suppressed" honestly.
// The x-axis year domain is the union of all data years AND every break /
// annotation year for the topic, so annotations for years with no data yet
// (e.g. the 2025-26 Enhanced ACT notes) still render.
export function buildChart(topicId, seriesList) {
  return buildChartWithBreaks(breaksFor(topicId), seriesList)
}

// Split out so the segmentation mechanism stays testable even when no
// configured break currently uses type comparability_break (none does
// today — the 2023-24 cut-score entry became an annotation because the
// charted ACT metrics are averages — but Forward Exam proficiency
// metrics would revive it).
export function buildChartWithBreaks(topicBreaks, seriesList) {
  const breakYears = topicBreaks
    .filter((b) => b.type === 'comparability_break')
    .map((b) => b.school_year)
    .sort()

  const yearSet = new Set(topicBreaks.map((b) => b.school_year))
  for (const s of seriesList) {
    for (const year of Object.keys(s.cells)) yearSet.add(year)
  }
  const years = [...yearSet].sort()

  const seriesKeys = {}
  for (const s of seriesList) {
    const segs = new Set(
      Object.keys(s.cells).map((y) => segmentIndex(y, breakYears)),
    )
    seriesKeys[s.key] = [...segs].sort().map((n) => `${s.key}__s${n}`)
  }

  const rows = years.map((year) => {
    const row = { year }
    for (const s of seriesList) {
      const cell = s.cells[year]
      if (cell) {
        row[`${s.key}__s${segmentIndex(year, breakYears)}`] = cell.value
        row[`${s.key}__sup`] = cell.suppressed
      }
    }
    return row
  })

  return { rows, seriesKeys, years, topicBreaks }
}

// Years where the given district's cells are suppressed, for the
// plain-language note under the chart.
export function suppressedYears(cells) {
  return Object.entries(cells)
    .filter(([, cell]) => cell.suppressed)
    .map(([year]) => year)
    .sort()
}

// Whether a series has anything to draw: 'ok' (at least one real value),
// 'suppressed' (cells exist but every one is redacted) or 'none' (DPI
// reports nothing). A chart must say which — a missing line with no
// explanation reads as a bug, and "no data" is not the same claim as
// "withheld for privacy".
export function seriesStatus(cells) {
  const all = Object.values(cells)
  if (!all.length) return 'none'
  return all.some((c) => !c.suppressed) ? 'ok' : 'suppressed'
}

// The sentence shown when the page's own district or school has no line.
export function emptySeriesText(status, metricLabel, name, othersDrawn) {
  const why = status === 'suppressed'
    ? `Every “${metricLabel}” figure for ${name} is suppressed for student privacy`
    : `DPI reports no “${metricLabel}” figures for ${name}`
  return othersDrawn
    ? `${why}, so ${name} has no line here. The other lines are shown for context.`
    : `${why}, so there is no chart to draw.`
}

// Row years for a chart's number table, newest first: every year any
// series reports, plus methodology-marker years that fall inside that span
// with no data of their own (Forward's cancelled 2019-20) — otherwise the
// table skips from 2020-21 to 2018-19 without a word.
export function tableYears(seriesList, breaks = []) {
  const years = new Set(seriesList.flatMap((s) => Object.keys(s.cells)))
  if (!years.size) return []
  const sorted = [...years].sort()
  const first = sorted[0]
  const last = sorted[sorted.length - 1]
  for (const b of breaks) {
    if (b.school_year > first && b.school_year < last) years.add(b.school_year)
  }
  return [...years].sort().reverse()
}
