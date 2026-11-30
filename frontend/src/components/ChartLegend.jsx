// Shared chart legend. Where the chart supports focus (onFocus given), each
// entry is a button: hover previews a series (the others dim), and click,
// tap or Enter/Space pins it until pressed again — so the highlight works
// on touch screens and from the keyboard, not just with a mouse. Without
// onFocus (story embeds, KPI modal) entries are plain labels. The first
// entry is the district or school being viewed and is emphasized.
import { useState } from 'react'
import { seriesStatus } from '../lib/chartData'

// A legend entry with no line behind it says why.
function Label({ s }) {
  const status = s.cells ? seriesStatus(s.cells) : 'ok'
  if (status === 'ok') return s.label
  return (
    <>
      {s.label}
      <span className="legend-none"> ({status === 'suppressed' ? 'suppressed' : 'no data'})</span>
    </>
  )
}

function Swatch({ s }) {
  return (
    <span
      className="legend-swatch"
      style={{
        background: s.color,
        height: s.dash ? 0 : undefined,
        borderTop: s.dash ? `2px ${s.key === 'nation' ? 'dotted' : 'dashed'} ${s.color}` : undefined,
      }}
    />
  )
}

export default function ChartLegend({ series, onFocus }) {
  const [pinned, setPinned] = useState(null)
  // A pinned series can disappear (metric switch, peer removed): ignore it.
  const pin = series.some((s) => s.key === pinned) ? pinned : null

  if (!onFocus || series.length < 2) {
    return (
      <div className="chart-legend">
        {series.map((s, i) => (
          <span key={s.key} className={`legend-item${i === 0 ? ' primary' : ''}`}>
            <Swatch s={s} />
            <Label s={s} />
          </span>
        ))}
      </div>
    )
  }

  const toggle = (key) => {
    const next = pin === key ? null : key
    setPinned(next)
    onFocus(next)
  }
  return (
    <div className="chart-legend" role="group" aria-label="Highlight a line">
      {series.map((s, i) => (
        <button
          key={s.key}
          type="button"
          className={`legend-item legend-button${i === 0 ? ' primary' : ''}${pin === s.key ? ' pinned' : ''}`}
          aria-pressed={pin === s.key}
          onClick={() => toggle(s.key)}
          onMouseEnter={() => onFocus(s.key)}
          onMouseLeave={() => onFocus(pin)}
          onFocus={() => onFocus(s.key)}
          onBlur={() => onFocus(pin)}
        >
          <Swatch s={s} />
          <Label s={s} />
        </button>
      ))}
    </div>
  )
}
