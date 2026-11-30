import { describe, expect, it } from 'vitest'
import { DEFAULT_SOURCE, TOPICS, breaksFor, dollarShort, fmtTableValue, fmtValue, sourceFor } from '../meta'
import { buildSeriesList } from '../series'

const cell = (v) => ({ value: v, suppressed: false })
const topic = (id) => TOPICS.find((t) => t.id === id)

describe('fmtValue', () => {
  it('formats dollars with a true minus sign, never a hyphen', () => {
    expect(fmtValue(19393, 'dollars')).toBe('$19,393')
    expect(fmtValue(-2471378, 'dollars')).toBe('−$2,471,378')
  })

  it('uses a true minus on negative counts (net transfers)', () => {
    expect(fmtValue(-269, 'count')).toBe('−269')
    expect(fmtValue(7590, 'count')).toBe('7,590')
  })

  it('keeps score decimals so 18.95 never rounds to 19', () => {
    expect(fmtValue(18.95, 'score')).toBe('18.95')
    expect(fmtValue(19, 'score')).toBe('19.0')
  })

  it('renders a missing value as a dash, not zero', () => {
    expect(fmtValue(null, 'percent')).toBe('—')
  })
})

describe('dollarShort', () => {
  it('compacts to K and M for chart axes', () => {
    expect(dollarShort(950)).toBe('$950')
    expect(dollarShort(19393)).toBe('$19.4K')
    expect(dollarShort(12500)).toBe('$12.5K')
    expect(dollarShort(761000)).toBe('$761K')
    expect(dollarShort(-2471378)).toBe('−$2.5M')
  })
})

describe('breaksFor', () => {
  it('returns breaks in date order so chart markers read 1, 2, 3 left to right', () => {
    for (const t of TOPICS) {
      const years = breaksFor(t.id).map((b) => b.school_year)
      expect(years).toEqual([...years].sort())
    }
  })

  it('anchors the Forward COVID note on the canceled year itself', () => {
    const covid = breaksFor('forward').find((b) => b.id === 'covid-no-test-2019-20')
    expect(covid.school_year).toBe('2019-20')
  })
})

describe('sourceFor', () => {
  it('credits non-WISEdash topics to their real source', () => {
    expect(sourceFor(topic('act'))).toBe(DEFAULT_SOURCE)
    expect(sourceFor(topic('finance'))).not.toBe(DEFAULT_SOURCE)
    expect(sourceFor(topic('open_enrollment'))).not.toBe(DEFAULT_SOURCE)
  })
})

describe('buildSeriesList statewide overlay', () => {
  const doc = (topics) => ({ district: { dpi_code: '6223', dpi_name: 'Wausau' }, topics })
  const args = (t, metric, districtTopics, stateTopics) => ({
    topic: topic(t), metric, doc: doc(districtTopics), stateDoc: doc(stateTopics),
    peerDocs: [], peerColorOf: () => '#000',
  })

  it('omits Wisconsin when the state doc has no such topic (finance)', () => {
    const list = buildSeriesList(args('finance', 'cost_per_member',
      { finance: { '2024-25': { cost_per_member: cell(19393) } } }, {}))
    expect(list.map((s) => s.key)).toEqual(['district'])
  })

  it('still includes Wisconsin where the state doc carries the topic', () => {
    const years = { '2024-25': { dropout_rate: cell(1) } }
    const list = buildSeriesList(args('dropouts', 'dropout_rate', { dropouts: years }, { dropouts: years }))
    expect(list.map((s) => s.key)).toEqual(['state', 'district'])
  })
})

import { percentAxis } from '../../components/TrendChart'

describe('percentAxis', () => {
  it('never extends past 100%', () => {
    const { domain, ticks } = percentAxis([88.6, 93.7, 97.2])
    expect(domain[1]).toBeLessThanOrEqual(100)
    expect(Math.max(...ticks)).toBeLessThanOrEqual(100)
  })

  it('never drops below 0%', () => {
    expect(percentAxis([0.2, 0.4, 1.8]).domain[0]).toBe(0)
  })

  it('covers the data with evenly spaced round ticks', () => {
    const { domain, ticks } = percentAxis([34.1, 52.4])
    expect(domain).toEqual([30, 55])
    expect(ticks).toEqual([30, 35, 40, 45, 50, 55])
  })
})

describe('fmtTableValue', () => {
  it('fixes decimals so table columns align', () => {
    expect(fmtTableValue(91, 'percent')).toBe('91.0%')
    expect(fmtTableValue(19, 'score')).toBe('19.00')
    expect(fmtTableValue(-13.4, 'percent-change')).toBe('−13.4%')
    expect(fmtTableValue(7590, 'count')).toBe('7,590')
  })
})

import { breaksFor as breaksForMetric } from '../meta'

describe('breaksFor with a metric', () => {
  const ids = (list) => list.map((b) => b.id)
  it('keeps metric-scoped entries off the charts they do not describe', () => {
    expect(ids(breaksForMetric('finance', 'cost_per_member'))).toContain('compcost-recalc-2023-24')
    expect(ids(breaksForMetric('finance', 'revenue_limit_per_member'))).not.toContain('compcost-recalc-2023-24')
    expect(ids(breaksForMetric('open_enrollment', 'net_pupils'))).toContain('oe-redaction-2019-20')
    expect(ids(breaksForMetric('open_enrollment', 'net_aid'))).not.toContain('oe-redaction-2019-20')
  })
  it('returns everything for the topic when no metric is given, and unscoped entries always', () => {
    expect(ids(breaksForMetric('finance'))).toContain('compcost-recalc-2023-24')
    expect(ids(breaksForMetric('forward', 'math_prof_pct'))).toEqual(ids(breaksForMetric('forward')))
  })
})
