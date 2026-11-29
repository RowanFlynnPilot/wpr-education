// Landing-page search over districts and their (currently open) schools.
//
// Matching is word-based and ignores case and punctuation, so "dc everest"
// finds "D.C. Everest Area" and "witt birn" finds "Wittenberg-Birnamwood":
// every word typed must begin some word of the name. County names match
// too ("lincoln" lists Lincoln County's districts).

const words = (text) => text.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter(Boolean)

// "D.C. Everest" -> also offer "dc" so initials match either way.
function nameWords(text) {
  const base = words(text)
  const squashed = words(text.replace(/\b([A-Za-z])\.\s*(?=[A-Za-z]\.)/g, '$1').replace(/\./g, ''))
  return [...new Set([...base, ...squashed])]
}

const matches = (queryWords, candidateWords) =>
  queryWords.every((q) => candidateWords.some((w) => w.startsWith(q)))

// Lower is better: exact first-word match, then name starts with the
// query, then any other match.
function rank(queryWords, name) {
  const w = words(name)
  if (w[0] === queryWords[0]) return 0
  if (w[0]?.startsWith(queryWords[0])) return 1
  return 2
}

export function searchIndex(districts, query, limit = 8) {
  const q = words(query)
  if (!q.length) return []
  const hits = []
  for (const d of districts) {
    if (matches(q, nameWords(d.label))) {
      hits.push({ kind: 'district', key: d.dpi_code, label: d.label, sub: `${d.county} County`,
        href: `#/${d.dpi_code}`, rank: rank(q, d.label) })
    } else if (matches(q, words(d.county))) {
      hits.push({ kind: 'district', key: d.dpi_code, label: d.label, sub: `${d.county} County`,
        href: `#/${d.dpi_code}`, rank: 3 })
    }
    for (const [scode, name] of d.schools ?? []) {
      if (matches(q, nameWords(name))) {
        hits.push({ kind: 'school', key: `${d.dpi_code}-${scode}`, label: name, sub: d.label,
          href: `#/${d.dpi_code}/school/${scode}`, rank: rank(q, name) + 0.5 })
      }
    }
  }
  // Stable sort keeps roster order within a rank; districts edge out
  // schools of the same rank via the +0.5.
  return hits.sort((a, b) => a.rank - b.rank).slice(0, limit)
}
