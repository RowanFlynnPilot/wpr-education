// Shared chart legend. Each entry names a line and, when `kind` is given,
// states that line's newest figure — the chart itself labels only the
// page's own line, so this is where a comparison can be read off without
// hovering (and the only place at all in a story embed or a screenshot).
//
// Where the chart supports focus (onFocus given), each entry is a button:
// hover previews a series (the others dim), and click, tap or Enter/Space
// pins it until pressed again — so the highlight works on touch screens
// and from the keyboard, not just with a mouse. Without onFocus (story
// embeds, KPI modal) entries are plain labels. The first entry is the
// district or school being viewed and is emphasized.
//
// `pinned` / `onPin` let a parent own the pin, so the legend under a chart
// and the one in its expanded dialog agree; without them it is local.
import { useState } from 'react'
import { legendValue, seriesStatus } from '../lib/chartData'
import { fmtValue, fmtYear } from '../lib/meta'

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

// A legend entry with no line behind it says why; otherwise it carries
// the newest figure, with its year whenever that isn't the primary's.
function Label({ s, kind, refYear }) {
  const status = s.cells ? seriesStatus(s.cells) : 'ok'
  if (status !== 'ok') {
    return (
      <>
        {s.label}
        <span className="legend-none"> ({status === 'suppressed' ? 'suppressed' : 'no data'})</span>
      </>
    )
  }
  const latest = kind && s.cells ? legendValue(s.cells) : null
  if (!latest) return s.label
  return (
    <>
      {s.label}
      <span className="legend-value">
        {' '}{latest.suppressed ? 'suppressed' : fmtValue(latest.value, kind)}
        {latest.year !== refYear && <span className="legend-year"> ({fmtYear(latest.year)})</span>}
      </span>
    </>
  )
}

export default function ChartLegend({ series, onFocus, kind, pinned: pinnedProp, onPin }) {
  const [localPinned, setLocalPinned] = useState(null)
  const pinned = onPin ? pinnedProp : localPinned
  const setPinned = onPin ?? setLocalPinned
  // A pinned series can disappear (metric switch, peer removed): ignore it.
  const pin = series.some((s) => s.key === pinned) ? pinned : null
  const refYear = kind && series[0]?.cells ? legendValue(series[0].cells)?.year : undefined

  if (!onFocus || series.length < 2) {
    return (
      <div className="chart-legend">
        {series.map((s, i) => (
          <span key={s.key} className={`legend-item${i === 0 ? ' primary' : ''}`}>
            <Swatch s={s} />
            <span><Label s={s} kind={kind} refYear={refYear} /></span>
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
          title={pin === s.key ? 'Showing this line — click to show all' : 'Highlight this line'}
          onClick={() => toggle(s.key)}
          onMouseEnter={() => onFocus(s.key)}
          onMouseLeave={() => onFocus(pin)}
          onFocus={() => onFocus(s.key)}
          onBlur={() => onFocus(pin)}
        >
          <Swatch s={s} />
          <span><Label s={s} kind={kind} refYear={refYear} /></span>
        </button>
      ))}
    </div>
  )
}
