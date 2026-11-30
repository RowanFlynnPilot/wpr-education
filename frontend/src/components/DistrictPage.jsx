import { useState } from 'react'
import { ACCENTS, LOGOS } from '../lib/logos'
import { allDataCSV, downloadCSV, slugify } from '../lib/csv'
import { COLORS, TOPICS, breaksFor, fmtValue, fmtYear, sourceFor } from '../lib/meta'
import { scrollToEl } from '../lib/scroll'
import ReferendaSection from './ReferendaSection'
import SnapshotGrid from './SnapshotGrid'
import TopicSection from './TopicSection'

// Active peer pills carry white text, and several peer line colors are
// under AA as a fill at 11.5px — darken the fill (same hue) rather than
// touching the chart palette.
const peerPillStyle = (color) => {
  const fill = `color-mix(in srgb, ${color} 76%, #000)`
  return { background: fill, borderColor: fill }
}

const MAX_PEERS = COLORS.peers.length

// School-type display order for the schools nav.
const TYPE_ORDER = ['Elementary School', 'Middle School', 'Junior High School',
                    'High School', 'Combined Elementary/Secondary School']
const typeRank = (t) => {
  const i = TYPE_ORDER.indexOf(t)
  return i === -1 ? TYPE_ORDER.length : i
}

// `peers` are the comparison districts whose files have arrived (they
// draw lines); `requestedPeers` is everything the URL asks for, including
// ones still downloading. Selection state follows the request, so a click
// registers at once on a slow connection and a second click can't drop
// the first.
export default function DistrictPage({ code, peers, requestedPeers = peers, failedPeerLabels = [], onRetryPeers, index, state, docs }) {
  const doc = docs[code]
  const [narrow] = useState(() => window.matchMedia('(max-width: 640px)').matches)
  const [compareOpen, setCompareOpen] = useState(requestedPeers.length > 0)
  const [linkCopied, setLinkCopied] = useState(false)
  // Inside the WordPress iframe the address bar shows the article, not
  // this view — so the shareable link has to be handed over explicitly.
  const copyLink = async () => {
    const url = window.location.href
    try {
      await navigator.clipboard.writeText(url)
    } catch {
      window.prompt('Copy this link:', url)
    }
    setLinkCopied(true)
    setTimeout(() => setLinkCopied(false), 2500)
  }
  const entry = index.districts.find((d) => d.dpi_code === code)
  const others = index.districts.filter((d) => d.dpi_code !== code)
  // Only topics this district has data for: many small districts offer no
  // AP exams, and K-8 districts have no PreACT/graduation rows at all.
  const visibleTopics = TOPICS.filter((t) => Object.keys(doc.topics[t.id] ?? {}).length > 0)
  const missingTopics = TOPICS.filter((t) => !visibleTopics.includes(t))

  // Schools nav renders from the roster embedded in the district doc —
  // no extra fetch; the full per-school metrics load only on school pages.
  const schools = Object.entries(doc.schools ?? {})
    .sort(([, a], [, b]) => typeRank(a.type) - typeRank(b.type) || a.name.localeCompare(b.name))
  // Schools whose data ends before the district's newest year are closed
  // (or renamed) — kept browsable as history, but visually parked.
  const newestYear = schools.map(([, s]) => s.last_year).sort().at(-1)
  const openSchools = schools.filter(([, s]) => s.last_year === newestYear)
  const closedSchools = schools.filter(([, s]) => s.last_year < newestYear)
  const enrollment = entry.summary.latest.total_enrollment

  // Peer selection lives in the hash (#/6223?peers=4970,0196) so a specific
  // comparison is shareable and embeddable. Assigning location.hash fires
  // hashchange; App preserves scroll when only the query part changes.
  const setPeers = (list) => {
    window.location.hash = `#/${code}${list.length ? `?peers=${list.join(',')}` : ''}`
  }
  const togglePeer = (peerCode) =>
    setPeers(requestedPeers.includes(peerCode)
      ? requestedPeers.filter((x) => x !== peerCode)
      : [...requestedPeers, peerCode])

  // Each district has a preferred color (stable regardless of toggle
  // order), but 46 districts share 7 colors: when two selected peers
  // would collide, the later-selected one takes the next free color.
  const peerColors = {}
  for (const p of requestedPeers) {
    const taken = new Set(Object.values(peerColors))
    let i = others.findIndex((d) => d.dpi_code === p) % COLORS.peers.length
    for (let n = 0; n < COLORS.peers.length && taken.has(COLORS.peers[i]); n++) {
      i = (i + 1) % COLORS.peers.length
    }
    peerColors[p] = COLORS.peers[i]
  }
  const peerColorOf = (peerCode) => peerColors[peerCode]
  // One line per palette color: past that the chart is unreadable anyway.
  const atCap = requestedPeers.length >= MAX_PEERS

  // Districts closest in enrollment from the rest of the region — the
  // comparison most readers want and the hardest to find by name.
  const sizeOf = (d) => d.summary.latest.total_enrollment?.value
  const similar = enrollment?.value
    ? others
      .filter((d) => d.county !== entry.county && sizeOf(d))
      .sort((a, b) => Math.abs(sizeOf(a) - enrollment.value) - Math.abs(sizeOf(b) - enrollment.value))
      .slice(0, 4)
    : []
  const regionSelected = requestedPeers.filter(
    (p) => index.districts.find((d) => d.dpi_code === p).county !== entry.county).length

  // Open the full region list when a selected peer is only findable
  // there — not for picks made from the similar-size row above it.
  const regionOpen = requestedPeers.some((p) =>
    index.districts.find((d) => d.dpi_code === p).county !== entry.county
    && !similar.some((d) => d.dpi_code === p))

  const peerPill = (d, label = d.label) => {
    const on = requestedPeers.includes(d.dpi_code)
    const pending = on && !peers.includes(d.dpi_code) && !failedPeerLabels.includes(d.label)
    return (
      <button
        key={d.dpi_code}
        className={`pill peer-pill${on ? ' active' : ''}${pending ? ' pending' : ''}`}
        aria-pressed={on}
        aria-busy={pending || undefined}
        disabled={!on && atCap}
        style={on ? peerPillStyle(peerColorOf(d.dpi_code)) : undefined}
        onClick={() => togglePeer(d.dpi_code)}
      >
        {label}
      </button>
    )
  }

  const peerDocs = peers.map((p) => ({
    doc: docs[p],
    label: index.districts.find((d) => d.dpi_code === p).label,
  }))

  const compareControls = (
    <>
        <div className="peer-select">
          <span className="peer-select-label">Compare with {entry.county} County:</span>
          {others.filter((d) => d.county === entry.county).map((d) => peerPill(d))}
          {requestedPeers.length > 0 && (
            <button className="peer-clear" onClick={() => setPeers([])}>
              Clear {requestedPeers.length === 1 ? 'comparison' : `all ${requestedPeers.length}`}
            </button>
          )}
        </div>
        {similar.length > 0 && (
          <div className="peer-select">
            <span className="peer-select-label">Similar size in the region:</span>
            {similar.map((d) => peerPill(d, `${d.label} (${d.county})`))}
          </div>
        )}
        {atCap && (
          <p className="peer-cap" role="status">
            {MAX_PEERS} comparisons is the limit — remove one to add another.
          </p>
        )}
        <details className="peer-more" open={regionOpen}>
          <summary>
            Compare across the region{regionSelected > 0 && ` (${regionSelected} selected)`}
          </summary>
          {[...new Set(others.filter((d) => d.county !== entry.county).map((d) => d.county))]
            .sort()
            .map((county) => (
              <div key={county} className="peer-select peer-select-county">
                <span className="peer-select-label">{county}:</span>
                {others.filter((d) => d.county === county).map((d) => peerPill(d))}
              </div>
            ))}
        </details>
    </>
  )

  return (
    <div className="district-page">
      <a className="back-link" href={`#/?county=${encodeURIComponent(entry.county)}`}>← All districts</a>
      <div className="district-header" style={ACCENTS[code] ? { borderBottomColor: ACCENTS[code] } : undefined}>
        {LOGOS[code] && (
          <span className="logo-chip logo-chip-lg">
            <img src={LOGOS[code]} alt={`${entry.label} School District logo`} />
          </span>
        )}
        <h2 className="district-title">{entry.label} School District</h2>
      </div>
      {/* Orientation: where this is and how big, before any numbers. */}
      <p className="district-meta">
        {entry.county} County
        {enrollment && !enrollment.suppressed && (
          <> · {fmtValue(enrollment.value, 'count')} students ({fmtYear(enrollment.year)})</>
        )}
        {openSchools.length > 0 && <> · {openSchools.length} school{openSchools.length === 1 ? '' : 's'}</>}
        {/* Referenda has no scorecard tile (it is a table, not a metric). */}
        {' · '}
        <a
          href="#referenda"
          onClick={(e) => { e.preventDefault(); scrollToEl(document.getElementById('referenda')) }}
        >
          Referenda history ↓
        </a>
      </p>
      <SnapshotGrid topics={visibleTopics} doc={doc} compareDoc={state} compareLabel="Wis." />
      {narrow ? (
        // Phones: the comparison controls ran to half a screen of pills
        // ahead of the first chart. They fold away until wanted, and open
        // by themselves when a shared link already carries a comparison.
        <details
          className="peer-more compare-box"
          open={compareOpen}
          onToggle={(e) => setCompareOpen(e.currentTarget.open)}
        >
          <summary>
            Compare with other districts
            {requestedPeers.length > 0 && ` (${requestedPeers.length} selected)`}
          </summary>
          {compareControls}
        </details>
      ) : (
        compareControls
      )}
      {failedPeerLabels.length > 0 && (
        <p className="peer-cap peer-failed" role="alert">
          Couldn't load {failedPeerLabels.join(', ')} for comparison.{' '}
          <button className="peer-clear" onClick={onRetryPeers}>Try again</button>
        </p>
      )}
      {schools.length > 0 && (
        // A disclosure, grouped by school type: big districts list 20+
        // schools, which pushed the first chart most of a screen down.
        // Small districts (a handful of schools) start open.
        <details className="peer-more" open={openSchools.length <= 6}>
          <summary>
            Drill into a school ({openSchools.length} school{openSchools.length === 1 ? '' : 's'})
          </summary>
          {[...new Set(openSchools.map(([, s]) => s.type))].map((type) => (
            <div key={type} className="peer-select peer-select-county">
              <span className="peer-select-label">{type.replace(/ School$/, '')}:</span>
              {openSchools.filter(([, s]) => s.type === type).map(([scode, s]) => (
                <a key={scode} className="pill school-pill" href={`#/${code}/school/${scode}`}>
                  {s.name}
                </a>
              ))}
            </div>
          ))}
          {closedSchools.length > 0 && (
            <div className="peer-select peer-select-county">
              <span className="peer-select-label">No longer reporting:</span>
              {closedSchools.map(([scode, s]) => (
                <a
                  key={scode}
                  className="pill school-pill school-pill-closed"
                  href={`#/${code}/school/${scode}`}
                  title={`Data through ${s.last_year}`}
                >
                  {s.name}
                  <span className="visually-hidden"> (data through {s.last_year})</span>
                </a>
              ))}
            </div>
          )}
        </details>
      )}
      <p className="overlay-note">Rate and score charts show Wisconsin statewide as a dashed line; raw-count charts stay district-scale.</p>
      {/* Every chart has its own CSV; this is all of them at once. */}
      <p className="download-all">
        <button
          className="csv-button"
          onClick={() => downloadCSV(`wpr-${slugify(entry.label)}-all-data.csv`, allDataCSV({
            doc, name: entry.label, compare: { label: 'Wisconsin', doc: state },
            topics: visibleTopics, breaksFor, sourceFor, asOf: state.generated.slice(0, 10),
          }))}
        >
          ↓ All {entry.label} data (CSV)
        </button>
        <button className="csv-button" onClick={copyLink}>
          {linkCopied ? '✓ Link copied' : '⧉ Copy link to this view'}
        </button>
        <span className="visually-hidden" role="status">{linkCopied ? 'Link copied.' : ''}</span>
      </p>
      {missingTopics.length > 0 && (
        // A section that is simply absent reads as an oversight: say that
        // DPI has nothing, and for which topics.
        <p className="overlay-note missing-topics">
          <strong>Not shown for {entry.label}:</strong>{' '}
          {missingTopics.map((t) => t.label).join(', ')}. DPI publishes no
          figures for {missingTopics.length === 1 ? 'this topic' : 'these topics'} here
          — usually grades the district doesn't serve or exams it doesn't offer.
        </p>
      )}

      {visibleTopics.map((topic) => (
        <TopicSection
          key={topic.id}
          topic={topic}
          doc={doc}
          stateDoc={state}
          peerDocs={peerDocs}
          peerColorOf={peerColorOf}
          subgroupCode={code}
          embed={{ districtCode: code, peers }}
        />
      ))}
      <ReferendaSection code={code} districtLabel={entry.label} />
    </div>
  )
}
