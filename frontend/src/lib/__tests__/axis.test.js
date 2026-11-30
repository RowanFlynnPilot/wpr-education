import { describe, expect, it } from 'vitest'
import { niceAxis } from '../axis'
import { trendSummary } from '../chartData'

describe('niceAxis', () => {
  it('gives round score ticks instead of an even split of the range', () => {
    const { domain, ticks } = niceAxis([18.4, 19.65, 20.9])
    expect(domain).toEqual([18, 21])
    expect(ticks).toEqual([18, 19, 20, 21])
  })

  it('keeps count steps whole and never dips below zero for positive data', () => {
    const small = niceAxis([3, 4, 6], { integer: true })
    expect(small.ticks.every(Number.isInteger)).toBe(true)
    expect(small.domain[0]).toBeGreaterThanOrEqual(0)
    const big = niceAxis([7590, 8760], { integer: true })
    expect(big.domain).toEqual([7500, 9000])
  })

  it('spans zero for values that cross it, and survives a flat series', () => {
    const { domain, ticks } = niceAxis([-264, 120])
    expect(domain[0]).toBeLessThanOrEqual(-264)
    expect(domain[1]).toBeGreaterThanOrEqual(120)
    expect(ticks).toContain(0)
    expect(niceAxis([19, 19]).ticks.length).toBeGreaterThan(1)
    expect(niceAxis([])).toBeNull()
  })

  it('never uses more than five intervals', () => {
    for (const vals of [[1, 99], [0.4, 0.9], [12000, 19393], [16.47, 21.06]]) {
      expect(niceAxis(vals).ticks.length).toBeLessThanOrEqual(6)
    }
  })
})

describe('trendSummary', () => {
  const c = (value) => ({ value, suppressed: value == null })
  it('states first, latest, high and low, and counts suppressed years', () => {
    const s = trendSummary({ label: 'Wausau', cells: {
      '2020-21': c(19), '2021-22': c(null), '2022-23': c(21), '2023-24': c(18.5),
    } }, 'score')
    expect(s).toBe('Wausau: 19.0 in 2020-21, 18.5 in 2023-24; highest 21.0 in 2022-23, lowest 18.5 in 2023-24; 1 year suppressed for student privacy.')
  })
  it('says so when there is nothing to report', () => {
    expect(trendSummary({ label: 'Edgar', cells: { '2017-18': c(null) } }, 'percent'))
      .toBe('Edgar: every year suppressed for student privacy.')
    expect(trendSummary({ label: 'Edgar', cells: {} }, 'percent')).toBe('Edgar: no data.')
  })
})
