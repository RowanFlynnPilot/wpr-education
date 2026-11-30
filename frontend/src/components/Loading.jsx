// The one loading indicator: spinner + what is loading. After a few
// seconds it admits the wait, so a slow connection doesn't read as a
// frozen page. `page` reserves a page's worth of height so the footer
// doesn't flash into view and then get shoved down.
import { useEffect, useState } from 'react'

const SLOW_AFTER_MS = 6000

export default function Loading({ label = 'Loading school data…', page = false, inline = false }) {
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    const t = setTimeout(() => setSlow(true), SLOW_AFTER_MS)
    return () => clearTimeout(t)
  }, [])
  return (
    <div className={`loading${page ? ' loading-page' : ''}${inline ? ' loading-inline' : ''}`} role="status">
      {label}
      {slow && (
        <span className="loading-slow">
          Still working — this is taking longer than usual on your connection.
        </span>
      )}
    </div>
  )
}
