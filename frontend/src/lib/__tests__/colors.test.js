import { describe, expect, it } from 'vitest'
import { assignPeerColors, tooClose } from '../colors'
import { COLORS } from '../meta'

const roster = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i']

describe('assignPeerColors', () => {
  it('gives every selected peer a different color, even when positions collide', () => {
    // 'a' and 'h' share index 0 mod 7.
    const colors = assignPeerColors(['a', 'h', 'b'], roster, COLORS.peers)
    expect(new Set(Object.values(colors)).size).toBe(3)
    expect(colors.a).toBe(COLORS.peers[0])
  })

  it('is stable for a peer regardless of what else is selected after it', () => {
    expect(assignPeerColors(['c'], roster, COLORS.peers).c)
      .toBe(assignPeerColors(['c', 'd', 'e'], roster, COLORS.peers).c)
  })

  it('keeps peers off colors that read like the primary line', () => {
    const purpleAccent = '#4A2B52'
    for (const code of roster) {
      const { [code]: color } = assignPeerColors([code], roster, COLORS.peers, [purpleAccent])
      expect(tooClose(color, purpleAccent)).toBe(false)
    }
  })
})

describe('tooClose', () => {
  it('treats two purples as one color and purple vs orange as two', () => {
    expect(tooClose('#4A2B52', '#7D5BA6')).toBe(true)
    expect(tooClose('#4A2B52', '#C2703D')).toBe(false)
    expect(tooClose('#3A867C', '#3A867C')).toBe(true)
  })
})
