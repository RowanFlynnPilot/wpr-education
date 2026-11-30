// Y-axis for score, count, dollar and percent-change charts: round ticks
// on a 1 / 2 / 2.5 / 5 step, at most ~5 intervals, both ends snapped to the
// step. Left to itself the chart library divides the data range evenly and
// prints ticks like 18.2, 18.9, 19.6. (Percent charts have their own axis,
// clamped to 0-100 — see percentAxis in TrendChart.)
//
// `integer` keeps steps whole, for counts of students.
export function niceAxis(values, { maxIntervals = 5, integer = false } = {}) {
  if (!values.length) return null
  let lo = Math.min(...values)
  let hi = Math.max(...values)
  if (lo === hi) {
    const pad = Math.abs(lo) * 0.05 || 1
    lo -= pad
    hi += pad
  }
  const mag = 10 ** Math.floor(Math.log10((hi - lo) / maxIntervals))
  const candidates = [1, 2, 2.5, 5, 10, 20, 25, 50, 100]
    .map((m) => m * mag)
    .filter((s) => !integer || (s >= 1 && Number.isInteger(s)))
  const intervals = (s) => Math.ceil(hi / s - 1e-9) - Math.floor(lo / s + 1e-9)
  const step = candidates.find((s) => intervals(s) <= maxIntervals) ?? candidates.at(-1) ?? 1
  const clean = (n) => Number(n.toFixed(6))
  const min = clean(Math.floor(lo / step + 1e-9) * step)
  const max = clean(Math.ceil(hi / step - 1e-9) * step)
  const ticks = []
  for (let t = min; t <= max + step * 1e-6; t += step) ticks.push(clean(t))
  return { domain: [min, max], ticks }
}
