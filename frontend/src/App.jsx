import { Suspense, lazy, useEffect, useRef, useState } from 'react'
import wprBadge from './assets/wpr-typewriter-badge.png'
import wprWordmark from './assets/wpr-logo.png'
import ErrorPanel, { ErrorBoundary, NotFoundPanel } from './components/ErrorPanel'
import Landing from './components/Landing'
import Loading from './components/Loading'
import MethodologyFooter from './components/MethodologyFooter'
import { loadCore, loadDocs } from './lib/data'
import { TOPICS } from './lib/meta'

// The chart-bearing pages pull in recharts (~2/3 of the bundle); loading
// them lazily keeps the landing page on the small chunk.
// The frame's height as the embedding page set it, read at startup —
// before this app reports any height back and a page that auto-sizes the
// frame starts resizing it. Story embeds fit their chart to this.
const INITIAL_FRAME_HEIGHT = window.innerHeight

const DistrictPage = lazy(() => import('./components/DistrictPage'))
const SchoolPage = lazy(() => import('./components/SchoolPage'))
const EmbedPage = lazy(() => import('./components/EmbedPage'))

// Routes:
//   #/?county=Wood                  landing focused on one county ("all" = every county)
//   #/6223?peers=4970,0196          district page, peers preselected
//   #/6223/school/0400?vs=0380      one school within a district (vs = sibling schools compared)
//   #/embed/6223/act?metric=...     story mode: one chart, minimal chrome
//   #/embed/6223/act?school=0360    story mode for one school
function parseHash() {
  const [path, query] = window.location.hash.replace(/^#\/?/, '').split('?')
  const params = new URLSearchParams(query || '')
  const peers = (params.get('peers') || '').split(',').filter(Boolean)
  return {
    path: path.replace(/\/+$/, ''), peers,
    metric: params.get('metric') || '',
    county: params.get('county') || '',
    school: params.get('school') || '',
    // School pages: other schools of the same district to compare with.
    vs: (params.get('vs') || '').split(',').filter(Boolean),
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
    // Measure the content (body), not the document: inside an iframe the
    // document is never shorter than the frame itself, so reporting its
    // scrollHeight could make the frame grow but never shrink — going
    // from an 8,000px district page back to the landing page left
    // thousands of pixels of blank frame.
    const post = () =>
      window.parent.postMessage(
        { type: 'wpr-education:height', height: Math.ceil(document.body.getBoundingClientRect().height) },
        '*',
      )
    const ro = new ResizeObserver(post)
    ro.observe(document.body)
    post()
    return () => ro.disconnect()
  }, [])
}

// Page-level loading inside <main> uses <Loading page>: tall enough to keep
// the footer below the fold, so it doesn't render in view and then get
// shoved down when the page arrives (was a 0.50 layout shift). A fixed
// height, not vh — in the auto-sized iframe vh tracks content height.

// WPR's flag. Rendered even when the data fails to load, so an error
// never looks like a blank or broken embed.
const Masthead = () => (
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
)

export default function App() {
  const [core, setCore] = useState(null)
  const [docs, setDocs] = useState({})
  // Three failure tiers: without index/state nothing can render (fatal);
  // a missing district file breaks one page, not the app; a missing
  // comparison district only costs that one line.
  const [coreError, setCoreError] = useState(null)
  const [docError, setDocError] = useState(null) // { code, error }
  const [failedPeers, setFailedPeers] = useState([])
  const [peerRetry, setPeerRetry] = useState(0)
  const route = useHashRoute()
  useHeightReporter()

  useEffect(() => {
    loadCore().then(setCore, setCoreError)
  }, [])

  const segments = route.path.split('/')
  const isEmbed = segments[0] === 'embed'
  const isSchool = segments[1] === 'school' && !!segments[2]
  const districtCode = isEmbed ? segments[1] : segments[0]
  const entry = core?.index.districts.find((d) => d.dpi_code === districtCode)

  // Which docs this route draws: the district + its peers. The landing
  // renders from index.json summaries alone — no district fetches.
  const included = core?.index.districts.map((d) => d.dpi_code) ?? []
  const neededPeers = entry
    ? route.peers.filter((p) => p !== districtCode && included.includes(p))
    : []
  const peersKey = neededPeers.join(',')
  const merge = (loaded) => setDocs((prev) => ({ ...prev, ...loaded }))

  useEffect(() => {
    if (!entry) return
    setDocError(null)
    loadDocs([districtCode]).then(merge, (error) => setDocError({ code: districtCode, error }))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [core, districtCode])

  useEffect(() => {
    setFailedPeers([])
    for (const p of neededPeers) {
      loadDocs([p]).then(merge, (error) => {
        console.error(error)
        setFailedPeers((prev) => (prev.includes(p) ? prev : [...prev, p]))
      })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [core, peersKey, peerRetry])

  // What the link is asking for. Anything that isn't a real page gets a
  // "not found" panel — never a silent fall-through to the landing page or
  // to a different chart than the one the link names.
  const embedTopic = isEmbed ? TOPICS.find((t) => t.id === segments[2]) : null
  const embedOk = isEmbed && !!entry && segments.length === 3 && !!embedTopic
    && (!route.metric || route.metric in embedTopic.metrics)
  const isLanding = route.path === ''
  const isDistrict = !isEmbed && !!entry && segments.length === 1
  const isSchoolPage = !isEmbed && !!entry && isSchool && segments.length === 3
  const notFound = !!core && !isLanding && !isDistrict && !isSchoolPage && !embedOk
  const pageError = docError && docError.code === districtCode ? docError.error : null

  useEffect(() => {
    // Re-runs on every path change (not just entry identity): school pages
    // set their own refined title after their data loads, and navigating
    // school -> district must reset it even though `entry` is unchanged.
    // A county deep link (#/?county=Wood) names the county, so bookmarks
    // and shared links are distinguishable.
    // School pages title themselves (school name); setting the district
    // title here would overwrite it when switching between schools.
    if (notFound) {
      document.title = 'Page not found — Central Wisconsin School Data'
      return
    }
    if (isSchool && entry) return
    const countyView = !entry && core?.index.districts.some((d) => d.county === route.county)
    document.title = entry
      ? `${entry.label} — Central Wisconsin School Data`
      : countyView
        ? `${route.county} County — Central Wisconsin School Data`
        : 'Central Wisconsin School Data — Wausau Pilot & Review'
  }, [entry, route.path, route.county, core, isSchool, notFound])

  // Only the page's own district blocks rendering. Comparison districts
  // join when their files arrive (validPeers filters on loaded docs), so
  // toggling a peer never blanks the page, loses scroll, or drops focus.
  const docReady = !entry || !!docs[districtCode]
  const ready = !!core && docReady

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

  if (coreError) {
    return (
      <div className={isEmbed ? 'app app-embed' : 'app'}>
        {!isEmbed && <Masthead />}
        <main><ErrorPanel error={coreError} /></main>
      </div>
    )
  }
  // The route is known before any data is: show the real masthead (or the
  // bare embed frame) while index/state load, so nothing jumps when they land.
  if (!core) {
    return isEmbed ? (
      <div className="app app-embed"><Loading label="Loading chart…" /></div>
    ) : (
      <div className="app">
        <Masthead />
        <p className="dateline"><span>&nbsp;</span></p>
        <main><Loading page /></main>
      </div>
    )
  }

  const { index, state } = core
  const validPeers = neededPeers.filter((p) => docs[p])
  const labelOf = (code) => index.districts.find((d) => d.dpi_code === code).label
  const failedPeerLabels = failedPeers.filter((p) => neededPeers.includes(p)).map(labelOf)
  const retryPeers = () => setPeerRetry((n) => n + 1)
  const pageLoading = <Loading page label={entry ? `Loading ${entry.label}…` : undefined} />

  if (isEmbed) {
    return (
      <div className="app app-embed">
        {notFound ? (
          <NotFoundPanel
            title="This chart isn't available"
            href={`${window.location.pathname}#/${entry ? districtCode : ''}`}
            linkLabel="Open Central Wisconsin School Data"
            newTab
          >
            The link points to a district, topic or measure this tool
            doesn't have — it may have been mistyped or shortened.
          </NotFoundPanel>
        ) : pageError ? (
          <ErrorPanel error={pageError} title="Couldn't load this chart" />
        ) : !docReady ? (
          <Loading label="Loading chart…" />
        ) : (
          <ErrorBoundary key={route.path}>
            <Suspense fallback={<Loading label="Loading chart…" />}>
              <EmbedPage
                code={districtCode}
                topicId={segments[2]}
                metric={route.metric}
                schoolCode={route.school}
                frameHeight={INITIAL_FRAME_HEIGHT}
                peers={validPeers}
                failedPeerLabels={failedPeerLabels}
                index={index}
                state={state}
                docs={docs}
              />
            </Suspense>
          </ErrorBoundary>
        )}
      </div>
    )
  }

  return (
    <div className="app">
      <Masthead />
      {/* Dateline: how fresh the data is, on every page, not just the footer. */}
      <p className="dateline">
        <span>
          Data refreshed{' '}
          {new Date(index.generated).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })}
        </span>
        <span>Wausau, Wisconsin</span>
      </p>
      <main tabIndex={-1}>
        {notFound ? (
          entry ? (
            <NotFoundPanel title="Page not found" href={`#/${districtCode}`} linkLabel={`Go to ${entry.label}`}>
              That link doesn't match a page in {entry.label} School District.
            </NotFoundPanel>
          ) : (
            <NotFoundPanel title="District not found">
              That link doesn't match any of the {index.districts.length} central
              Wisconsin districts covered here. It may have been mistyped, or the
              district may be outside this region.
            </NotFoundPanel>
          )
        ) : pageError ? (
          <ErrorPanel error={pageError} title={`Couldn't load ${entry.label}`} />
        ) : !docReady ? (
          pageLoading
        ) : (
          <ErrorBoundary key={route.path}>
            {isSchoolPage ? (
              <Suspense fallback={pageLoading}>
                <SchoolPage
                  districtCode={districtCode}
                  schoolCode={segments[2]}
                  vs={route.vs}
                  index={index}
                  state={state}
                  docs={docs}
                />
              </Suspense>
            ) : isDistrict ? (
              <Suspense fallback={pageLoading}>
                <DistrictPage
                  code={districtCode}
                  peers={validPeers}
                  requestedPeers={neededPeers}
                  failedPeerLabels={failedPeerLabels}
                  onRetryPeers={retryPeers}
                  index={index}
                  state={state}
                  docs={docs}
                />
              </Suspense>
            ) : (
              <Landing index={index} state={state} county={route.county} />
            )}
          </ErrorBoundary>
        )}
      </main>
      <MethodologyFooter generated={index.generated} />
    </div>
  )
}
