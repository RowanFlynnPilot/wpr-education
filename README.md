# wpr-education

**Live: https://rowanflynnpilot.github.io/wpr-education/**

![Central Wisconsin School Data — Wausau Pilot & Review](frontend/src/assets/og-image.png)

**Central Wisconsin School Data**, a public tracker from
[Wausau Pilot & Review](https://wausaupilotandreview.com): test scores from
third grade through the ACT, graduation, dropouts, attendance, enrollment,
open enrollment, spending and referendum history for 47 school districts —
and each of their schools — across Marathon County and its eight neighbors,
set against Wisconsin and (where honestly comparable) the U.S.

## What a reader gets

- **Landing page** — regional headline numbers, a county picker and a
  district search.
- **District pages** — an at-a-glance scorecard, a trend chart per topic
  with Wisconsin and selectable peer districts, a referenda table, CSV
  export and a printable report.
- **School pages** — the same charts for one school against its district.
- **Story embeds** — a single chart with minimal chrome for dropping into
  an article.

## How it works

```
Wisconsin DPI public files
  WISEdash certified downloads (119 ZIPs, 2005-06 → 2025-26)
  + open enrollment xlsx, school finance workbooks, referenda database
  -> pipeline/  (Python: download -> validate -> normalize)
  -> data/      (static JSON, committed — the diff is the editorial review)
  -> frontend/  (React + Vite, charts with recharts)
  -> GitHub Pages, embedded on wausaupilotandreview.com via iframe
```

The pipeline ingests **every** Wisconsin district; `config/districts.json`
(hand-maintained, an editorial decision) decides which districts get a page.
Statewide averages and peer comparison come free as a result.

## What makes it trustworthy

- **Suppressed values stay suppressed.** DPI redacts small student groups
  for privacy (`*` in the files). Those cells become
  `{"value": null, "suppressed": true}` — rendered as "suppressed for
  student privacy," never as a zero or a gap-filled line, and never
  recomputed from visible neighbors. The validator rejects any cell it
  can't classify.
- **Methodology breaks are first-class.** `config/breaks.json` records every
  moment DPI changed a definition, cut score, or vendor. Comparability
  breaks draw a hard visual discontinuity on every affected chart — no
  trend line is ever drawn across one.
- **Full re-pull, twice a year.** DPI publishes errata after initial
  publication, so every refresh re-downloads all years of all topics. An
  unexpected diff in a prior year is a correction worth knowing about.
- **Fail fast.** An unknown column, a reshaped file or an unparseable cell
  stops the refresh with a specific message; nothing ships partially.

## Refresh

```powershell
python -m pip install -r pipeline/requirements.txt
python pipeline/refresh.py
```

Fall: assessments (ACT, Forward, PreACT, AP). Spring: enrollment,
attendance, graduation, dropouts. Check DPI's errata and "About the Data"
pages first; record new breaks in `config/breaks.json`. Commit the `data/`
diff. Pushing to `main` rebuilds and redeploys the site automatically.

## Development

```powershell
python -m pytest pipeline/tests     # pipeline rules, on synthetic inputs
cd frontend
npm install
npm run dev                         # local dev server
npm test                            # chart, formatting and series rules
```

Both test suites gate the deploy. See `CLAUDE.md` for the full
architecture, invariants, data model, and embed instructions.

Wausau Pilot & Review · 715-301-5539. Not affiliated with or endorsed by the
Wisconsin Department of Public Instruction or any school district shown.
