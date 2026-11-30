// One school's page: the same topic sections as a district page, with the
// school as the primary line and its district + Wisconsin as context. The
// school's data rides in data/schools/{district_code}.json (all schools of
// one district per file), fetched lazily here.
import { useEffect, useState } from 'react'
import { loadSchools } from '../lib/data'
import { ACCENTS } from '../lib/logos'
import { allDataCSV, downloadCSV, slugify } from '../lib/csv'
import { COLORS, TOPICS, breaksFor, fmtValue, fmtYear, sourceFor } from '../lib/meta'
import ErrorPanel from './ErrorPanel'
import Loading from './Loading'
import SnapshotGrid from './SnapshotGrid'
import TopicSection, { latestCell } from './TopicSection'

// Same darkened fill as the district page's active peer pills (white
// text needs it for contrast).
const peerPillStyle = (color) => {
  const fill = `color-mix(in srgb, ${color} 76%, #000)`
  return { background: fill, borderColor: fill }
}

const MAX_VS = 4

export default function SchoolPage({ districtCode, schoolCode, vs = [], index, state, docs }) {
  const entry = index.districts.find((d) => d.dpi_code === districtCode)
  const districtDoc = docs[districtCode]
  const [schoolsDoc, setSchoolsDoc] = useState(null)
  const [error, setError] = useState(null)

  useEffect(() => {
    let alive = true
    setSchoolsDoc(null)
    setError(null)
    loadSchools(districtCode).then(
      (d) => alive && setSchoolsDoc(d),
      (e) => alive && setError(e),
    )
    return () => { alive = false }
  }, [districtCode])

  const school = schoolsDoc?.schools?.[schoolCode]

  useEffect(() => {
    if (school) {
      document.title = `${school.name} — ${entry.label} — Central Wisconsin School Data`
    } else if (schoolsDoc) {
      document.title = 'School not found — Central Wisconsin School Data'
    }
  }, [school, schoolsDoc, entry.label])

  if (error) return <ErrorPanel error={error} title="Couldn't load the school data" />
  if (!schoolsDoc) return <Loading page label={`Loading ${entry.label} schools…`} />
  if (!school) {
    return (
      <div className="error-panel" role="alert">
        <h2>School not found</h2>
        <p>No school with code {schoolCode} in {entry.label} School District.</p>
        <a className="pill" href={`#/${districtCode}`}>Back to {entry.label}</a>
      </div>
    )
  }

  // The school rides through TopicSection as the primary "doc"; the
  // district itself is the one comparison line. Subgroup files are
  // district-level, so student-group pills stay off (subgroupCode null).
  const doc = {
    district: { dpi_code: schoolCode, dpi_name: school.name },
    topics: school.topics,
  }
  // Comparison lines: the district always, plus sibling schools named in
  // the URL (#/6223/school/0360?vs=0380) — shareable like district peers.
  // Only schools of the same type are offered: an elementary beside a
  // high school shares almost no measures.
  const selectedVs = vs.filter((c) => c !== schoolCode && schoolsDoc.schools[c]).slice(0, MAX_VS)
  const setVs = (list) => {
    window.location.hash = `#/${districtCode}/school/${schoolCode}${list.length ? `?vs=${list.join(',')}` : ''}`
  }
  const toggleVs = (c) => setVs(selectedVs.includes(c) ? selectedVs.filter((x) => x !== c) : [...selectedVs, c])
  const peerDocs = [
    { doc: districtDoc, label: `${entry.label} (district)`, parent: true },
    ...selectedVs.map((c) => ({
      doc: { district: { dpi_code: c, dpi_name: schoolsDoc.schools[c].name }, topics: schoolsDoc.schools[c].topics },
      label: schoolsDoc.schools[c].name,
    })),
  ]
  // District keeps the first palette color; siblings take the next ones.
  const peerColorOf = (key) => COLORS.peers[(selectedVs.indexOf(key) + 1) % COLORS.peers.length]
  const visibleTopics = TOPICS.filter((t) => Object.keys(school.topics[t.id] ?? {}).length > 0)
  // Finance and open enrollment are district-only by nature; the rest are
  // absent because of the grades this school serves.
  const DISTRICT_ONLY = ['finance', 'open_enrollment']
  const missingTopics = TOPICS.filter((t) => !visibleTopics.includes(t) && !DISTRICT_ONLY.includes(t.id))

  // Sibling schools, for switching without a trip back to the district
  // page. A school whose data ends before the district's newest year has
  // closed (or been renamed): say so on its page and park it in its own
  // group in the switcher.
  const lastYearOf = (sc) =>
    Object.values(sc.topics).flatMap((years) => Object.keys(years)).sort().at(-1)
  const siblings = Object.entries(schoolsDoc.schools)
    .map(([scode, sc]) => ({ scode, name: sc.name, last: lastYearOf(sc) }))
    .sort((a, b) => a.name.localeCompare(b.name))
  const newestYear = siblings.map((x) => x.last).sort().at(-1)
  const closedThrough = lastYearOf(school) < newestYear ? lastYearOf(school) : null
  const openSiblings = siblings.filter((x) => x.last === newestYear)
  const closedSiblings = siblings.filter((x) => x.last < newestYear)
  const sameType = openSiblings.filter((x) =>
    x.scode !== schoolCode && schoolsDoc.schools[x.scode].type === school.type)
  const schoolEnroll = latestCell(doc, 'enrollment', 'total_enrollment')

  return (
    <div className="district-page">
      <a className="back-link" href={`#/${districtCode}`}>← {entry.label} School District</a>
      <div
        className="district-header"
        style={ACCENTS[districtCode] ? { borderBottomColor: ACCENTS[districtCode] } : undefined}
      >
        <h2 className="district-title">{school.name}</h2>
        <span className="school-type">{school.type}</span>
      </div>
      {closedThrough && (
        <p className="suppression-note">
          <strong>This school is no longer reporting.</strong> Its data ends
          in {fmtYear(closedThrough)} — it has closed, merged or been renamed.
          The charts below are its history.
        </p>
      )}
      {siblings.length > 1 && (
        <div className="county-picker school-switch">
          <label htmlFor="school-switch">Switch school</label>
          <select
            id="school-switch"
            value={schoolCode}
            onChange={(e) => { window.location.hash = `#/${districtCode}/school/${e.target.value}` }}
          >
            <optgroup label={`${entry.label} schools`}>
              {openSiblings.map((x) => <option key={x.scode} value={x.scode}>{x.name}</option>)}
            </optgroup>
            {closedSiblings.length > 0 && (
              <optgroup label="No longer reporting">
                {closedSiblings.map((x) => (
                  <option key={x.scode} value={x.scode}>{x.name} (through {x.last})</option>
                ))}
              </optgroup>
            )}
          </select>
        </div>
      )}
      {/* Orientation, as on the district page: where this is and how big. */}
      <p className="district-meta">
        {entry.label} School District · {entry.county} County
        {schoolEnroll && !schoolEnroll.cell.suppressed && (
          <> · {fmtValue(schoolEnroll.cell.value, 'count')} students ({fmtYear(schoolEnroll.year)})</>
        )}
      </p>
      <SnapshotGrid topics={visibleTopics} doc={doc} compareDoc={districtDoc} compareLabel="District" stackCompare />
      {sameType.length > 0 && (
        <div className="peer-select">
          <span className="peer-select-label">Compare with:</span>
          {sameType.map((x) => {
            const on = selectedVs.includes(x.scode)
            return (
              <button
                key={x.scode}
                className={`pill peer-pill${on ? ' active' : ''}`}
                aria-pressed={on}
                disabled={!on && selectedVs.length >= MAX_VS}
                style={on ? peerPillStyle(peerColorOf(x.scode)) : undefined}
                onClick={() => toggleVs(x.scode)}
              >
                {x.name}
              </button>
            )
          })}
          {selectedVs.length > 0 && (
            <button className="peer-clear" onClick={() => setVs([])}>
              Clear {selectedVs.length === 1 ? 'comparison' : `all ${selectedVs.length}`}
            </button>
          )}
        </div>
      )}
      <p className="overlay-note">
        Each chart shows {school.name} with the {entry.label} district-wide line
        for context (raw counts leave the district out); rate and score charts add Wisconsin. School-level groups
        are small, so expect more privacy suppression than district views.
      </p>
      <p className="overlay-note missing-topics">
        {missingTopics.length > 0 && (
          <>
            <strong>Not shown for this school:</strong>{' '}
            {missingTopics.map((t) => t.label).join(', ')} — DPI publishes no
            figures here, usually because of the grades the school serves.{' '}
          </>
        )}
        Spending, open enrollment and referenda are reported for the district
        as a whole — see <a href={`#/${districtCode}`}>{entry.label} School District</a>.
      </p>
      <p className="download-all">
        <button
          className="csv-button"
          onClick={() => downloadCSV(`wpr-${slugify(`${entry.label} ${school.name}`)}-all-data.csv`, allDataCSV({
            doc, name: school.name, compare: { label: `${entry.label} (district)`, doc: districtDoc },
            topics: visibleTopics, breaksFor, sourceFor, asOf: state.generated.slice(0, 10),
          }))}
        >
          ↓ All {school.name} data (CSV)
        </button>
        <span>Every topic, measure and year on this page in one file.</span>
      </p>

      {visibleTopics.map((topic) => (
        <TopicSection
          key={`${schoolCode}-${topic.id}`}
          topic={topic}
          doc={doc}
          stateDoc={state}
          peerDocs={peerDocs}
          peerColorOf={peerColorOf}
          subgroupCode={null}
          isSchool
          embed={{ districtCode, school: schoolCode }}
          fileLabel={`${entry.label} ${school.name}`}
          modalSubtitle={`${school.name} · ${entry.label} School District · ${topic.sublabel}`}
        />
      ))}
    </div>
  )
}
