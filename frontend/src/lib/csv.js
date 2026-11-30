// Per-chart CSV export: exactly the series the reader is looking at, in a
// file that still explains itself after it leaves the page.
//
// - Suppressed cells export as the word "suppressed" — never blank, never 0
//   — so downstream spreadsheets can't mistake redaction for data.
// - metric / unit / source columns repeat on every row. Redundant on
//   purpose: the file stays one tidy table (no comment lines for a parser
//   to trip on) and a row pasted elsewhere still says what it measures.
// - data_as_of: the refresh date. DPI revises old years, so a saved file
//   has to say which pull it came from.
// - breaks: the topic's methodology entries. A methodology_note column
//   carries each year's note, and a hard comparability break says so in
//   words — a spreadsheet has no dashed line to stop a subtraction.

import { tableYears } from './chartData'

const UNITS = {
  percent: 'percent',
  'percent-change': 'percent change',
  score: 'score',
  count: 'count',
  dollars: 'US dollars',
}

// Text that a spreadsheet would run as a formula (=, +, @, or a leading
// minus that isn't a number) gets a leading apostrophe. Ballot questions
// are DPI free text; nothing we publish should execute on open. Real
// numbers pass through as numbers, negative ones included.
function esc(field) {
  let s = String(field)
  if (typeof field === 'string' && /^[=+@\t\r]|^-(?!\d)/.test(s)) s = `'${s}`
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

export function chartCSV(seriesList, { breaks = [], metric, kind, source, asOf } = {}) {
  // Same rows as the on-page table (oldest first here): a marker year with
  // no data still gets its row, so its methodology note isn't lost.
  const years = tableYears(seriesList, breaks).reverse()
  const meta = [
    metric && ['metric', metric],
    kind && ['unit', UNITS[kind] ?? kind],
  ].filter(Boolean)
  const tail = [
    breaks.length && ['methodology_note', null],
    source && ['source', source],
    asOf && ['data_as_of', asOf],
  ].filter(Boolean)
  const header = ['school_year', ...meta.map((m) => m[0]), ...seriesList.map((s) => s.label),
    ...tail.map((t) => t[0])]
  const rows = years.map((year) => [
    year,
    ...meta.map((m) => m[1]),
    ...seriesList.map((s) => {
      const cell = s.cells[year]
      if (!cell) return ''
      return cell.suppressed ? 'suppressed' : cell.value
    }),
    ...tail.map(([name, value]) => (name === 'methodology_note'
      ? noteFor(breaks, year)
      : value)),
  ])
  return [header, ...rows].map((r) => r.map(esc).join(',')).join('\n') + '\n'
}

// Referenda export: one row per ballot question, oldest first. Blank
// amount = DPI has none on file (not a $0 question); blank votes = not
// filed. The table on the page shows only the yes share — the CSV carries
// the counts behind it.
export function referendaCSV(events, district, source, asOf) {
  const header = ['vote_date', 'district', 'type_code', 'type', 'question', 'amount_usd', 'status',
    'yes_votes', 'no_votes', 'source', ...(asOf ? ['data_as_of'] : [])]
  const rows = events.map((e) => [
    e.vote_date, district, e.type_code ?? '', e.type, e.brief ?? '', e.amount || '', e.status,
    e.yes_votes ?? '', e.no_votes ?? '', source, ...(asOf ? [asOf] : []),
  ])
  return [header, ...rows].map((r) => r.map(esc).join(',')).join('\n') + '\n'
}

const noteFor = (breaks, year) => breaks.filter((b) => b.school_year === year).map((b) =>
  b.type === 'comparability_break' ? `${b.label} - NOT COMPARABLE with earlier years` : b.label).join('; ')

// Everything on a district or school page in one tidy file: one row per
// topic x metric x school year. Reported metrics only — derived views
// (percent change since the first year) are arithmetic on these rows and
// are left out. `compare` adds the page's comparison figure (Wisconsin for
// a district, the district for a school) as a second value column.
export function allDataCSV({ doc, name, compare, topics, breaksFor, sourceFor, asOf }) {
  const header = ['name', 'topic', 'metric', 'metric_id', 'unit', 'school_year', 'value',
    ...(compare ? [compare.label] : []), 'methodology_note', 'source', 'data_as_of']
  const out = (cell) => (!cell ? '' : cell.suppressed ? 'suppressed' : cell.value)
  const rows = []
  for (const topic of topics) {
    const years = doc.topics[topic.id] ?? {}
    for (const [metricId, meta] of Object.entries(topic.metrics)) {
      if (meta.derivedFrom) continue
      const breaks = breaksFor(topic.id, metricId)
      for (const year of Object.keys(years).sort()) {
        if (!(metricId in years[year])) continue
        rows.push([
          name, topic.label, meta.label, metricId, UNITS[meta.kind] ?? meta.kind, year,
          out(years[year][metricId]),
          ...(compare ? [out(compare.doc.topics[topic.id]?.[year]?.[metricId])] : []),
          noteFor(breaks, year), sourceFor(topic), asOf,
        ])
      }
    }
  }
  return [header, ...rows].map((r) => r.map(esc).join(',')).join('\n') + '\n'
}

// Lowercase, hyphenated, ASCII-only file name piece.
export const slugify = (text) => text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

export function downloadCSV(filename, text) {
  // Leading BOM so Excel reads the file as UTF-8 (labels carry en dashes
  // and apostrophes that otherwise turn to mojibake).
  const url = URL.createObjectURL(new Blob(['\ufeff', text], { type: 'text/csv;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}
