import {
  Area,
  CartesianGrid,
  ComposedChart,
  LabelList,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { viewHeight } from '../lib/modal'
import { niceAxis } from '../lib/axis'
import { buildChart, trendSummary } from '../lib/chartData'
import { dollarShort, fmtValue, fmtYear } from '../lib/meta'
import { cellChange } from '../lib/snapshot'

function BreakBadge({ viewBox, n, kind, stack }) {
  const x = viewBox?.x ?? 0
  const cy = 12 + stack * 20
  return (
    <g>
      <circle
        cx={x}
        cy={cy}
        r={8.5}
        fill={kind === 'comparability_break' ? '#8C4A2F' : '#F6F2E9'}
        stroke="#8C4A2F"
        strokeWidth={1.2}
      />
      <text
        x={x}
        y={cy}
        textAnchor="middle"
        dominantBaseline="central"
        fontSize={10}
        fontFamily="'JetBrains Mono', monospace"
        fontWeight={600}
        fill={kind === 'comparability_break' ? '#F6F2E9' : '#8C4A2F'}
      >
        {n}
      </text>
    </g>
  )
}

// Hollow marker on the x-axis baseline at a suppressed year.
function SuppressedMark({ viewBox }) {
  if (!viewBox) return null
  const cy = viewBox.y + viewBox.height
  return (
    <g>
      <circle cx={viewBox.x} cy={cy} r={4} fill="#FDFBF6" stroke="#6B675C" strokeWidth={1.4} />
      <line x1={viewBox.x - 2} y1={cy} x2={viewBox.x + 2} y2={cy} stroke="#6B675C" strokeWidth={1.4} />
    </g>
  )
}

// Hover/tap readout for one school year. Rows read in legend order — the
// district (or school) being viewed first, then peers, Wisconsin, U.S. —
// the reverse of drawing order. Any methodology marker on that year is
// spelled out, so the numbered badge explains itself without scrolling;
// that also gives a year with no data at all (Forward's canceled 2019-20)
// something to say.
function ChartTooltip({ active, label, payload, seriesMeta, kind, breaks = [], showChange = true }) {
  if (!active) return null
  const row = payload?.[0]?.payload ?? {}
  const items = []
  for (const s of [...seriesMeta].reverse()) {
    const entry = payload?.find((p) => p.dataKey.startsWith(`${s.key}__s`) && p.value != null)
    if (entry) {
      items.push({ ...s, text: fmtValue(entry.value, kind) })
    } else if (row[`${s.key}__sup`]) {
      items.push({ ...s, text: 'Suppressed for student privacy', muted: true })
    }
  }
  const notes = breaks
    .map((b, i) => ({ ...b, n: i + 1 }))
    .filter((b) => b.school_year === label)
  if (!items.length && !notes.length) return null
  // How the page's own line moved into this year — only where the two
  // years are honestly comparable (lib/snapshot.js: no gap, no redaction,
  // no hard break between them).
  const primary = seriesMeta[seriesMeta.length - 1]
  const change = showChange && primary ? cellChange(primary.cells, label, kind, breaks) : null
  return (
    <div className="chart-tooltip">
      <div className="chart-tooltip-year">{fmtYear(label)} school year</div>
      {items.map((it, i) => (
        <div key={it.key} className={`chart-tooltip-row${it.key === primary?.key && showChange ? ' primary' : ''}`}>
          {/* Dashed lines get a dashed swatch, as in the legend. */}
          <span
            className="swatch"
            style={it.dash
              ? { background: 'none', height: 0, borderTop: `2px ${it.key === 'nation' ? 'dotted' : 'dashed'} ${it.color}`, borderRadius: 0, width: 12 }
              : { background: it.color }}
          />
          <span className="chart-tooltip-name">{it.label}</span>
          <span className={`chart-tooltip-value${it.muted ? ' muted' : ''}`}>{it.text}</span>
          {it.key === primary?.key && change && (
            <span className="chart-tooltip-change">{change.text} from {fmtYear(change.from)}</span>
          )}
        </div>
      ))}
      {notes.map((b) => (
        <div key={b.id} className="chart-tooltip-note">
          <span className="break-badge">{b.n}</span>
          <span>
            {b.label}
            {b.type === 'comparability_break' && ' — not comparable across this line'}
          </span>
        </div>
      ))}
    </div>
  )
}

// A percent axis that can never read past 0-100% (auto-scaling drew "102%"
// above a 97% graduation rate). Picks the smallest round step that gives
// at most ~5 intervals and snaps both ends to it, clamped to [0, 100].
export function percentAxis(values) {
  if (!values.length) return null
  const lo = Math.min(...values)
  const hi = Math.max(...values)
  const step = [0.5, 1, 2, 5, 10, 20, 25].find((st) => (hi - lo) / st <= 5) ?? 25
  const min = Math.max(0, Math.floor(lo / step) * step)
  let max = Math.min(100, Math.ceil(hi / step) * step)
  if (max === min) max = Math.min(100, min + step)
  const ticks = []
  for (let t = min; t <= max + 1e-9; t += step) ticks.push(+t.toFixed(1))
  return { domain: [min, max], ticks }
}

// Compact numeric label for on-chart value annotations: unit lives on the
// axis, so points carry just the number.
function shortNum(v, kind) {
  if (v == null) return ''
  if (kind === 'count') return v.toLocaleString('en-US').replace('-', '−')
  if (kind === 'dollars') return dollarShort(v)
  if (kind === 'score') {
    // ACT averages are published to 2 decimals; rounding 18.95 to "19"
    // on the chart would misstate the source.
    return v.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 2 })
  }
  const s = v.toLocaleString('en-US', { maximumFractionDigits: 1 })
  return kind === 'percent-change' && v > 0 ? `+${s}` : s
}

// One trend chart. seriesList: [{key, label, color, dash, width, cells}].
// Comparability breaks split lines into separate segments — no line is ever
// drawn across a break. Annotation years render a numbered badge even when
// no data exists for that year yet.
// size 'large' (the expanded modal / story embeds) adds value labels on the
// primary series and roomier type; 'normal' labels only the latest point.
export default function TrendChart({ topicId, metric, kind, seriesList, ariaLabel, maxHeight, size = 'normal', showLabels = true, focusKey = null }) {
  const { rows, seriesKeys, topicBreaks } = buildChart(topicId, seriesList, metric)
  const large = size === 'large'

  // Every plotted value, for axis decisions below.
  const allValues = seriesList.flatMap((sr) =>
    Object.values(sr.cells).filter((c) => !c.suppressed).map((c) => c.value))
  // Percent charts clamp to 0-100; everything else gets round ticks too.
  const axis = kind === 'percent' ? percentAxis(allValues) : niceAxis(allValues, { integer: kind === 'count' })
  // Net transfers and percent-change views swing through zero; mark it.
  const crossesZero = allValues.some((v) => v < 0) && allValues.some((v) => v > 0)

  const stackOf = topicBreaks.map((b, i) =>
    topicBreaks.slice(0, i).filter((o) => o.school_year === b.school_year).length,
  )
  const topMargin = 26 + Math.max(0, ...stackOf) * 20
  const natural = (large ? Math.max(340, Math.min(560, viewHeight() * 0.55)) : 260) + topMargin - 26
  // maxHeight: a story embed fitting its frame (never taller than natural).
  const height = maxHeight ? Math.min(natural, maxHeight) : natural

  const primaryKey = seriesList[seriesList.length - 1]?.key
  const supYears = rows.filter((r) => r[`${primaryKey}__sup`]).map((r) => r.year)
  // What the picture shows, in words, for screen readers: the page's own
  // series first, then each comparison line.
  const summary = [...seriesList].reverse().map((sr) => trendSummary(sr, kind)).join(' ')
  const lastIdxOf = {}
  for (const s of seriesList) {
    for (let i = rows.length - 1; i >= 0; i--) {
      if (seriesKeys[s.key].some((k) => rows[i][k] != null)) {
        lastIdxOf[s.key] = i
        break
      }
    }
  }
  const tickStyle = {
    fontSize: large ? 12 : 10.5,
    fontFamily: "'JetBrains Mono', monospace",
    fill: '#6B675C',
  }
  const fmtTick = (v) =>
    kind === 'count' ? v.toLocaleString('en-US').replace('-', '−')
      : kind === 'dollars' ? dollarShort(v)
      : kind === 'score' ? v
      : `${v}%`

  // Value labels for the primary (district) series. Labeling all ~21 points
  // of a long series collides badly on narrow screens, so large mode labels
  // a thinned subset — roughly every Nth point, always keeping the first and
  // newest — and drops each label below the line at local dips so labels
  // stop crossing the line they describe. Normal mode: newest point only.
  const primaryVals = rows.map((r) => {
    for (const k of seriesKeys[primaryKey] ?? []) if (r[k] != null) return r[k]
    return null
  })
  const nonNull = primaryVals.map((v, i) => (v == null ? null : i)).filter((i) => i != null)
  const labelSet = new Set()
  if (large && nonNull.length) {
    // Narrow screens (story embeds on phones) get about half the labels —
    // nine labels on a 375px chart pile onto each other.
    const maxLabels = window.innerWidth < 520 ? 4 : 9
    const step = Math.max(1, Math.ceil(nonNull.length / maxLabels))
    nonNull.forEach((idx, j) => {
      if (j % step === 0) labelSet.add(idx)
    })
    labelSet.add(nonNull[0])
    const lastIdx = nonNull[nonNull.length - 1]
    if (step > 1) {
      // Keep the newest label from crowding its stepped neighbor.
      for (const idx of [...labelSet]) {
        if (idx !== lastIdx && Math.abs(idx - lastIdx) < Math.ceil(step / 2)) labelSet.delete(idx)
      }
    }
    labelSet.add(lastIdx)
  } else if (nonNull.length) {
    labelSet.add(nonNull[nonNull.length - 1])
  }
  const isLocalDip = (i) => {
    const before = nonNull.filter((j) => j < i)
    const after = nonNull.filter((j) => j > i)
    const prev = before.length ? primaryVals[before[before.length - 1]] : null
    const next = after.length ? primaryVals[after[0]] : null
    const v = primaryVals[i]
    return (prev == null || v <= prev) && (next == null || v <= next) && !(prev == null && next == null)
  }

  const valueLabel = (sKey, dataKey) => {
    // Many-line views (student groups) skip value labels entirely — no
    // single series is "primary" there, and labels would collide.
    if (!showLabels || sKey !== primaryKey) return null
    const render = (props) => {
      const { x, y, value, index } = props
      if (value == null || !labelSet.has(index)) return null
      // Dips get their label below the line — unless that would collide
      // with the x-axis at the bottom of the plot. The newest point sits at
      // the right edge, so its label anchors to the left of the dot instead
      // of centering (which would clip).
      const below = isLocalDip(index) && y < height - 64
      const isNewest = index === nonNull[nonNull.length - 1]
      return (
        <text
          x={isNewest ? x - 8 : x}
          y={below ? y + 18 : y - 9}
          textAnchor={isNewest ? 'end' : 'middle'}
          fontSize={large ? 11.5 : 11}
          fontWeight={600}
          fontFamily="'JetBrains Mono', monospace"
          fill={primaryColor}
          stroke="#FDFBF6"
          strokeWidth={3}
          paintOrder="stroke"
          opacity={opacityOf(primaryKey)}
        >
          {shortNum(value, kind)}
        </text>
      )
    }
    return <LabelList key={`lbl-${dataKey}`} dataKey={dataKey} content={render} />
  }

  // Soft fill under the district's line (compare mode only — group mode is
  // multi-line and stays clean). One gradient per chart instance, tinted to
  // the primary series color so accent-colored embeds carry through.
  const primaryColor = seriesList[seriesList.length - 1]?.color ?? '#3A867C'
  const gradId = `tc-grad-${topicId}-${size}`
  // Legend hover: dim everything except the focused series.
  const opacityOf = (sKey) => (focusKey && sKey !== focusKey ? 0.22 : 1)
  const endpointDot = (sKey) => (props) => {
    const { cx, cy, index } = props
    if (cx == null || cy == null || props.value == null) return <g key={`d-${sKey}-${index}`} />
    if (showLabels && sKey === primaryKey && index === lastIdxOf[sKey]) {
      return (
        <g key={`d-${sKey}-${index}`} opacity={opacityOf(sKey)}>
          <circle cx={cx} cy={cy} r={large ? 6 : 5} fill="#FDFBF6" stroke={primaryColor} strokeWidth={2} />
          <circle cx={cx} cy={cy} r={large ? 3 : 2.4} fill={primaryColor} />
        </g>
      )
    }
    const r = large ? 2.6 : 2
    return <circle key={`d-${sKey}-${index}`} cx={cx} cy={cy} r={r} fill={props.stroke} strokeWidth={0} opacity={opacityOf(sKey)} />
  }

  return (
    <div className="trend-chart" role="img" aria-label={`${ariaLabel}. ${summary}`}>
      <ResponsiveContainer width="100%" height={height}>
        <ComposedChart
          data={rows}
          margin={{ top: topMargin, right: large ? 22 : 14, bottom: large ? 18 : 4, left: large ? 10 : 0 }}
        >
          <defs>
            <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={primaryColor} stopOpacity={0.22} />
              <stop offset="100%" stopColor={primaryColor} stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke="#E4DECF" strokeDasharray="1 3" vertical={false} />
          <XAxis
            dataKey="year"
            tickFormatter={(y) => (large ? y : `’${y.slice(2, 4)}`)}
            tick={tickStyle}
            tickLine={false}
            axisLine={{ stroke: '#C9C2AE' }}
            interval="preserveStartEnd"
            minTickGap={large ? 34 : 18}
            angle={large ? -35 : 0}
            textAnchor={large ? 'end' : 'middle'}
            height={large ? 52 : 30}
            label={large ? { value: 'School year', position: 'insideBottom', offset: -4, style: { fontSize: 12, fill: '#6B675C', fontFamily: "'Public Sans', sans-serif" } } : undefined}
          />
          <YAxis
            width={large ? 54 : 44}
            tick={tickStyle}
            tickFormatter={fmtTick}
            tickLine={false}
            axisLine={false}
            domain={axis ? axis.domain : ['auto', 'auto']}
            ticks={axis?.ticks}
          />
          {crossesZero && (
            <ReferenceLine y={0} stroke="#8A8578" strokeWidth={1} />
          )}
          <Tooltip
            content={<ChartTooltip seriesMeta={seriesList} kind={kind} breaks={topicBreaks} showChange={showLabels} />}
            // recharts hides the wrapper for a year with no data points; our
            // content still has something to say there (a canceled test year)
            // and renders nothing when inactive, so keep the wrapper visible.
            wrapperStyle={{ visibility: 'visible' }}
            cursor={{ stroke: '#8A8578', strokeWidth: 1 }}
          />
          {topicBreaks.map((b, i) => (
            <ReferenceLine
              key={b.id}
              x={b.school_year}
              stroke="#8C4A2F"
              strokeWidth={b.type === 'comparability_break' ? 1.5 : 1}
              strokeDasharray={b.type === 'comparability_break' ? '6 4' : '2 4'}
              label={<BreakBadge n={i + 1} kind={b.type} stack={stackOf[i]} />}
            />
          ))}
          {/* A year withheld for privacy leaves a gap in the line; mark where,
              on the baseline, so the gap reads as "suppressed", not "missing". */}
          {showLabels && supYears.map((year) => (
            <ReferenceLine key={`sup-${year}`} x={year} stroke="none" label={<SuppressedMark />} />
          ))}
          {showLabels && primaryKey && seriesKeys[primaryKey]?.map((dataKey) => (
            <Area
              key={`area-${dataKey}`}
              dataKey={dataKey}
              stroke="none"
              fill={`url(#${gradId})`}
              fillOpacity={opacityOf(primaryKey)}
              baseValue="dataMin"
              connectNulls={false}
              isAnimationActive={false}
              activeDot={false}
              tooltipType="none"
              legendType="none"
            />
          ))}
          {seriesList.flatMap((s) =>
            seriesKeys[s.key].map((dataKey) => (
              <Line
                key={dataKey}
                dataKey={dataKey}
                stroke={s.color}
                strokeOpacity={opacityOf(s.key)}
                strokeWidth={large ? s.width + 0.4 : s.width}
                strokeDasharray={s.dash}
                strokeLinecap="round"
                dot={s.dash ? false : endpointDot(s.key)}
                activeDot={{ r: 4 }}
                connectNulls={false}
                isAnimationActive={false}
              >
                {valueLabel(s.key, dataKey)}
              </Line>
            )),
          )}
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  )
}
