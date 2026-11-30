// Tiny inline trend line for headline and district cards. Purely
// decorative context — no axes, no tooltip — so it's marked aria-hidden;
// the card's numbers carry the information.
//
// `values` is one slot per year, null where there is no figure: a point
// keeps its year's x position, and the line breaks at a gap instead of
// being drawn through a year with no data.
// `domain` ([min, max]) puts several sparklines on one vertical scale so
// their slopes can be compared; without it the line fills its own range.
import { sparkSegments } from '../lib/spark'

let sparkSeq = 0

export default function Sparkline({ values, color = '#3A867C', domain, height = 26 }) {
  const w = 96
  const h = height
  const segments = sparkSegments(values, { w, h, domain })
  const count = segments.reduce((n, seg) => n + seg.length, 0)
  if (count < 2) return null
  const gradId = `spark-grad-${sparkSeq++}`
  const last = segments.at(-1).at(-1)
  const pts = (seg) => seg.map(([x, y]) => `${x},${y}`).join(' ')
  return (
    <svg className="sparkline" viewBox={`0 0 ${w} ${h}`} width={w} height={h} aria-hidden="true">
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.22" />
          <stop offset="100%" stopColor={color} stopOpacity="0.02" />
        </linearGradient>
      </defs>
      {segments.filter((seg) => seg.length > 1).map((seg, i) => (
        <g key={i}>
          <polygon points={`${pts(seg)} ${seg.at(-1)[0]},${h} ${seg[0][0]},${h}`} fill={`url(#${gradId})`} />
          <polyline
            points={pts(seg)}
            fill="none"
            stroke={color}
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            opacity="0.85"
          />
        </g>
      ))}
      {/* A lone year between two gaps still shows, as a dot. */}
      {segments.filter((seg) => seg.length === 1).map(([[x, y]], i) => (
        <circle key={i} cx={x} cy={y} r="1.4" fill={color} opacity="0.85" />
      ))}
      <circle cx={last[0]} cy={last[1]} r="2.2" fill={color} />
    </svg>
  )
}
