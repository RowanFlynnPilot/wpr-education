# frontend

React + Vite app for Central Wisconsin School Data. It reads the pipeline's
committed JSON from `../data` (Vite `publicDir`) and deploys to GitHub Pages
under `/wpr-education/`.

```powershell
npm install
npm run dev     # local dev server
npm test        # unit tests
npm run build   # production build into dist/
```

Routes are hash-based (`#/{dpi_code}`, `#/{dpi_code}/school/{school_code}`,
`#/embed/{dpi_code}/{topic}`); see the repo-root `CLAUDE.md` for the data
model, design system and embed instructions.
