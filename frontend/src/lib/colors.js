// Line colors for comparison districts.
//
// Each district has a preferred palette color from its roster position
// (stable whatever order peers are toggled in), but 46 districts share 7
// colors: when two selected peers would collide, the later one takes the
// next free color. `avoid` lists colors already spoken for on the chart —
// in a story embed the primary line wears the district's own accent, and
// a peer must not land on a color that reads as the same one (Wausau's
// purple accent beside the palette's purple).

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))

function hue(hex) {
  const [r, g, b] = rgb(hex).map((v) => v / 255)
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const d = max - min
  if (d < 0.08) return null // near-grey: no meaningful hue
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4
  return (h * 60 + 360) % 360
}

// Same family to the eye: close in hue (when both have one), or simply
// close in RGB.
export function tooClose(a, b) {
  const [ha, hb] = [hue(a), hue(b)]
  if (ha != null && hb != null) {
    const diff = Math.abs(ha - hb)
    if (Math.min(diff, 360 - diff) < 28) return true
  }
  const [x, y] = [rgb(a), rgb(b)]
  return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]) < 70
}

export function assignPeerColors(peerCodes, rosterCodes, palette, avoid = []) {
  const usable = palette.filter((c) => !avoid.some((a) => tooClose(a, c)))
  const pool = usable.length ? usable : palette
  const colors = {}
  for (const code of peerCodes) {
    const taken = new Set(Object.values(colors))
    let i = Math.max(0, rosterCodes.indexOf(code)) % pool.length
    for (let n = 0; n < pool.length && taken.has(pool[i]); n++) i = (i + 1) % pool.length
    colors[code] = pool[i]
  }
  return colors
}
