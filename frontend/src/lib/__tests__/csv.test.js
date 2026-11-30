import { describe, expect, it } from 'vitest'
import { chartCSV, slugify } from '../csv'

describe('chartCSV', () => {
  it('writes suppressed as a word, missing as blank, and escapes labels', () => {
    const csv = chartCSV([
      {
        label: 'Athens, "small"',
        cells: {
          '2023-24': { value: 19.1, suppressed: false },
          '2024-25': { value: null, suppressed: true },
        },
      },
      { label: 'Wisconsin', cells: { '2024-25': { value: 19.23, suppressed: false } } },
    ])
    const lines = csv.trimEnd().split('\n')
    expect(lines[0]).toBe('school_year,"Athens, ""small""",Wisconsin')
    expect(lines[1]).toBe('2023-24,19.1,')
    expect(lines[2]).toBe('2024-25,suppressed,19.23')
  })

  it('adds a methodology_note column and spells out hard breaks', () => {
    const csv = chartCSV(
      [{ label: 'Wausau', cells: {
        '2022-23': { value: 41.2, suppressed: false },
        '2023-24': { value: 52.4, suppressed: false },
      } }],
      { breaks: [{ school_year: '2023-24', type: 'comparability_break', label: 'DPI changed performance cut scores' }] },
    )
    const lines = csv.trimEnd().split(/\n/)
    expect(lines[0]).toBe('school_year,Wausau,methodology_note')
    expect(lines[1]).toBe('2022-23,41.2,')
    expect(lines[2]).toBe('2023-24,52.4,DPI changed performance cut scores - NOT COMPARABLE with earlier years')
  })

  it('describes itself: metric, unit and source ride on every row', () => {
    const csv = chartCSV(
      [{ label: 'Wausau', cells: { '2024-25': { value: -2471378, suppressed: false } } }],
      { metric: 'Open enrollment: Net aid impact', kind: 'dollars', source: 'Wisconsin DPI, OE files.' },
    )
    const lines = csv.trimEnd().split(/\n/)
    expect(lines[0]).toBe('school_year,metric,unit,Wausau,source')
    expect(lines[1]).toBe('2024-25,Open enrollment: Net aid impact,US dollars,-2471378,"Wisconsin DPI, OE files."')
  })

  it('keeps the plain shape when no options are given', () => {
    const csv = chartCSV([{ label: 'A', cells: { '2024-25': { value: 1, suppressed: false } } }])
    expect(csv).toBe('school_year,A\n2024-25,1\n')
  })
})

describe('slugify', () => {
  it('makes safe file name pieces', () => {
    expect(slugify('D.C. Everest Area — East High')).toBe('d-c-everest-area-east-high')
  })
})

import { referendaCSV } from '../csv'

describe('referendaCSV', () => {
  it('keeps vote counts and never turns a missing amount into 0', () => {
    const csv = referendaCSV([
      { vote_date: '2025-04-01', type: 'Non-Recurring Referendum', brief: 'To exceed, by x', amount: 0, status: 'Failed', yes_votes: 10, no_votes: null },
    ], 'Wausau', 'DPI')
    const [head, row] = csv.trimEnd().split('\n')
    expect(head).toBe('vote_date,district,type,question,amount_usd,status,yes_votes,no_votes,source')
    expect(row).toBe('2025-04-01,Wausau,Non-Recurring Referendum,"To exceed, by x",,Failed,10,,DPI')
  })
})
