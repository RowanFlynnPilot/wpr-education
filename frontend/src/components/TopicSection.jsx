// One topic's chart block: metric pills, trend chart, legend, expand
// modal, CSV export, data table, suppression + break notes. Shared by the
// district page (primary = district, peers selectable) and the school
// page (primary = school, the district itself rides as the one "peer").
import { Fragment, useEffect, useRef, useState } from 'react'
import { emptySeriesText, seriesStatus, suppressedYears, tableYears } from '../lib/chartData'
import { chartCSV, downloadCSV, slugify } from '../lib/csv'
import { loadSubgroups } from '../lib/data'
import { embedSnippet, embedUrl } from '../lib/embed'
import { scrollToEl } from '../lib/scroll'
import { DIMENSIONS, breaksFor, fmtTableValue, fmtValue, fmtYear, sourceFor } from '../lib/meta'
import { buildGroupSeriesList, buildSeriesList } from '../lib/series'
import ChartLegend from './ChartLegend'
import ChartModal from './ChartModal'
import Loading from './Loading'
import TrendChart from './TrendChart'

// Mount children once the slot nears the viewport — or, failing that, a
// few seconds after load. A district page carries ten charts; rendering
// them all at once blocked the main thread for ~650ms. Off-screen charts
// therefore trickle in one at a time in the background (staggered via a
// shared counter), so that printing, find-in-page and jump links all see
// real charts shortly after load without anyone having to scroll. The
// slot reserves the chart's height so scroll position holds. (In the
// WordPress iframe the browser measures against the top-level viewport,
// so the viewport trigger still works when embedded.)
let lazyQueue = 0
function LazyMount({ children }) {
  const ref = useRef(null)
  const [shown, setShown] = useState(() => !('IntersectionObserver' in window))
  useEffect(() => {
    if (shown) return
    const show = () => setShown(true)
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) show()
    }, { rootMargin: '500px 0px' })
    io.observe(ref.current)
    const timer = setTimeout(show, 2500 + 350 * lazyQueue++)
    return () => {
      io.disconnect()
      clearTimeout(timer)
      lazyQueue = Math.max(0, lazyQueue - 1)
    }
  }, [shown])
  return <div ref={ref} className="chart-slot">{shown ? children : null}</div>
}

export function latestCell(doc, topicId, metric) {
  const years = doc.topics[topicId] ?? {}
  const have = Object.keys(years).filter((y) => metric in years[y]).sort()
  if (!have.length) return null
  const year = have[have.length - 1]
  return { year, cell: years[year][metric] }
}

function StatBlock({ title, stat, kind }) {
  if (!stat) return null
  return (
    <div className="stat-block">
      <div className="stat-label">{title} <span className="stat-year">({fmtYear(stat.year)})</span></div>
      <div className="stat-value">
        {stat.cell.suppressed ? <span className="suppressed-text">Suppressed</span> : fmtValue(stat.cell.value, kind)}
      </div>
    </div>
  )
}

// subgroupCode: which subgroup file backs the "Break out by" pills —
// null disables them (school pages: subgroup files are district-level).
// modalSubtitle: expanded-chart subtitle; defaults to the district form.
// embed: { districtCode, peers, school } — enables the Embed button, which
// copies a story-embed snippet for the metric currently shown.
// fileLabel: name used in CSV filenames (school pages pass district +
// school, since school names repeat across districts).
// isSchool: the primary line is a school and the one "peer" is its district —
// raw-count charts then drop the district line (7,590 students would
// flatten a 291-student school) and the statewide count stat.
export default function TopicSection({ topic, doc, stateDoc, peerDocs, peerColorOf,
                                       subgroupCode, modalSubtitle, isSchool = false, fileLabel, embed }) {
  const [metric, setMetric] = useState(topic.defaultMetric)
  const [expanded, setExpanded] = useState(false)
  // Which line the legend is highlighting (hover or pin) and which is
  // pinned. Both are checked against the lines actually drawn below: a
  // pinned comparison district that is then removed must not leave every
  // remaining line dimmed.
  const [rawFocusKey, setFocusKey] = useState(null)
  const [pinnedKey, setPinnedKey] = useState(null)
  const [copied, setCopied] = useState(false)
  const copyEmbed = async () => {
    const base = `${window.location.origin}${window.location.pathname}`
    const url = embedUrl(base, embed.districtCode, topic.id, {
      metric: metric === topic.defaultMetric ? '' : metric,
      peers: embed.peers,
      school: embed.school,
    })
    const snippet = embedSnippet(url, `${doc.district.dpi_name}: ${topic.label} — ${topic.metrics[metric].label}`)
    try {
      await navigator.clipboard.writeText(snippet)
    } catch {
      // Clipboard can be blocked inside a third-party iframe: show the
      // snippet so it can be copied by hand.
      window.prompt('Copy this embed code:', snippet)
    }
    setCopied(true)
    setTimeout(() => setCopied(false), 2500)
  }
  // null = compare-districts mode; a dimension id = student-group mode.
  const [dimension, setDimension] = useState(null)
  const [subDoc, setSubDoc] = useState(null)
  const [subError, setSubError] = useState(false)
  const meta = topic.metrics[metric]
  const groupsEnabled = DIMENSIONS.length > 0 && subgroupCode != null

  useEffect(() => {
    if (!dimension || subDoc || !groupsEnabled) return
    setSubError(false)
    let alive = true
    loadSubgroups(subgroupCode).then(
      (d) => alive && setSubDoc(d),
      (err) => {
        console.error(err)
        if (alive) {
          setSubError(true)
          setDimension(null)
        }
      },
    )
    return () => { alive = false }
  }, [dimension, subDoc, subgroupCode, groupsEnabled])

  const groupMode = dimension && subDoc
  const seriesList = groupMode
    ? buildGroupSeriesList({ topic, metric, subDoc, dimension })
    : buildSeriesList({
        topic, metric, doc, stateDoc, peerColorOf,
        // A school's own district dwarfs it on raw counts; sibling
        // schools are the same scale and stay.
        peerDocs: meta.kind === 'count' ? peerDocs.filter((p) => !p.parent) : peerDocs,
      })
  // Compare-districts mode draws state -> peers -> district, so the legend
  // reverses to read district-first; group mode is already in display order.
  const legendList = groupMode ? seriesList : [...seriesList].reverse()
  const focusKey = seriesList.some((sr) => sr.key === rawFocusKey) ? rawFocusKey : null
  const districtCells = groupMode ? {} : seriesList[seriesList.length - 1].cells

  const supYears = suppressedYears(districtCells)
  // Empty states: the page's own line may have nothing to draw (metric
  // never reported, or every year redacted) while comparison lines do.
  const ownStatus = groupMode ? 'ok' : seriesStatus(districtCells)
  const othersDrawn = seriesList.slice(0, -1).some((sr) => seriesStatus(sr.cells) === 'ok')
  const nothingDrawn = groupMode
    ? !seriesList.some((sr) => seriesStatus(sr.cells) === 'ok')
    : ownStatus !== 'ok' && !othersDrawn
  const emptyText = groupMode
    ? `DPI reports no “${meta.label}” figures by student group for ${doc.district.dpi_name}, or every one is suppressed for student privacy.`
    : emptySeriesText(ownStatus, meta.label, doc.district.dpi_name, othersDrawn)
  const groupSuppression = groupMode
    ? seriesList
        .map((s) => ({ label: s.label, years: suppressedYears(s.cells) }))
        .filter((g) => g.years.length)
    : []
  const topicBreaks = breaksFor(topic.id, metric)
  // A marker can sit on a year DPI hasn't published yet (2025-26 ACT):
  // its note says so rather than reading as if the data were here.
  const newestYear = seriesList.flatMap((sr) => Object.keys(sr.cells)).sort().at(-1) ?? ''
  const rowYears = tableYears(seriesList, groupMode ? [] : topicBreaks)
  const tableHasGap = rowYears.some((y) => seriesList.some((sr) => !sr.cells[y]))
  const tableHasSuppressed = seriesList.some((sr) => Object.values(sr.cells).some((c) => c.suppressed))
  const districtStat = latestCell(doc, topic.id, topic.defaultMetric)
  const stateStat = latestCell(stateDoc, topic.id, topic.defaultMetric)
  const defaultMeta = topic.metrics[topic.defaultMetric]
  const parentPeer = peerDocs.find((p) => p.parent)
  const dimLabel = DIMENSIONS.find((d) => d.id === dimension)?.label

  const exportCSV = () => {
    const suffix = groupMode ? `${dimension}-${metric}` : metric
    downloadCSV(
      `wpr-${slugify(fileLabel ?? doc.district.dpi_name)}-${topic.id}-${suffix}.csv`,
      chartCSV(legendList, {
        breaks: groupMode ? [] : topicBreaks,
        metric: `${topic.label}: ${meta.label}`,
        kind: meta.kind,
        asOf: stateDoc.generated.slice(0, 10),
        // The U.S. column, when present, is NCES data, not DPI's.
        source: sourceFor(topic) + (legendList.some((sr) => sr.key === 'nation')
          ? ' United States: NCES Digest of Education Statistics.' : ''),
      }),
    )
  }

  return (
    <section className="topic-section" id={topic.id}>
      <div className="topic-head">
        <div>
          <h3>{topic.label}</h3>
          <p className="topic-sublabel">{topic.sublabel}</p>
          {/* The metric pills are hidden in print; say which one is charted. */}
          <p className="print-only topic-sublabel">Showing: {meta.label}</p>
        </div>
        <div className="topic-stats">
          <StatBlock title={doc.district.dpi_name} stat={districtStat} kind={defaultMeta.kind} />
          {/* School pages: the district figure sits between school and state,
              matching the scorecard above (never for raw counts). */}
          {parentPeer && defaultMeta.kind !== 'count' && (
            <StatBlock
              title={parentPeer.label}
              stat={latestCell(parentPeer.doc, topic.id, topic.defaultMetric)}
              kind={defaultMeta.kind}
            />
          )}
          {!(isSchool && defaultMeta.kind === 'count') && (
            <StatBlock title="Wisconsin" stat={stateStat} kind={defaultMeta.kind} />
          )}
        </div>
      </div>

      {Object.keys(topic.metrics).length > 1 && (
        <div className="pill-row" role="group" aria-label={`${topic.label} metrics`}>
          {Object.entries(topic.metrics).map(([key, m]) => (
            <button
              key={key}
              className={`pill${key === metric ? ' active' : ''}`}
              aria-pressed={key === metric}
              onClick={() => setMetric(key)}
            >
              {m.label}
            </button>
          ))}
        </div>
      )}

      {groupsEnabled && (
        <div className="pill-row dim-row" role="group" aria-label={`${topic.label} student groups`}>
          <span className="dim-row-label">Break out by:</span>
          <button
            className={`pill${dimension === null ? ' active' : ''}`}
            aria-pressed={dimension === null}
            onClick={() => setDimension(null)}
          >
            All students
          </button>
          {DIMENSIONS.map((d) => (
            <button
              key={d.id}
              className={`pill${dimension === d.id ? ' active' : ''}`}
              aria-pressed={dimension === d.id}
              onClick={() => setDimension(d.id)}
            >
              {d.label}
            </button>
          ))}
        </div>
      )}

      {subError && (
        <p className="derived-note" role="alert">
          Couldn't load the student-group data just now — check your connection
          and try the group buttons again.
        </p>
      )}

      {ownStatus !== 'ok' && !nothingDrawn && (
        <p className="suppression-note">{emptyText}</p>
      )}

      {dimension && !subDoc ? (
        <Loading inline label="Loading student groups…" />
      ) : nothingDrawn ? (
        <p className="chart-empty" role="status">{emptyText}</p>
      ) : (
        <LazyMount>
          <TrendChart
            topicId={topic.id}
            metric={metric}
            kind={meta.kind}
            seriesList={seriesList}
            showLabels={!groupMode}
            focusKey={focusKey}
            ariaLabel={
              groupMode
                ? `${topic.label} — ${meta.label} by ${dimLabel} for ${doc.district.dpi_name}`
                : `${topic.label} — ${meta.label} trend for ${doc.district.dpi_name}`
            }
          />
        </LazyMount>
      )}

      {groupMode && (
        <p className="derived-note">
          {doc.district.dpi_name} students only, one line per {dimLabel.toLowerCase()} group
          as reported by DPI. Statewide and peer comparison apply to the all-students view.
        </p>
      )}

      <div className="chart-foot">
        <ChartLegend series={legendList} onFocus={setFocusKey} kind={meta.kind} pinned={pinnedKey} onPin={setPinnedKey} />
        <div className="chart-actions">
          {!nothingDrawn && (
            <button className="csv-button" onClick={() => setExpanded(true)} aria-haspopup="dialog">
              ⤢ Expand
            </button>
          )}
          <button className="csv-button" onClick={exportCSV}>
            ↓ CSV
          </button>
          {embed && !groupMode && (
            <button className="csv-button" onClick={copyEmbed}>
              {copied ? '✓ Copied' : '</> Embed'}
            </button>
          )}
          <span className="visually-hidden" role="status">{copied ? 'Embed code copied.' : ''}</span>
          <button
            className="csv-button"
            aria-label="Top — back to the at-a-glance summary"
            onClick={() => scrollToEl(document.querySelector('.snapshot-grid'), 'center')}
          >
            ↑ Top
          </button>
        </div>
      </div>

      {expanded && (
        <ChartModal
          title={`${topic.label} — ${meta.label}${groupMode ? ` by ${dimLabel.toLowerCase()}` : ''}`}
          subtitle={modalSubtitle ?? `${doc.district.dpi_name} School District · ${topic.sublabel}`}
          onClose={() => setExpanded(false)}
        >
          <TrendChart
            topicId={topic.id}
            metric={metric}
            kind={meta.kind}
            seriesList={seriesList}
            size="large"
            showLabels={!groupMode}
            focusKey={focusKey}
            ariaLabel={`${topic.label} — ${meta.label} trend for ${doc.district.dpi_name}, expanded`}
          />
          <ChartLegend series={legendList} onFocus={setFocusKey} kind={meta.kind} pinned={pinnedKey} onPin={setPinnedKey} />
          {/* The page behind is covered: carry what the chart's markers and
              gaps mean into the dialog. */}
          {ownStatus !== 'ok' && <p className="suppression-note">{emptyText}</p>}
          {!groupMode && ownStatus === 'ok' && supYears.length > 0 && (
            <p className="suppression-note">
              {doc.district.dpi_name} data for {supYears.join(', ')}:{' '}
              <strong>suppressed for student privacy</strong>.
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
          <p className="chart-modal-source">
            Source: {sourceFor(topic)} Data as of{' '}
            {new Date(stateDoc.generated).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })}.
          </p>
        </ChartModal>
      )}

      <details className="data-table">
        <summary>View the numbers</summary>
        {/* Focusable so keyboard users can scroll a wide or tall table. */}
        <div
          className="data-table-scroll"
          tabIndex={0}
          role="region"
          aria-label={`${topic.label} — ${meta.label}, table of numbers`}
        >
          <table>
            <caption className="visually-hidden">
              {topic.label} — {meta.label} by school year
            </caption>
            <thead>
              <tr>
                <th scope="col">School year</th>
                {legendList.map((s, i) => (
                  <th key={s.key} scope="col" className={i === 0 && !groupMode ? 'col-primary' : undefined}>
                    {/* The line's color, so a column can be matched to the chart. */}
                    <span
                      className="table-swatch"
                      style={s.dash ? { borderTop: `2px dashed ${s.color}`, height: 0, background: 'none' } : { background: s.color }}
                    />
                    {s.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {/* Newest year first. A year carrying a methodology marker shows
                  its chart number; a hard break also rules the table off and
                  says so in words, since a table has no dashed line to stop a
                  comparison. */}
              {rowYears.map((year) => {
                const hard = topicBreaks.find((b) => b.school_year === year && b.type === 'comparability_break')
                return (
                  <Fragment key={year}>
                    <tr className={hard ? 'row-break' : undefined}>
                      <th scope="row">
                        {topicBreaks.map((b, i) => b.school_year === year && (
                          <span key={b.id} className="break-badge" title={b.label}>
                            {i + 1}<span className="visually-hidden"> {b.label}.</span>
                          </span>
                        ))}
                        {fmtYear(year)}
                      </th>
                      {legendList.map((s, i) => {
                        const cell = s.cells[year]
                        const cls = [cell?.suppressed && 'cell-suppressed', i === 0 && !groupMode && 'col-primary']
                          .filter(Boolean).join(' ')
                        return (
                          <td key={s.key} className={cls || undefined}>
                            {!cell ? '—' : cell.suppressed ? 'Suppressed' : fmtTableValue(cell.value, meta.kind)}
                          </td>
                        )
                      })}
                    </tr>
                    {hard && (
                      <tr className="row-break-note">
                        <td colSpan={legendList.length + 1}>
                          <span>↑ {fmtYear(year)} and later are not comparable with the years below.</span>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                )
              })}
            </tbody>
          </table>
        </div>
        {(tableHasGap || tableHasSuppressed) && (
          <p className="table-key">
            {tableHasGap && <>— not reported for that year</>}
            {tableHasGap && tableHasSuppressed && ' · '}
            {tableHasSuppressed && <>Suppressed: withheld by DPI for student privacy — not zero</>}
          </p>
        )}
      </details>

      {meta.derivedFrom && (
        <p className="derived-note">
          {groupMode
            ? "Percent change is computed against each group's own first year of data."
            : isSchool
              ? "Percent change is computed against each line's own first year of data — the school's first reported year, which can be later than the district's."
              : `Percent change is computed against each district's own first year of data (${fmtYear('2005-06')} for every district shown and the state).`}
        </p>
      )}

      {!groupMode && ownStatus === 'ok' && supYears.length > 0 && (
        <p className="suppression-note">
          {doc.district.dpi_name} {metric === topic.defaultMetric ? '' : `${meta.label.toLowerCase()} `}
          data for {supYears.join(', ')}: <strong>suppressed for student privacy</strong>{' '}
          (DPI redacts results for very small student groups) — marked ⊖ on the chart's baseline.
        </p>
      )}

      {groupMode && groupSuppression.length > 0 && (
        <p className="suppression-note">
          <strong>Suppressed for student privacy</strong> (small groups; DPI
          redacts, we never estimate):{' '}
          {groupSuppression.map((g, i) => (
            <span key={g.label}>
              {i > 0 && '; '}
              {g.label} ({g.years.length === 1 ? g.years[0] : `${g.years.length} years`})
            </span>
          ))}
          . Suppressed years appear as gaps in the lines and as "Suppressed" in
          the table above.
        </p>
      )}

      {topicBreaks.length > 0 && (
        <ul className="break-notes">
          {topicBreaks.map((b, i) => {
            const head = (
              <>
                <strong>{fmtYear(b.school_year)}: {b.label}.</strong>
                {b.school_year > newestYear && (
                  <span className="break-pending"> {fmtYear(b.school_year)} results are not yet published.</span>
                )}
              </>
            )
            return (
              <li key={b.id} className={`break-note ${b.type}`}>
                <span className="break-badge">{i + 1}</span>
                {b.type === 'comparability_break' ? (
                  // A hard break is the one note nobody should have to open.
                  <span>
                    {head} {b.detail}
                    <em> Values on either side of this line are not directly comparable, so the trend line breaks.</em>
                  </span>
                ) : (
                  // Context notes: the headline stays visible, the paragraph
                  // opens on demand (and for print — see MethodologyFooter).
                  <details className="break-detail">
                    <summary>{head}</summary>
                    <p>{b.detail}</p>
                  </details>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
