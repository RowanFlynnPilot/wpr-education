// Error states shared by the app shell, lazy pages and story embeds:
//   ErrorPanel    — something failed to load or render,
//   NotFoundPanel — the link points at a district, school, chart or page
//                   that doesn't exist (never silently show something else),
//   ErrorBoundary — catches render crashes and lazy-chunk failures, which
//                   otherwise blank the whole page.
import { Component, useEffect } from 'react'
import { describeError } from '../lib/errors'

export default function ErrorPanel({ error, title = "Couldn't load the data" }) {
  useEffect(() => { console.error(error) }, [error])
  const d = describeError(error, navigator.onLine)
  return (
    <div className="error-panel" role="alert">
      <h2>{d.kind === 'stale' ? 'This page needs a reload' : title}</h2>
      <p>{d.text}</p>
      <button className="pill" onClick={() => window.location.reload()}>
        {d.action}
      </button>
      {d.kind !== 'stale' && <p className="error-detail">{d.detail}</p>}
    </div>
  )
}

export function NotFoundPanel({ title, children, href = '#/', linkLabel = 'See all districts', newTab = false }) {
  return (
    <div className="error-panel error-panel-notfound" role="alert">
      <h2>{title}</h2>
      <p>{children}</p>
      <a className="pill" href={href} {...(newTab ? { target: '_blank', rel: 'noreferrer' } : {})}>
        {linkLabel}
      </a>
    </div>
  )
}

// Keyed by route in App, so navigating away from a broken page recovers.
export class ErrorBoundary extends Component {
  state = { error: null }

  static getDerivedStateFromError(error) {
    return { error }
  }

  render() {
    if (this.state.error) {
      return <ErrorPanel error={this.state.error} title="Couldn't show this page" />
    }
    return this.props.children
  }
}
