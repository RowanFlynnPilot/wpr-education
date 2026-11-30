import { useEffect, useState } from 'react'
import wprBadge from '../assets/wpr-typewriter-badge.png'
import { loadSchools } from '../lib/data'
import { emptySeriesText, seriesStatus, suppressedYears } from '../lib/chartData'
import { ACCENTS } from '../lib/logos'
import { COLORS, TOPICS, breaksFor, fmtYear, sourceFor } from '../lib/meta'
import { buildSeriesList } from '../lib/series'
import ChartLegend from './ChartLegend'
import ErrorPanel, { NotFoundPanel } from './ErrorPanel'
import Loading from './Loading'
import TrendChart from './TrendChart'

// Story mode: one district, one topic, one chart, minimal chrome — made to
// sit inside an article next to the paragraph it illustrates.
// Route: #/embed/{dpi_code}/{topic}?metric=...&peers=...
// With ?school={school_code} the chart is that school's, with its district
// as the comparison line (same rules as the school page).
export default function EmbedPage({ code, topicId, metric, schoolCode, peers, failedPeerLabels = [], index, state, docs }) {
  const [schoolsDoc, setSchoolsDoc] = useState(null)
  const [schoolError, setSchoolError] = useState(null)
  useEffect(() => {
    if (!schoolCode) return
    let alive = true
    loadSchools(code).then((d) => alive && setSchoolsDoc(d), (e) => alive && setSchoolError(e))
    return () => { alive = false }
  }, [code, schoolCode])

  const topic = TOPICS.find((t) => t.id === topicId) ?? TOPICS[0]
  const chosenMetric = metric && topic.metrics[metric] ? metric : topic.defaultMetric
  const meta = topic.metrics[chosenMetric]
  const entry = index.districts.find((d) => d.dpi_code === code)
  const school = schoolCode ? schoolsDoc?.schools?.[schoolCode] : null
  const toolHref = `${window.location.pathname}#/${code}`
  if (schoolCode && schoolError) return <ErrorPanel error={schoolError} title="Couldn't load the school data" />
  if (schoolCode && !schoolsDoc) return <Loading label="Loading chart…" />
  if (schoolCode && !school) {
    return (
      <NotFoundPanel title="School not found" href={toolHref} linkLabel={`Open ${entry.label} in the full tool`} newTab>
        No school with code {schoolCode} in {entry.label} School District.
      </NotFoundPanel>
    )
  }
  const doc = school
    ? { district: { dpi_code: schoolCode, dpi_name: school.name }, topics: school.topics }
    : docs[code]
  const subjectLabel = school ? school.name : entry.label
  // A real topic this district or school simply has no rows for (no AP
  // program, a K-8 district and graduation): say so, don't draw an empty chart.
  if (Object.keys(doc.topics[topic.id] ?? {}).length === 0) {
    return (
      <NotFoundPanel title={`No ${topic.label} data for ${subjectLabel}`} href={toolHref} linkLabel={`Open ${entry.label} in the full tool`} newTab>
        DPI publishes no {topic.label} figures for {subjectLabel}, so there
        is no chart to show.
      </NotFoundPanel>
    )
  }

  const others = index.districts.filter((d) => d.dpi_code !== code)
  const peerColorOf = (peerCode) =>
    COLORS.peers[others.findIndex((d) => d.dpi_code === peerCode) % COLORS.peers.length]
  // A school is compared with its own district (except on raw counts,
  // where the district's scale would flatten it); a district with the
  // peers named in the URL.
  const peerDocs = school
    ? (meta.kind === 'count' ? [] : [{ doc: docs[code], label: `${entry.label} (district)` }])
    : peers.map((p) => ({
      doc: docs[p],
      label: index.districts.find((d) => d.dpi_code === p).label,
    }))

  // In an article, the chart is the district's — tint the primary line and
  // fill with the district's own accent (page-chrome colors stay WPR teal
  // inside the full tool, where series colors must mean the same thing on
  // every page; an embed stands alone).
  const accent = ACCENTS[code]
  const seriesList = buildSeriesList({ topic, metric: chosenMetric, doc, stateDoc: state, peerDocs, peerColorOf })
    .map((s) => (s.key === 'district' && accent ? { ...s, color: accent } : s))
  const supYears = suppressedYears(seriesList[seriesList.length - 1].cells)
  const topicBreaks = breaksFor(topic.id, chosenMetric)
  const ownStatus = seriesStatus(seriesList[seriesList.length - 1].cells)
  const othersDrawn = seriesList.slice(0, -1).some((sr) => seriesStatus(sr.cells) === 'ok')
  const emptyText = emptySeriesText(ownStatus, meta.label, subjectLabel, othersDrawn)

  return (
    <main className="embed-page">
      <div className="embed-head" style={accent ? { borderBottomColor: accent } : undefined}>
        <div className="embed-brand">
          <img className="embed-badge" src={wprBadge} alt="" />
          <span className="masthead-kicker">Wausau Pilot &amp; Review</span>
        </div>
        <h1 className="embed-title">
          {subjectLabel}: {topic.label} — {meta.label}
        </h1>
        <p className="topic-sublabel">
          {school && `${entry.label} School District · `}{topic.sublabel}
        </p>
      </div>

      {ownStatus !== 'ok' && !othersDrawn ? (
        <p className="chart-empty" role="status">{emptyText}</p>
      ) : (
        <>
          {ownStatus !== 'ok' && <p className="suppression-note">{emptyText}</p>}
          <TrendChart
            topicId={topic.id}
            metric={chosenMetric}
            kind={meta.kind}
            seriesList={seriesList}
            size="large"
            ariaLabel={`${topic.label} — ${meta.label} trend for ${subjectLabel}`}
          />
        </>
      )}

      <ChartLegend series={[...seriesList].reverse()} kind={meta.kind} />

      {supYears.length > 0 && ownStatus === 'ok' && (
        <p className="suppression-note">
          {subjectLabel} data for {supYears.join(', ')}: <strong>suppressed for student privacy</strong>.
        </p>
      )}

      {failedPeerLabels.length > 0 && (
        <p className="suppression-note" role="alert">
          Couldn't load {failedPeerLabels.join(', ')} for comparison — reload the page to try again.
        </p>
      )}

      {topicBreaks.length > 0 && (
        <ul className="break-notes">
          {topicBreaks.map((b, i) => (
            <li key={b.id} className={`break-note ${b.type}`}>
              <span className="break-badge">{i + 1}</span>
              <span>
                <strong>{fmtYear(b.school_year)}:</strong> {b.label}.
                {b.type === 'comparability_break' && ' Results before and after this line are not comparable.'}
              </span>
            </li>
          ))}
        </ul>
      )}

      <p className="embed-source">
        Source: {sourceFor(topic)} Data as of{' '}
        {new Date(index.generated).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })}
        {' '}·{' '}
        <a
          href={`${window.location.pathname}#/${code}${school ? `/school/${schoolCode}` : ''}`}
          target="_blank"
          rel="noreferrer"
        >
          Explore all districts &amp; topics →
        </a>
      </p>
    </main>
  )
}
