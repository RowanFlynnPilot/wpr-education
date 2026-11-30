# wpr-education

Wisconsin education data tracker for Wausau Pilot & Review (WPR).
**Region-first, statewide-ready:** the pipeline ingests statewide DPI files;
the frontend presents only the districts listed in `config/districts.json` —
currently 47 districts across Marathon County and its eight neighbors
(Clark, Langlade, Lincoln, Portage, Shawano, Taylor, Waupaca, Wood; regional
expansion approved 2026-07-26). Expanding coverage further is a config
change, never a pipeline change.

## What this is

Public-facing tracker of test scores (Forward, PreACT, ACT, AP),
graduation, dropouts, chronic absenteeism, enrollment, open enrollment,
district finance and referenda for central Wisconsin school districts and
their schools (branded "Central Wisconsin School Data"), with statewide,
national and peer-district comparison, embedded on wausaupilotandreview.com
via iframe.

This is also the third reference implementation for the OEC Ledger Framework —
the **bulk-file ingestion variant** (vs. the scraper variant proven by the Care
Ledger). Keep the pipeline pattern clean and generic where it costs nothing.

## Architecture (standard WPR pipeline, bulk-file variant)

```
DPI WISEdash statewide CSVs (manual download URLs in pipeline/sources.py)
  -> pipeline/  (Python: download -> validate -> normalize)
  -> data/      (static JSON, committed to the repo)
  -> frontend/  (React + Vite, reads data/ at build time)
  -> GitHub Pages
  -> WordPress iframe embed
```

No scraping. No scheduled Actions. Refresh is a **manual run, twice a year**:

- **Fall:** assessments (ACT, Forward, PreACT, AP)
- **Spring:** enrollment, attendance/absenteeism, graduation/completion, dropouts

Every refresh **re-pulls ALL years for ALL topics.** DPI publishes errata after
initial publication; appending new years while keeping old files would silently
preserve corrected errors. There is no incremental mode.

## Non-negotiables

1. **Suppressed cells are nulls, never zeros.** DPI redacts small cells
   (marker: `*`). Normalize to `{"value": null, "suppressed": true}`. The
   validator throws on any cell it cannot classify as a number or a known
   suppression marker. The frontend renders suppressed cells as "suppressed
   for student privacy," never as an empty chart or a zero.
2. **Methodology breaks are first-class data.** `config/breaks.json` lists
   every comparability break and annotation. Every trend chart renders the
   breaks that apply to its topic. This is the product's credibility edge —
   most outlets draw a line straight through 2023-24 as if nothing changed.
3. **The district list is editorial and hand-maintained.** Never derive
   presented districts from a DPI county field. Inclusion of cross-county
   districts (Abbotsford, Colby, Auburndale, Wittenberg-Birnamwood) is a
   newsroom decision recorded in config.
4. **Statewide ingest, county presentation.** `data/` contains every Wisconsin
   district plus statewide totals. Only `config/districts.json` decides what
   gets a page. State averages and peer comparisons come free as a result.
5. **Fail fast.** Unknown column, unresolvable district code, empty source
   registry, cell that isn't a number or a suppression marker: throw with a
   specific message. No fallbacks, no defaults, no partial refresh.

## Data model

Pipeline output, all committed:

- `data/index.json` — presented districts (from config, with `county` and
  a landing summary: enrollment trend + latest headline metrics per
  district, so the landing page renders without fetching district files,
  plus `schools`: `[[school_code, name], ...]` for schools still reporting
  — the landing search index, `frontend/src/lib/search.js`); the
  frontend's routing source.
- `data/districts/{dpi_code}.json` — one file per district (ALL Wisconsin
  districts, not just presented ones), all topics, all years. Config
  districts also carry a `schools` roster (`school_code -> {name, type,
  last_year}`) so the district page can list its schools without fetching
  the full schools file.
- `data/state.json` — statewide totals, same shape as a district file.
- `data/schools/{dpi_code}.json` — per-school breakdowns for config
  districts only (schema: `schemas/school.schema.json`): `schools ->
  school_code -> {name, type, topics}` where `type` is DPI's GRADE_GROUP
  school-type label. School rows carry their type in GRADE_GROUP instead
  of `[All]`, so school selection filters on SCHOOL_NAME not starting
  with `[`. Closed schools stay in the file with their historical years —
  the frontend dims them. No statewide school file (that would be every
  school in Wisconsin).

Every metric cell is `{"value": <number|null>, "suppressed": <bool>}`, with
`value == null` iff `suppressed == true` (enforced by the validator, described
in `schemas/district.schema.json`).

Metrics per topic (chosen from the real files; see `pipeline/normalize.py`
for exact derivations and `pipeline/sources.py` for source-file recon notes):

- `act` (2014-15+, grade-11 census ACT, `TEST_GROUP == "ACT"` only):
  `composite_avg`, `english_avg`, `math_avg`, `reading_avg`, `science_avg`
  (per-subject `AVERAGE_SCORE`), `tested_count`, `participation_pct`
  (from Composite `GROUP_COUNT` minus its "No Test" row).
- `preact` (2022-23+, grades 9-10 PreACT Secure, `TEST_GROUP == "PreACT"`):
  `composite_avg_gr9`, `composite_avg_gr10`.
- `ap` (2006-07+, Advanced Placement, `AP_EXAM == "[All]"` rollup only —
  per-exam detail deliberately not ingested): `students_tested`,
  `exam_count`, `pct_3_or_above`.
- `graduation` (2009-10+, cohort completion, regular diploma — status
  matched on the `"Completed - Regular"` prefix because the label drifts
  across years): `grad_rate_4yr` (computed grad/cohort), `grad_count_4yr`,
  `cohort_count_4yr`; plus `grad_rate_5yr`/`grad_rate_6yr` where the
  TIMEFRAME rows exist (a file year's 5-year rate belongs to the cohort
  that was five years out as of that year — DPI's own presentation).
- `dropouts` (2005-06+, grades 7-12): `dropout_rate`, `dropout_count`.
- `absenteeism` (2005-06+): `chronic_absenteeism_rate` (ESSA/STATE
  `ABSENCE_RATE`), `attendance_rate` (from the attendance CSV inside the
  attendance_dropouts ZIP; `--` there means 0 possible days → metric omitted,
  not suppressed).
- `enrollment` (2005-06+, certified 3rd-Friday-of-September headcount):
  `total_enrollment`.
- `forward` (2015-16+ EXCEPT 2019-20 — no COVID-year administration;
  grades 3-8 Forward Exam, `TEST_GROUP == "Forward"`, grades 3-8 only for
  a stable definition): `ela_prof_pct`, `math_prof_pct`,
  `science_prof_pct`, `socstudies_prof_pct` — percent in the top two
  performance categories (Proficient/Advanced through 2022-23,
  Meeting/Advanced from 2023-24 — a HARD comparability break,
  `cutscores-2023-24-forward`, separate from the ACT annotation entry so
  the ACT line stays connected). The files have per-grade rows only; the
  combined rate is summed from per-grade counts against DPI's own
  GROUP_COUNT denominators, and suppresses whenever any contributing
  count is redacted. Forward ZIPs 2020-21+ split one member across two
  CSVs — refresh.py concatenates same-member CSVs after a column check.
- `open_enrollment` (2016-17+, NOT a WISEdash file — the Open Enrollment
  program office's July-final "pupil transfers and aid adjustments" xlsx,
  registered in `sources.XLSX_FILES` and parsed by
  `normalize.build_open_enrollment`): `pupils_in`, `pupils_out`,
  `net_pupils`, `aid_in`, `aid_out`, `net_aid` (whole dollars, never
  redacted). Counts are FTE-based aid membership, not September
  headcounts. Counts under 20 are redacted from 2019-20 on
  (`oe-redaction-2019-20` annotation); cells are used verbatim — DPI
  sometimes redacts NET while a component is visible, and computing the
  net would un-redact it. District-level only: no statewide row, no
  subgroup or school breakdowns.
- `finance` (SFS longitudinal workbooks, `sources.FINANCE_FILES`, parsed
  by `normalize.build_finance`; never redacted): `cost_per_member`
  (2008-09+; audited cost categories summed / resident membership —
  category composition drifts at DPI's 2023 recalculation, annotated as
  `compcost-recalc-2023-24`; the workbook carries one year beyond DPI's
  published audited range, capped via the served filename's `to_NNNN`
  token) and `revenue_limit_per_member` (1993-94+; statutory cap, set in
  advance so it runs a year ahead). District-level only. Finance
  workbooks key districts by UNPADDED numeric code (zero-filled in the
  builder), have junk header/filler rows, stray whitespace cells, and
  cached `#DIV/0!` formula errors for zero-membership years — all
  handled explicitly.

**Referenda** (`data/referenda/{dpi_code}.json`, schema
`schemas/referenda.schema.json`) — an event list, not metric cells:
every school-funding ballot question since 1990 from WiSFPR
(`sources.REFERENDA_ENDPOINT`, a JSON-over-POST app endpoint — always
send the explicit date range or it silently returns only the current
year). Config districts only. Upcoming votes ride along with status
"Before the Vote Date". Rendered as a table on the district page
(`ReferendaSection`), newest first, with pass rate in the header.

Statewide rows ride through the pipeline as DPI code `0000` and land in
`data/state.json`.

**Subgroups.** `data/subgroups/{dpi_code}.json` (schema:
`schemas/subgroup.schema.json`) carries the same metrics broken out by
student group: `topics -> topic -> year -> dimension -> group -> metric ->
cell`. Dimensions: `race_ethnicity`, `econ_status`, `disability`
(SwD/SwoD — the by-condition "Disability" GROUP_BY is deliberately not
ingested), `el_status` ("ELL Status"/"ELL/LEP" harmonized to "EL" across
DPI's rename). Group labels are otherwise DPI's verbatim
(`GROUP_BY_VALUE`); `[Data Suppressed]` bucket rows are skipped. Subgroup
files exist only for the config districts + statewide (48 files; all 507
would grow the repo substantially for districts nobody can route to);
adding a district still needs no pipeline change. ACT participation
for a group is suppressed when every Composite result row is redacted —
a missing "No Test" row only means zero non-testers when results are
actually enumerated.

## Refresh workflow

```powershell
python -m pip install -r pipeline/requirements.txt
python pipeline/refresh.py
```

`refresh.py` downloads every URL in `pipeline/sources.py`, validates, rebuilds
`data/` from scratch, and validates output against `schemas/`. Commit the
resulting `data/` diff — the diff itself is the editorial review surface
(unexpected changes to prior years = errata worth a story).

Tests: `python -m pytest pipeline/tests` (pipeline rules on synthetic
inputs — suppression, never computing around a redaction, fail-fast
parsing, the output validator) and `npm test` in `frontend/`. Both gate
the Pages deploy. After refactoring `normalize.py`/`refresh.py`, also
rebuild with `--reuse-raw` and confirm `git diff data` shows only
`generated` timestamps — key ORDER counts (a 2026-11 cleanup reordered
school `name`/`type` keys and churned 47 files before it was caught).

`generated` (the public "Last refreshed" date) is the DOWNLOAD time,
recorded in `pipeline/raw/downloaded_at.txt` by a real refresh and reused
by `--reuse-raw` — a cached rebuild never moves the date.

Dev only: `python pipeline/refresh.py --reuse-raw` rebuilds from the previous
run's `pipeline/raw/` cache without downloading — for iterating on
`normalize.py`. Never use it for a real refresh (it can ship stale data; the
flag prints a warning for exactly that reason).

Before each refresh, check DPI's master errata page and the per-topic "About
the Data" pages for definition changes; record any new break in
`config/breaks.json`. Also check whether NCES has published new actual years
for the two national series in `config/national.json` (4-year ACGR, table
219.46; fall enrollment actuals, table 203.10 — never include its projected
years) and extend that file by hand, keeping the per-series citations.

## Scope

Ten topics: `act`, `forward`, `preact`, `ap`, `graduation`, `dropouts`,
`absenteeism`, `enrollment`, `open_enrollment`, `finance` — plus the
referenda event tables (AP + PreACT added 2026-07-26; Forward, open
enrollment, finance, referenda + school-level data added 2026-08-22).

- Parked: postsecondary enrollment (20 years of files exist, but the
  file has no rate/denominator — GROUP_COUNT is the count of ENROLLED
  graduates, verified 2026-07-26 — so the rate needs a careful join
  against hs_completion completer counts; treat as its own project).
- Not worth it / stale: habitual_truancy downloads end at 2016-17;
  retention rates are ~0.2% everywhere; postgrad_plans is self-reported
  intent; act_graduates is a different population than the census ACT.
- Later: discipline (3 file families).

## Frontend

React + Vite in `frontend/`, deployed to GitHub Pages, embedded via iframe.

- WPR design system: teal `#3A867C`, cream `#F6F2E9`, Fraunces (display),
  Public Sans (body), JetBrains Mono (data) — the "Follow the Money"
  system in the `wpr-brand` skill. Brand invariants applied 2026-11-28:
  flag (seal + linked wordmark + the exact tagline "Where Locals Look
  First For News"), thick-over-thin double rule under it, and a footer
  with provenance, a DPI non-affiliation line, and
  `Wausau Pilot & Review · 715-301-5539`.
- Header: the tool title links home (`#/`); a dateline under the double
  rule shows "Data refreshed {date}" on every page, with "Wausau,
  Wisconsin" at right (dropped under 420px to stay on one line).
- District pages open with an "At a glance" snapshot grid (each visible
  topic's default metric, latest year, with Wisconsin's figure where the
  state doc has one) that doubles as the jump nav. Deliberately neutral —
  no good/bad coloring, since higher is worse for some metrics. Each
  tile also states the one-year change (`lib/snapshot.js`), omitted when
  either year is suppressed, the prior year is missing, or a hard
  comparability break lands on the newest year.
- Contrast: white text sits on `--teal-dark`, never `--teal` (4.3:1 at
  pill size); active peer pills darken the peer color with `color-mix`
  rather than changing the chart palette.
- Core view: district page with per-topic trend charts — selected district vs.
  statewide vs. selectable county peers.
- Peer picker: same-county pills, a "Similar size in the region" row (the
  four out-of-county districts closest in enrollment, from index.json),
  then the full region behind a disclosure. Capped at 7 comparisons (one
  per palette color); colliding colors shift to the next free one.
- School pages (`#/{dpi_code}/school/{school_code}`): same topic sections
  with the school primary and the district as the one comparison line;
  reached from a "Drill into a school" nav on the district page (closed
  schools dimmed, kept for history). TopicSection is shared between the
  two pages; subgroup pills stay district-only.
- District page top (2026-11-29): on phones (<=640px) the comparison
  pills fold into one "Compare with other districts" disclosure, open
  when the link already carries peers (first chart 1,446px -> 1,138px
  down); desktop is unchanged. The meta line links to Referenda (which
  has no scorecard tile), and a "Copy link to this view" button sits
  beside the all-data CSV — inside the WordPress iframe the address bar
  never shows the view's own URL.
- School-to-school comparison (2026-11-29): a "Compare with" row on
  school pages offers the district's other open schools of the SAME
  type (an elementary beside a high school shares almost no measures),
  up to 4, kept in the hash as `?vs={school_code},{school_code}` so it
  is shareable. Sibling schools stay on raw-count charts; the district
  line is dropped there (`parent: true` peer). Each section header on a
  school page shows school, district and Wisconsin figures; an
  orientation line gives district, county and enrollment.
- Break annotations from `config/breaks.json` rendered on every applicable
  chart (vertical rule + short label; detail on hover/tap).
- Subgroup views (race/ethnicity, economic status, disability, EL) are
  built and the data ships, but the "Break out by" pills are switched OFF
  editorially (`DIMENSIONS = []` in `frontend/src/lib/meta.js`; restore
  entries there to re-enable). Before re-enabling, note finance and
  open_enrollment have no subgroup data — gate the pills per topic.
- Loading behavior: charts mount as they near the viewport and the rest
  trickle in a few seconds after load (`LazyMount` in TopicSection), so
  the page stays responsive and printing still gets every chart. Lazy
  page fallbacks are tall (`.loading-page`) to keep the footer from
  shifting. Lighthouse (mobile, 2026-11-29): 94-99 performance, 100
  accessibility / best practices / SEO on all four page types.
- Methodology footer: source, suppression and the break rule stay
  visible; the break list, definitions, U.S.-line, open enrollment and
  finance notes sit in `<details>` (1,625px -> 563px tall). They are
  opened on `beforeprint` so the printed report still carries them all.
- Loading states (`components/Loading.jsx`): one indicator that names
  what is loading ("Loading Edgar…") and admits a slow wait after 6s.
  `index.html` ships a static spinner + `<noscript>` message inside
  `#root`; the masthead renders while index/state load. Peer pills
  follow the URL's requested peers (`requestedPeers`), not just loaded
  ones — pressed and pulsing (`.pending`, `aria-busy`) until the line
  draws, so quick successive clicks can't drop a selection. Unmounted
  chart slots read "Chart loading…" (CSS `:empty`, hidden in print).
- Data tables ("View the numbers" under each chart): newest year first;
  rows come from `tableYears` (`lib/chartData.js`), which also fills an
  in-span marker year with no data (Forward's 2019-20) so the table
  never skips a year silently. A hard break rules the table off AND says
  "not comparable with the years below" in a row of its own. Column
  heads carry the line's color; the page's own column is bold; the year
  column is sticky; the scroll box is keyboard-focusable; a key explains
  "—" and "Suppressed" when either appears. Referenda table: long ballot
  questions expand on tap/click/Enter (was hover-only), and a CSV button
  exports every question with yes/no vote counts (`referendaCSV`).
- Landing order (2026-11-29): lede, then "Pick a district" (county
  select + search) and the county's district cards, THEN the four
  regional KPI cards under "The region at a glance" — on a phone the KPI
  cards used to push the picker a full screen down (832px -> 388px).
  Search shows "Showing 8 of N" when capped and says Enter opens the top
  hit; the card footnote gives Wisconsin's ACT and graduation rate;
  county/district counts in copy are derived from the roster.
- District cards: the enrollment sparkline is indexed to each district's
  own first year and drawn on ONE vertical scale shared by the whole
  roster (`lib/spark.js` `indexedTrends`), so slopes compare across
  cards; scaled to its own range every line looked equally steep. Lines
  break at a missing year and keep each year's x position. A stat older
  than the footnote's year is tagged with its year. Hover lift only on
  real-hover devices.
- Trend charts (`components/TrendChart.jsx`): y-axes use round ticks —
  `percentAxis` (clamped 0-100) for percents, `lib/axis.js` `niceAxis`
  (1/2/2.5/5 steps, whole steps for counts) for everything else; the
  library's default split printed 18.2 / 18.9 / 19.6. A suppressed year
  on the page's own line is marked with a hollow ⊖ on the baseline, so
  the gap reads as withheld rather than missing. The chart's aria-label
  carries a one-sentence summary per line (`trendSummary`: first,
  latest, high, low, suppressed count).
- Chart legend (`components/ChartLegend.jsx`): each entry states its
  line's newest figure ("D.C. Everest Area 20.16"), with the year when
  it differs from the page's own line ("United States 87% (2021-22)");
  a suppressed newest year reads "suppressed", never an older number
  (`legendValue`). Click/tap/Enter pins a line; the pin is owned by
  TopicSection so the chart's legend and its expanded dialog agree, and
  the highlight is dropped when its line disappears (removing a pinned
  peer used to leave every line dimmed).
- Chart tooltip (`ChartTooltip` in TrendChart.jsx): heads with
  "{year} school year"; under the page's own value it states the change
  from the prior year (`cellChange` in `lib/snapshot.js` — the same
  rules as the scorecard: silent across a gap, a redaction or a hard
  break); dashed lines get dashed swatches; narrower on phones. On
  phones the legend sits on its own row above the chart buttons.
- Break annotations can be scoped to measures: an entry in
  `config/breaks.json` may list `metrics` (metric ids), and
  `breaksFor(topicId, metric)` then keeps it off that topic's other
  charts, tables, CSV rows, tooltips and year-change figures. Scoped
  2026-11-29: `compcost-recalc-2023-24` -> cost_per_member only (it was
  also marking the revenue-limit chart); `oe-redaction-2019-20` -> the
  three pupil-count measures (aid dollars are never redacted). Under
  each chart, a hard comparability break prints in full; context
  annotations show their headline with the paragraph behind a
  disclosure (opened for print); a marker on a year DPI hasn't published
  yet says "{year} results are not yet published."
- Chart modal ("Expand", and landing KPI cards): a native modal
  `<dialog>` (`components/ChartModal.jsx`) — focus trapped, page behind
  inert, Esc/backdrop/✕ close, focus returns to the opener. Inside the
  auto-sized WordPress iframe a centered dialog would open thousands of
  pixels from the reader, so there it opens over the clicked button
  (`lib/modal.js` `modalTop`); large charts size to the screen, not the
  iframe (`viewHeight`). The dialog carries the break notes, suppression
  / empty-line note and "Data as of" with the source.
- CSV exports (`lib/csv.js`): per-chart (`chartCSV`), referenda
  (`referendaCSV`) and a whole-page tidy file (`allDataCSV` — the
  "All {name} data (CSV)" button on district and school pages: one row
  per topic x metric x year, reported metrics only, with the Wisconsin
  or district figure alongside). Every file carries `data_as_of` (the
  refresh date) and `source`; suppressed is the word "suppressed",
  missing is blank; marker years with no data keep their row and note;
  text that a spreadsheet would run as a formula is defused with a
  leading apostrophe.
- Empty states: `seriesStatus` (`lib/chartData.js`) classes a series as
  drawable, all-suppressed or no-data — never conflating a redaction
  with missing data. When the page's own line has nothing to draw
  (Edgar AP is the reference case: every year suppressed) the chart
  carries a note saying why; if no other line draws either, a
  `.chart-empty` box replaces the chart (district, school and embed).
  Legend entries without a line read "(suppressed)" / "(no data)".
  School pages list topics DPI doesn't report for the school and point
  to the district for finance, open enrollment and referenda; a district
  with no referenda on record says so. (All 47 districts currently carry
  all ten topics and at least one referendum.)
- Error states (`components/ErrorPanel.jsx`, `lib/errors.js`): three
  failure tiers — index/state missing is fatal (masthead still renders);
  a district file failing breaks that page only and clears on
  navigation; a comparison district or the referenda file failing shows
  an inline note with "Try again". Links to a district, school, page,
  embed topic or embed metric that doesn't exist get a "not found" panel
  — never a silent fall-through to the landing page or to a different
  chart. An `ErrorBoundary` (keyed by route) catches render crashes and
  lazy-chunk failures; a chunk that vanished in a redeploy is reported
  as "needs a reload".
- Print (2026-11-29 pass): charts scale to the page width (recharts 3
  parks its fixed-px wrapper in a zero-width div — both get
  `width: 100%` in print; heights are left alone so a re-measure during
  printing can't blank a chart); legend swatches and break badges use
  `print-color-adjust: exact` (backgrounds are otherwise dropped — a
  hard break's number printed white on white); referendum questions
  print in full; the footer adds a "Printed from {url}" line. Verified
  only by simulation (print rules forced on screen), not a real PDF.
- Print stylesheet produces a report: scorecard + first chart on page
  one, a "Showing: <metric>" line per chart, controls hidden.

## Environment

Windows, PowerShell 5.1. Use `python -m pip`, chain commands with semicolons.
Repo lives at `C:\Users\rpfly\Projects\wpr-education`.

## Embedding in WordPress

Live URL: https://rowanflynnpilot.github.io/wpr-education/

The app posts its content height to the parent page
(`{type: "wpr-education:height", height}`), so the recommended embed
auto-sizes — no double scrollbar:

```html
<iframe id="wpr-education-embed"
  src="https://rowanflynnpilot.github.io/wpr-education/"
  title="Central Wisconsin School Data — Wausau Pilot & Review"
  style="width:100%; height:1400px; border:0;"
  loading="lazy"></iframe>
<script>
  window.addEventListener('message', function (e) {
    if (e.origin !== 'https://rowanflynnpilot.github.io') return;
    if (e.data && e.data.type === 'wpr-education:height') {
      document.getElementById('wpr-education-embed').style.height =
        e.data.height + 'px';
    }
  });
</script>
```

If the script can't be used (some WordPress configs strip it), the static
fallback heights are 1400px for the landing page and 2400px for district
pages. Deep-link a district with `#/{dpi_code}` (codes in
`data/index.json`); preselect comparison districts with
`#/{dpi_code}?peers={code},{code}` — e.g. `#/6223?peers=4970` embeds
Wausau vs. D.C. Everest. The landing page shows one county at a time
(dropdown; Marathon default) — deep-link a county with
`#/?county={County}`, or `#/?county=all` for the full 47-district
roster.

**Story mode** — a single chart with minimal chrome, for dropping one
chart into an article next to the paragraph it illustrates:

```
#/embed/{dpi_code}/{topic}?metric={metric}&peers={codes}
```

e.g. `#/embed/6223/act` (Wausau ACT composite),
`#/embed/6223/enrollment?metric=enrollment_change&peers=4970` (Wausau vs
DCE enrollment change). Topic ids: act, forward, preact, ap, graduation,
dropouts, absenteeism, enrollment, open_enrollment, finance; metric ids
are in `frontend/src/lib/meta.js` (omit `metric` for the topic's
default). Add `?school={school_code}` for one school's chart
(`#/embed/6223/act?school=0360` — East High, with the district as the
comparison line except on raw counts; `peers` is ignored there). Every
chart on district and school pages has an "</> Embed" button that copies
the iframe snippet for the metric and peers on screen
(`frontend/src/lib/embed.js`), so nobody has to hand-build these URLs.
The source line carries "Data as of {refresh date}". Story embeds auto-size via the
same height postMessage; static fallback ~750px. They render the chart
with full year labels and per-point values, plus break notes and a
source line linking back to the full tool.

Story embeds fit a fixed frame (2026-11-29): the chart gives up height
(down to 240px) so the whole embed fits the iframe's starting height —
the copied snippet is a bare 750px iframe with no resize script, and
three break notes or a phone-width legend used to produce an inner
scrollbar. Only the STARTING height counts (`INITIAL_FRAME_HEIGHT` in
App.jsx): fitting to later heights would chase an auto-sizing parent
down to the minimum. Peer line colors come from `lib/colors.js`
(`assignPeerColors`): distinct from each other and from the district
accent the primary line wears in an embed.

The height the app posts to the parent is the BODY's height, not the
document's — inside an iframe the document is never shorter than the
frame, so the old measure could grow the frame but never shrink it
(district page -> landing left thousands of px of blank frame).

A share-card image for social previews lives at `/og-image.png`
(1200x630, generated with PIL — regenerate via the script in the Phase 9
commit message if the branding changes).

## Current status & next tasks

**v1 SHIPPED (2026-07-25).** Pipeline pulls all 88 statewide files (5 topics,
2005-06 → 2025-26 where offered), 507 district files + state.json validate
clean, and the frontend is live on GitHub Pages (deploy workflow green on
push to main). Wausau + D.C. Everest spot-checked against the WISEdash portal
UI for every topic, most recent year — all values match at portal precision
(see the Phase 3 commit message for the full table).

**REGIONAL EXPANSION SHIPPED (2026-07-26).** Coverage grew from 8 Marathon
County districts to 47 districts across 9 counties (approved by Rowan;
roster drafted from the enrollment file's COUNTY column, then adopted as
the editorial list). Branding is now "Central Wisconsin School Data";
landing page focuses one county at a time via a dropdown (Marathon
default; selection lives in the hash as `?county=`, so it survives
back-navigation and deep-links; `all` shows every county) and renders
from index.json summaries alone; peer picker shows same-county districts inline
with the rest of the region behind a disclosure. Logos/accents exist for
46 of 47 districts (collected 2026-07-26 from official district sites;
Elcho and Nekoosa from their official athletics sites because the district
sites only offer white-knockout marks). The one exception is White Lake
(6440): Google Sites, no downloadable logo asset — it degrades gracefully
(no logo chip, teal accent). Adding a logo is file-only: drop
`{dpi_code}.png/.svg/.jpg` into `frontend/src/assets/logos/` (LOGOS is
glob-derived) and add an ACCENTS entry in `frontend/src/lib/logos.js`.

**DATA EXPANSION SHIPPED (2026-08-22).** Forward Exam (grades 3-8,
2015-16+ minus the 2019-20 COVID gap, hard cut-score break at 2023-24),
school-level pages beneath every config district (47 school files,
closed schools kept as dimmed history), open enrollment (2016-17+, the
first non-WISEdash xlsx source — `sources.XLSX_FILES`), district
finance (cost per member 2008-09+, revenue limits 1993-94+), and
referenda tables (1990+, incl. upcoming votes). The refresh pipeline
now loads frames lazily per topic and prunes the forward files at read
time (`normalize.LOAD_PRUNES`) because the full corpus no longer fits
in memory at once.

Known state of the data:

- Marathon City (3304) 2017-18 enrollment is 324 in DPI's certified
  file (districtwide row; Marathon High and Venture Academy listed at 0)
  between 717 and 731 — a source anomaly, ingested faithfully, found
  2026-11-29. Not annotated yet: an entry in `config/breaks.json` is an
  editorial call. It also sets the low end of the cards' shared
  sparkline scale.
- Small new districts (White Lake, Tigerton, Bowler, Gresham…) carry real
  all-students suppression in some years — the UI's suppression handling
  now shows up outside subgroup views too. Subgroup views ("Break out by"
  pills) carry heavy suppression everywhere small; Athens' ACT race view
  is the reference case.
- School-level views suppress heavily below district level; open
  enrollment counts under 20 suppress from 2019-20 on (aid dollars never
  do).
- 2025-26 ACT lands ~fall 2026: add it to `sources.py`, run the refresh, and
  the two 2025-26 breaks already in `config/breaks.json` will annotate it.
  2025-26 Forward lands ~fall 2026 the same way.

**REFRESH 2026-11-29.** Full re-pull: no previously published value
changed in any district or state file, and no WISEdash topic had a new
year (2025-26 ACT/Forward/PreACT/AP, graduation, attendance: all still
404). New: open enrollment 2025-26 (added to `sources.XLSX_FILES`) and
the Nov. 3, 2026 referendum results.

Next tasks, in order:

1. Newsroom review of the expanded roster with Shereen (any districts to
   drop or relabel — the config is the editorial surface; also whether
   "Central Wisconsin School Data" is the right name).
2. Fall 2026 refresh (assessments): 2025-26 act_statewide + forward
   files, plus check DPI errata for the spring-2026 ACT scoring-error
   revisions. Finance/referenda refresh alongside (the WiSFPR endpoint
   and media-ID URLs are re-pulled every run like everything else).
