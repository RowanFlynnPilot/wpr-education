// Year-over-year change for a scorecard tile: the newest figure against
// the school year immediately before it. Returns null whenever that
// comparison would be dishonest or impossible:
//   - either year is suppressed (never compute around a redaction),
//   - the prior school year is missing (a gap is not "one year"),
//   - a hard comparability break lands on the newest year (the two
//     figures are measured differently).
// Deliberately neutral wording — "+"/"−" only, no good/bad framing.

const prevYear = (year) => {
  const start = Number(year.slice(0, 4)) - 1
  return `${start}-${String((start + 1) % 100).padStart(2, '0')}`
}

const DECIMALS = { percent: 1, score: 2, count: 0, dollars: 0 }

// Change into `year` from the school year immediately before it, for one
// series of cells ({year: {value, suppressed}}). Null under the same rules
// as above. Used by the scorecard (newest year) and the chart tooltip
// (whichever year is under the pointer).
export function cellChange(cells, year, kind, breaks = []) {
  if (!(kind in DECIMALS)) return null
  const prev = prevYear(year)
  const now = cells[year]
  const before = cells[prev]
  if (!now || !before || now.suppressed || before.suppressed) return null
  if (breaks.some((b) => b.type === 'comparability_break' && b.school_year === year)) return null

  const digits = DECIMALS[kind]
  const diff = Number((now.value - before.value).toFixed(digits))
  if (diff === 0) return { from: prev, text: 'unchanged' }
  const n = Math.abs(diff).toLocaleString('en-US', {
    minimumFractionDigits: kind === 'score' ? 1 : 0,
    maximumFractionDigits: digits,
  })
  const sign = diff > 0 ? '+' : '−'
  const body = kind === 'dollars' ? `$${n}` : kind === 'percent' ? `${n} pts` : n
  return { from: prev, text: `${sign}${body}` }
}

export function yearChange(doc, topicId, metric, kind, breaks = []) {
  const years = doc.topics[topicId] ?? {}
  const have = Object.keys(years).filter((y) => metric in years[y]).sort()
  const year = have.at(-1)
  if (!year) return null
  const cells = Object.fromEntries(have.map((y) => [y, years[y][metric]]))
  return cellChange(cells, year, kind, breaks)
}
