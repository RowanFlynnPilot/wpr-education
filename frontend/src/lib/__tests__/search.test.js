import { describe, expect, it } from 'vitest'
import { searchIndex } from '../search'

const districts = [
  { dpi_code: '0196', label: 'Athens', county: 'Marathon', schools: [['0040', 'Athens High']] },
  { dpi_code: '4970', label: 'D.C. Everest Area', county: 'Marathon', schools: [['0100', 'D C Everest High']] },
  { dpi_code: '3304', label: 'Marathon City', county: 'Marathon', schools: [] },
  { dpi_code: '6223', label: 'Wausau', county: 'Marathon',
    schools: [['0360', 'East High'], ['0200', 'John Muir Middle']] },
  { dpi_code: '6692', label: 'Wittenberg-Birnamwood', county: 'Shawano' },
  { dpi_code: '3500', label: 'Merrill Area', county: 'Lincoln', schools: [] },
]
const labels = (q) => searchIndex(districts, q).map((h) => h.label)

describe('searchIndex', () => {
  it('ignores punctuation and case', () => {
    expect(labels('dc everest')[0]).toBe('D.C. Everest Area')
    expect(labels('D.C.')[0]).toBe('D.C. Everest Area')
    expect(labels('witt birn')).toEqual(['Wittenberg-Birnamwood'])
  })

  it('finds schools and links to their page', () => {
    const [hit] = searchIndex(districts, 'john muir')
    expect(hit).toMatchObject({ kind: 'school', sub: 'Wausau', href: '#/6223/school/0200' })
  })

  it('ranks a district above its same-named school', () => {
    expect(labels('athens')).toEqual(['Athens', 'Athens High'])
  })

  it('does not match mid-word, so "ath" does not drag in Marathon', () => {
    expect(labels('ath')).toEqual(['Athens', 'Athens High'])
  })

  it('lists a county\'s districts when the county is typed', () => {
    expect(labels('lincoln')).toEqual(['Merrill Area'])
  })

  it('returns nothing for an empty or unmatched query', () => {
    expect(searchIndex(districts, '   ')).toEqual([])
    expect(searchIndex(districts, 'zzz')).toEqual([])
  })

  it('tolerates an index without school lists', () => {
    expect(labels('wittenberg')).toEqual(['Wittenberg-Birnamwood'])
  })
})
