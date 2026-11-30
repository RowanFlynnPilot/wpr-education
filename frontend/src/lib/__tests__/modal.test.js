import { describe, expect, it } from 'vitest'
import { modalTop, viewHeight } from '../modal'

describe('modalTop', () => {
  it('opens over the clicked button, not in the middle of a tall frame', () => {
    const top = modalTop({ anchorBottom: 3000, modalHeight: 600, frameHeight: 8000 })
    expect(top).toBe(2550)
    expect(top).toBeLessThan(3000)
    expect(top + 600).toBeGreaterThan(3000)
  })
  it('stays inside the frame at either end', () => {
    expect(modalTop({ anchorBottom: 200, modalHeight: 600, frameHeight: 8000 })).toBe(12)
    expect(modalTop({ anchorBottom: 7990, modalHeight: 600, frameHeight: 8000 })).toBe(7388)
    expect(modalTop({ anchorBottom: 300, modalHeight: 900, frameHeight: 700 })).toBe(12)
  })
})

describe('viewHeight', () => {
  it('bounds an embedded page by the screen, a standalone one by its window', () => {
    const top = { innerHeight: 900, screen: { height: 1080 } }
    top.parent = top
    expect(viewHeight(top)).toBe(900)
    expect(viewHeight({ innerHeight: 8000, screen: { height: 800 }, parent: {} })).toBe(800)
  })
})
