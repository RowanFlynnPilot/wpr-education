import { Suspense, lazy, useEffect, useRef, useState } from 'react'
import wprBadge from './assets/wpr-typewriter-badge.png'
import wprWordmark from './assets/wpr-logo.png'
import ErrorPanel from './components/ErrorPanel'
import Landing from './components/Landing'
import MethodologyFooter from './components/MethodologyFooter'
import { loadCore, loadDocs } from './lib/data'

// The chart-bearing pages pull in recharts (~2/3 of the bundle); loading
// them lazily keeps the landing page on the small chunk.
const DistrictPage = lazy(() => import('./components/DistrictPage'))
const SchoolPage = lazy(() => import('./components/SchoolPage'))
const EmbedPage = lazy(() => import('./components/EmbedPage'))

// Routes:
//   #/?county=Wood                  landing focused on one county ("all" = every county)
//   #/6223?peers=4970,0196          district page, peers preselected
//   #/6223/school/0400              one school within a district
//   #/embed/6223/act?metric=...     story mode: one chart, minimal chrome
//   #/embed/6223/act?school=0360    story mode for one school
function parseHash() {
  const [path, query] = window.location.hash.replace(/^#\/?/, '').split('?')
  const params = new URLSearchParams(query || '')
  const peers = (params.get('peers') || '').split(',').filter(Boolean)
  return {
    path, peers,
    metric: params.get('metric') || '',
    county: params.get('county') || '',
    school: params.get('school') || '',
  }
}

function useHashRoute() {
  const [route, setRoute] = useState(parseHash)
  const prevPath = useRef(route.path)
  useEffect(() => {
    const onChange = () => {
      const next = parseHash()
      // Jump to top on real navigation; stay put when only the peer
      // selection (query part) changed.
      if (next.path !== prevPath.current) window.scrollTo(0, 0)
      prevPath.current = next.path
      setRoute(next)
    }
    window.addEventListener('hashchange', onChange)
    return () => window.removeEventListener('hashchange', onChange)
  }, [])
  return route
}

// Inside the WordPress iframe, report content height to the parent page so
// the embed can size itself instead of double-scrolling.
function useHeightReporter() {
  useEffect(() => {
    if (window.parent === window) return
    const post = () =>
      window.parent.postMessage(
        { type: 'wpr-education:height', height: document.documentElement.scrollHeight },
        '*',
      )
    const ro = new ResizeObserver(post)
    ro.observe(document.documentElement)
    post()
    return () => ro.disconnect()
  }, [])
}

const Loading = () => <div className="loading" role="status">Loading district data…</div>

// Fallback while a lazy page chunk loads inside <main>: tall enough to keep
// the footer below the fold, so it doesn't render in view and then get
// shoved down when the page arrives (was a 0.50 layout shift). A fixed
// height, not vh — in the auto-sized iframe vh tracks content height.
const PageLoading = () => (
  <div className="loading loading-page" role="status">Loading district data…</div>
)

export default function App() {
  const [core, setCore] = useState(null)
  const [docs, setDocs] = useState({})
  const [error, setError] = useState(null)
  const route = useHashRoute()
  useHeightReporter()

  useEffect(() => {
    loadCore().then(setCore, setError)
  }, [])

  const segments = route.path.split('/')
  const isEmbed = segments[0] === 'embed'
  const isSchool = segments[1] === 'school' && !!segments[2]
  const districtCode = isEmbed ? segments[1] : segments[0]
  const entry = core?.index.districts.find((d) => d.dpi_code === districtCode)

  // Which docs this route draws: the district + its peers. The landing
  // renders from index.json summaries alone — no district fetches.
  const included = core?.index.districts.map((d) => d.dpi_code) ?? []
  const needed = entry
    ? [districtCode, ...route.peers.filter((p) => p !== districtCode && included.includes(p))]
    : []
  const neededKey = needed.join(',')

  useEffect(() => {
    if (!core) return
    loadDocs(needed).then((loaded) => setDocs((prev) => ({ ...prev, ...loaded })), setError)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [core, neededKey])

  useEffect(() => {
    // Re-runs on every path change (not just entry identity): school pages
    // set their own refined title after their data loads, and navigating
    // school -> district must reset it even though `entry` is unchanged.
    // A county deep link (#/?county=Wood) names the county, so bookmarks
    // and shared links are distinguishable.
    // School pages title themselves (school name); setting the district
    // title here would overwrite it when switching between schools.
    if (isSchool && entry) return
    const countyView = !entry && core?.index.districts.some((d) => d.county === route.county)
    document.title = entry
      ? `${entry.label} — Central Wisconsin School Data`
      : countyView
        ? `${route.county} County — Central Wisconsin School Data`
        : 'Central Wisconsin School Data — Wausau Pilot & Review'
  }, [entry, route.path, route.county, core, isSchool])

  // Only the page's own district blocks rendering. Comparison districts
  // join when their files arrive (validPeers filters on loaded docs), so
  // toggling a peer never blanks the page, loses scroll, or drops focus.
  const ready = !!core && (!entry || !!docs[districtCode])

  // After navigating to a different page (not on first load), move focus
  // to its content once it has rendered — keyboard and screen-reader users
  // otherwise stay parked on a link that no longer exists. Waits for
  // `ready` because the page's docs may still be loading at hashchange.
  const focusedPath = useRef(route.path)
  useEffect(() => {
    if (!ready || focusedPath.current === route.path) return
    focusedPath.current = route.path
    document.querySelector('main')?.focus({ preventScroll: true })
  }, [ready, route.path])

  if (error) return <div className="app"><ErrorPanel error={error} /></div>
  if (!ready) return <Loading />

  const { index, state } = core
  const validPeers = route.peers.filter((p) => p !== districtCode && docs[p])

  if (isEmbed && entry) {
    return (
      <div className="app app-embed">
        <Suspense fallback={<Loading />}>
          <EmbedPage
            code={districtCode}
            topicId={segments[2]}
            metric={route.metric}
            schoolCode={route.school}
            peers={validPeers}
            index={index}
            state={state}
            docs={docs}
          />
        </Suspense>
      </div>
    )
  }

  return (
    <div className="app">
      <header className="masthead">
        <a
          href="https://wausaupilotandreview.com"
          target="_blank"
          rel="noreferrer"
          className="masthead-badge"
          aria-hidden="true"
          tabIndex={-1}
        >
          <img src={wprBadge} alt="" />
        </a>
        <div className="masthead-text">
          <a href="https://wausaupilotandreview.com" target="_blank" rel="noreferrer">
            <img className="masthead-wordmark" src={wprWordmark} alt="Wausau Pilot & Review" />
          </a>
          <p className="masthead-tagline">Where Locals Look First For News</p>
          {/* The title is the way home from any district or school page. */}
          <h1><a href="#/">Central Wisconsin School Data</a></h1>
        </div>
      </header>
      {/* Dateline: how fresh the data is, on every page, not just the footer. */}
      <p className="dateline">
        <span>
          Data refreshed{' '}
          {new Date(index.generated).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })}
        </span>
        <span>Wausau, Wisconsin</span>
      </p>
      <main tabIndex={-1}>
        {entry && !isEmbed && isSchool ? (
          <Suspense fallback={<PageLoading />}>
            <SchoolPage
              districtCode={districtCode}
              schoolCode={segments[2]}
              index={index}
              state={state}
              docs={docs}
            />
          </Suspense>
        ) : entry && !isEmbed ? (
          <Suspense fallback={<PageLoading />}>
            <DistrictPage
              code={districtCode}
              peers={validPeers}
              index={index}
              state={state}
              docs={docs}
            />
          </Suspense>
        ) : (
          <Landing index={index} state={state} county={route.county} />
        )}
      </main>
      <MethodologyFooter generated={index.generated} />
    </div>
  )
}
