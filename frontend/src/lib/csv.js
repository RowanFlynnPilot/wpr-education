// Per-chart CSV export: exactly the series the reader is looking at.
// Suppressed cells export as the word "suppressed" — never blank, never 0 —
// so downstream spreadsheets can't mistake redaction for data.

function esc(field) {
  const s = String(field)
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

// breaks (optional): the topic's methodology entries. When given, a
// trailing methodology_note column carries each year's note, and a hard
// comparability break says so in words — a spreadsheet has no dashed line
// to stop someone subtracting across it.
export function chartCSV(seriesList, breaks = []) {
  const years = [...new Set(seriesList.flatMap((s) => Object.keys(s.cells)))].sort()
  const header = ['school_year', ...seriesList.map((s) => s.label)]
  if (breaks.length) header.push('methodology_note')
  const rows = years.map((year) => {
    const row = [
      year,
      ...seriesList.map((s) => {
        const cell = s.cells[year]
        if (!cell) return ''
        return cell.suppressed ? 'suppressed' : cell.value
      }),
    ]
    if (breaks.length) {
      row.push(breaks.filter((b) => b.school_year === year).map((b) =>
        b.type === 'comparability_break'
          ? `${b.label} - NOT COMPARABLE with earlier years`
          : b.label).join('; '))
    }
    return row
  })
  return [header, ...rows].map((r) => r.map(esc).join(',')).join('\n') + '\n'
}

export function downloadCSV(filename, text) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}
