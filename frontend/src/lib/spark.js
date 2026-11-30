// Geometry for sparklines, kept out of the component so the two rules
// that matter can be tested:
//   - a year with no figure (null) leaves a gap; its neighbours are not
//     joined across it, and every point keeps its own year's x position;
//   - with a shared `domain`, equal changes draw equal slopes on every card.

export function sparkSegments(values, { w = 96, h = 26, pad = 2, domain } = {}) {
  const real = values.filter((v) => v != null)
  if (!real.length) return []
  const min = domain ? domain[0] : Math.min(...real)
  const max = domain ? domain[1] : Math.max(...real)
  const span = max - min || 1
  const step = values.length > 1 ? (w - pad * 2) / (values.length - 1) : 0
  const segments = []
  let current = null
  values.forEach((v, i) => {
    if (v == null) {
      current = null
      return
    }
    if (!current) {
      current = []
      segments.push(current)
    }
    current.push([
      +(pad + i * step).toFixed(1),
      +(h - pad - ((v - min) / span) * (h - pad * 2)).toFixed(1),
    ])
  })
  return segments
}

// Each district's enrollment as a percent of its own first reported year,
// laid out on the region's full list of years (null where the district has
// no figure), plus the one [min, max] all of them share.
export function indexedTrends(trends) {
  const years = [...new Set(trends.flatMap((t) => Object.keys(t)))].sort()
  const series = trends.map((t) => {
    const first = years.map((y) => t[y]).find((v) => v != null)
    return years.map((y) => (t[y] == null || !first ? null : (t[y] / first) * 100))
  })
  const all = series.flat().filter((v) => v != null)
  return { years, series, domain: all.length ? [Math.min(...all), Math.max(...all)] : [0, 100] }
}
