import { describe, expect, it } from 'vitest'
import { yearChange } from '../snapshot'

const cell = (value) => ({ value, suppressed: value == null })
const doc = (years) => ({
  topics: { t: Object.fromEntries(Object.entries(years).map(([y, v]) => [y, { m: cell(v) }])) },
})

describe('yearChange', () => {
  it('reports points, scores, counts and dollars with a true minus', () => {
    expect(yearChange(doc({ '2023-24': 90.2, '2024-25': 90.5 }), 't', 'm', 'percent'))
      .toEqual({ from: '2023-24', text: '+0.3 pts' })
    expect(yearChange(doc({ '2023-24': 19.25, '2024-25': 18.95 }), 't', 'm', 'score').text).toBe('−0.3')
    expect(yearChange(doc({ '2024-25': 7671, '2025-26': 7590 }), 't', 'm', 'count').text).toBe('−81')
    expect(yearChange(doc({ '2023-24': 18100, '2024-25': 19393 }), 't', 'm', 'dollars').text).toBe('+$1,293')
  })

  it('says unchanged when the difference rounds away', () => {
    expect(yearChange(doc({ '2023-24': 90.52, '2024-25': 90.5 }), 't', 'm', 'percent').text).toBe('unchanged')
  })

  it('never computes around a suppressed year', () => {
    expect(yearChange(doc({ '2023-24': null, '2024-25': 90.5 }), 't', 'm', 'percent')).toBeNull()
    expect(yearChange(doc({ '2023-24': 90.2, '2024-25': null }), 't', 'm', 'percent')).toBeNull()
  })

  it('needs the immediately preceding school year', () => {
    // Forward has no 2019-20: 2020-21 vs 2018-19 is not a one-year change.
    expect(yearChange(doc({ '2018-19': 40, '2020-21': 35 }), 't', 'm', 'percent')).toBeNull()
    expect(yearChange(doc({ '1999-00': 5, '2000-01': 6 }), 't', 'm', 'count').from).toBe('1999-00')
  })

  it('stays silent across a hard comparability break, not an annotation', () => {
    const d = doc({ '2022-23': 41.2, '2023-24': 52.4 })
    const hard = [{ type: 'comparability_break', school_year: '2023-24' }]
    const soft = [{ type: 'annotation', school_year: '2023-24' }]
    expect(yearChange(d, 't', 'm', 'percent', hard)).toBeNull()
    expect(yearChange(d, 't', 'm', 'percent', soft).text).toBe('+11.2 pts')
  })
})

import { cellChange } from '../snapshot'

describe('cellChange (any year, for the chart tooltip)', () => {
  const cells = {
    '2021-22': cell(39.2), '2022-23': cell(41.2), '2023-24': cell(52.4), '2024-25': cell(null),
  }
  it('reports the change into a mid-series year', () => {
    expect(cellChange(cells, '2022-23', 'percent')).toEqual({ from: '2021-22', text: '+2 pts' })
  })
  it('is silent at the first year, across a hard break, and around a redaction', () => {
    expect(cellChange(cells, '2021-22', 'percent')).toBeNull()
    expect(cellChange(cells, '2023-24', 'percent', [{ type: 'comparability_break', school_year: '2023-24' }])).toBeNull()
    expect(cellChange(cells, '2024-25', 'percent')).toBeNull()
    expect(cellChange(cells, '2022-23', 'percent-change')).toBeNull()
  })
})
