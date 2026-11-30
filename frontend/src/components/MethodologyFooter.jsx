import { useEffect, useRef } from 'react'
import wprBadge from '../assets/wpr-typewriter-badge.png'
import { BREAKS, TOPICS } from '../lib/meta'

const topicLabel = (id) => TOPICS.find((t) => t.id === id)?.label ?? id
const metricLabel = (topicId, m) => TOPICS.find((t) => t.id === topicId)?.metrics[m]?.label ?? m

export default function MethodologyFooter({ generated }) {
  const refreshed = new Date(generated).toLocaleDateString('en-US', {
    year: 'numeric', month: 'long', day: 'numeric',
  })
  // The reference sections are collapsed on screen (the footer used to be
  // nine paragraphs under every page) but a printed report needs them
  // all: open them for printing, then put back whatever was closed.
  const ref = useRef(null)
  useEffect(() => {
    let closed = []
    const open = () => {
      // ...and the chart notes' collapsed paragraphs, which live outside the footer.
      closed = [...document.querySelectorAll('.methodology details:not([open]), details.break-detail:not([open])')]
      closed.forEach((d) => { d.open = true })
    }
    const restore = () => {
      closed.forEach((d) => { d.open = false })
      closed = []
    }
    window.addEventListener('beforeprint', open)
    window.addEventListener('afterprint', restore)
    return () => {
      window.removeEventListener('beforeprint', open)
      window.removeEventListener('afterprint', restore)
    }
  }, [])
  const breaks = [...BREAKS].sort((a, b) => a.school_year.localeCompare(b.school_year))
  return (
    <footer className="methodology" ref={ref}>
      <h2>About this data</h2>
      <p>
        <strong>Source.</strong> Wisconsin Department of Public Instruction,{' '}
        <a href="https://dpi.wi.gov/wisedash/public/download-files" target="_blank" rel="noreferrer">
          WISEdash certified download files
        </a>, plus DPI's open enrollment, school finance and referenda records
        (linked below). Data covers public school districts and their schools;
        private schools are not included. Last refreshed{' '}
        <span className="mono">{refreshed}</span>; everything is re-pulled in full twice a
        year (assessments each fall, enrollment and engagement topics each spring), so
        prior years can shift when DPI issues corrections.
      </p>
      <p>
        <strong>Suppressed values.</strong> DPI redacts results for very small student
        groups to protect student privacy. Where you see "suppressed for student
        privacy," the state withheld the number — it is not a zero, and we never
        estimate it.
      </p>
      <p>
        <strong>Changes that break comparisons.</strong> Testing and reporting rules
        change over time. Numbered markers on the affected charts flag each of
        these moments, and a year-to-year change is never shown across one that
        makes the two years incomparable.
      </p>
      <details>
        <summary>All {breaks.length} changes flagged on the charts</summary>
        <ul>
          {breaks.map((b) => (
            <li key={b.id}>
              <strong>{b.school_year} — {b.label}</strong>{' '}
              <span className="break-topic">({b.topics.map(topicLabel).join(', ')} charts{b.metrics ? `: ${b.metrics.map((m) => metricLabel(b.topics[0], m)).join(', ')}` : ''})</span>.{' '}
              {b.detail}
            </li>
          ))}
        </ul>
      </details>
      <details>
        <summary>How each measure is defined</summary>
      <p>
        Graduation is the 4-year cohort rate for regular
        diplomas. Dropout rate covers grades 7–12. A student is chronically absent if
        enrolled at least 90 days and present for less than 90% of them. ACT figures
        are the census grade-11 statewide administration (not graduating-class ACT
        averages). Forward Exam figures are the share of students in grades 3–8
        scoring in the top two performance levels, all tested grades combined.
        PreACT is the grade 9–10 companion to the ACT. AP figures cover every
        Advanced Placement exam taken, with "3+" the score colleges commonly
        credit. Enrollment is the certified third-Friday-of-September headcount.
      </p>
      </details>
      <details>
        <summary>Why only some charts have a U.S. line</summary>
      <p>
        Some charts carry a dotted "United States"
        line; most deliberately don't. Graduation gets one because the national
        figure (
        <a href="https://nces.ed.gov/programs/digest/d23/tables/dt23_219.46.asp" target="_blank" rel="noreferrer">
          NCES, 4-year adjusted cohort graduation rate
        </a>
        ) uses the same federal methodology Wisconsin reports into, and enrollment's
        percent-change view gets one (
        <a href="https://nces.ed.gov/programs/digest/d23/tables/dt23_203.10.asp" target="_blank" rel="noreferrer">
          NCES fall enrollment, actual years only
        </a>
        ). ACT gets none: Wisconsin tests <em>every</em> 11th-grader, while the
        widely quoted national ACT average covers only students who chose to take
        the test — the populations aren't comparable. Chronic absenteeism gets none
        because the federal count (15+ days missed) uses a different definition
        than Wisconsin's percentage-based rate. National data also runs one to
        three years behind DPI's, so the U.S. line ends earlier.
      </p>
      </details>
      <details>
        <summary>Open enrollment figures</summary>
      <p>
        Transfer figures come from DPI's July
        final aid-payment file (
        <a href="https://dpi.wi.gov/open-enrollment/data/aid-adjustments" target="_blank" rel="noreferrer">
          pupil transfers and aid adjustments
        </a>
        ). They count full-time-equivalent aid membership, not September
        headcounts, so they won't match enrollment exactly. A district's
        transfers aren't necessarily to or from its neighbors — statewide
        virtual charter schools draw students from anywhere in Wisconsin.
      </p>
      </details>
      <details>
        <summary>Finance and referenda figures</summary>
      <p>
        Cost per member sums the audited cost categories
        in DPI's{' '}
        <a href="https://dpi.wi.gov/sfs/statistical/cost-revenue/section-d" target="_blank" rel="noreferrer">
          comparative cost data
        </a>{' '}
        and divides by resident membership; revenue limit per member is the
        statutory cap from DPI's longitudinal survey (set in advance, so it runs a
        year ahead of audited costs). Referenda come from DPI's{' '}
        <a href="https://sfs.dpi.wi.gov/wisfpr/SchoolDistrictReferendaReport?moduleId=11" target="_blank" rel="noreferrer">
          school district referenda database
        </a>
        . Membership counts differ from enrollment headcounts — don't mix the two.
      </p>
      </details>
      <p className="methodology-last">
        <strong>Logos.</strong> School logos are the districts' own marks, shown
        small for identification only, from each district's official website.
      </p>
      <p className="credit">
        <img className="credit-badge" src={wprBadge} alt="" />
        <span>
          Data via Wisconsin DPI public files · refreshed twice a year. Not
          affiliated with or endorsed by the Wisconsin Department of Public
          Instruction or any school district shown.
          <br />
          <a href="https://wausaupilotandreview.com" target="_blank" rel="noreferrer">Wausau Pilot &amp; Review</a>{' '}
          · 715-301-5539 · Code and data are public on{' '}
          <a href="https://github.com/RowanFlynnPilot/wpr-education" target="_blank" rel="noreferrer">GitHub</a>.
        </span>
      </p>
      {/* On paper the link back is the only way to find this view again. */}
      <p className="print-only print-url">
        Printed from {window.location.href} · data refreshed {refreshed}
      </p>
    </footer>
  )
}
