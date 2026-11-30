import { describe, expect, it } from 'vitest'
import { indexedTrends, sparkSegments } from '../spark'

describe('sparkSegments', () => {
  it('breaks the line at a missing year and keeps x positions by year', () => {
    const segs = sparkSegments([10, 20, null, 20, 10], { w: 100, h: 20, pad: 0 })
    expect(segs).toHaveLength(2)
    expect(segs[0].map(([x]) => x)).toEqual([0, 25])
    expect(segs[1].map(([x]) => x)).toEqual([75, 100])
  })

  it('draws equal changes at equal heights on a shared domain', () => {
    const opts = { w: 100, h: 100, pad: 0, domain: [50, 150] }
    const small = sparkSegments([100, 99], opts)[0]
    const big = sparkSegments([100, 60], opts)[0]
    expect(small[1][1] - small[0][1]).toBe(1)
    expect(big[1][1] - big[0][1]).toBe(40)
  })

  it('fills its own range when no domain is given', () => {
    const seg = sparkSegments([100, 99], { w: 100, h: 100, pad: 0 })[0]
    expect(seg.map(([, y]) => y)).toEqual([0, 100])
  })
})

describe('indexedTrends', () => {
  it('indexes each district to its own first year on the shared year list', () => {
    const { years, series, domain } = indexedTrends([
      { '2005-06': 200, '2006-07': 150 },
      { '2006-07': 50, '2007-08': 60 },
    ])
    expect(years).toEqual(['2005-06', '2006-07', '2007-08'])
    expect(series[0]).toEqual([100, 75, null])
    expect(series[1]).toEqual([null, 100, 120])
    expect(domain).toEqual([75, 120])
  })
})
