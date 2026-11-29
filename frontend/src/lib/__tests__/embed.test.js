import { describe, expect, it } from 'vitest'
import { embedSnippet, embedUrl } from '../embed'

const base = 'https://example.org/wpr-education/'

describe('embedUrl', () => {
  it('is bare for a default-metric district chart', () => {
    expect(embedUrl(base, '6223', 'act')).toBe(`${base}#/embed/6223/act`)
  })

  it('carries metric, peers and school when given', () => {
    expect(embedUrl(base, '6223', 'enrollment', { metric: 'enrollment_change', peers: ['4970', '3787'] }))
      .toBe(`${base}#/embed/6223/enrollment?metric=enrollment_change&peers=4970,3787`)
    expect(embedUrl(base, '6223', 'act', { school: '0360' })).toBe(`${base}#/embed/6223/act?school=0360`)
  })
})

describe('embedSnippet', () => {
  it('escapes the title attribute', () => {
    const html = embedSnippet(`${base}#/embed/6223/act`, 'Wausau: ACT — "Composite" & more')
    expect(html).toContain('title="Wausau: ACT — &quot;Composite&quot; &amp; more"')
    expect(html.startsWith('<iframe src="https://example.org/wpr-education/#/embed/6223/act"')).toBe(true)
  })
})
