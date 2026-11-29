import { describe, expect, it } from 'vitest'
import { describeError } from '../errors'

describe('describeError', () => {
  it('tells a redeployed chunk apart: only a reload fixes it', () => {
    const e = new TypeError('Failed to fetch dynamically imported module: /assets/DistrictPage-abc.js')
    expect(describeError(e)).toMatchObject({ kind: 'stale', action: 'Reload' })
  })

  it('treats a rejected fetch as a dropped connection', () => {
    expect(describeError(new TypeError('Failed to fetch')).kind).toBe('offline')
    expect(describeError(new Error('anything'), false).text).toMatch(/offline/)
  })

  it('reports the HTTP status when the server answered without the file', () => {
    const d = describeError(new Error('Failed to load districts/6223.json: HTTP 404'))
    expect(d.kind).toBe('missing')
    expect(d.text).toContain('404')
  })

  it('falls back to a plain message and keeps the raw detail', () => {
    expect(describeError(new Error('x is undefined'))).toMatchObject({ kind: 'unknown', detail: 'x is undefined' })
  })
})
