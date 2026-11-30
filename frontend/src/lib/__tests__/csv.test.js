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
    expect(head).toBe('vote_date,district,type_code,type,question,amount_usd,status,yes_votes,no_votes,source')
    expect(row).toBe('2025-04-01,Wausau,,Non-Recurring Referendum,"To exceed, by x",,Failed,10,,DPI')
  })
})

import { allDataCSV } from '../csv'

describe('csv hardening and completeness', () => {
  const c = (value) => ({ value, suppressed: value == null })

  it('keeps a marker year that has no data, so its note survives', () => {
    const csv = chartCSV(
      [{ label: 'Wausau', cells: { '2018-19': c(44.3), '2020-21': c(34.1) } }],
      { breaks: [{ school_year: '2019-20', type: 'annotation', label: 'No 2019-20 test (COVID-19)' }], asOf: '2026-11-29' },
    )
    const lines = csv.trimEnd().split('\n')
    expect(lines[0]).toBe('school_year,Wausau,methodology_note,data_as_of')
    expect(lines[2]).toBe('2019-20,,No 2019-20 test (COVID-19),2026-11-29')
  })

  it('defuses spreadsheet formulas in text but leaves negative numbers alone', () => {
    const csv = referendaCSV([
      { vote_date: '2020-04-07', type_code: 'RR', type: 'Recurring', brief: '=HYPERLINK("x")', amount: 5, status: 'Passed', yes_votes: 1, no_votes: 2 },
    ], 'Wausau', 'DPI')
    expect(csv).toContain(`"'=HYPERLINK(""x"")"`)
    expect(chartCSV([{ label: 'Wausau', cells: { '2024-25': c(-4) } }]).trimEnd().split('\n')[1]).toBe('2024-25,-4')
  })

  it('exports a whole page tidy, suppressed as a word, derived metrics left out', () => {
    const topics = [{ id: 't', label: 'Topic', metrics: {
      m: { label: 'Rate', kind: 'percent' },
      m_change: { label: 'Change', kind: 'percent-change', derivedFrom: 'm' },
    } }]
    const csv = allDataCSV({
      doc: { topics: { t: { '2023-24': { m: c(null) }, '2024-25': { m: c(90.5) } } } },
      name: 'Wausau',
      compare: { label: 'Wisconsin', doc: { topics: { t: { '2024-25': { m: c(92) } } } } },
      topics,
      breaksFor: () => [{ school_year: '2024-25', type: 'comparability_break', label: 'New rules' }],
      sourceFor: () => 'DPI',
      asOf: '2026-11-29',
    })
    const lines = csv.trimEnd().split('\n')
    expect(lines).toHaveLength(3)
    expect(lines[1]).toBe('Wausau,Topic,Rate,m,percent,2023-24,suppressed,,,DPI,2026-11-29')
    expect(lines[2]).toBe('Wausau,Topic,Rate,m,percent,2024-25,90.5,92,New rules - NOT COMPARABLE with earlier years,DPI,2026-11-29')
  })
})
