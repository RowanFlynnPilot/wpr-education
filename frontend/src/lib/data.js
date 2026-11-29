// Runtime loading of the pipeline's committed output. The validator in
// pipeline/validate.py guarantees the shape of everything fetched here, so
// there are no defensive fallbacks: a missing or malformed file throws.

const BASE = import.meta.env.BASE_URL

async function loadJSON(path) {
  const res = await fetch(`${BASE}${path}`)
  if (!res.ok) {
    throw new Error(`Failed to load ${path}: HTTP ${res.status}`)
  }
  return res.json()
}

// index.json (included districts + generated stamp) and state.json — always
// needed, fetched once.
export async function loadCore() {
  const [index, state] = await Promise.all([
    loadJSON('index.json'),
    loadJSON('state.json'),
  ])
  return { index, state }
}

// One cached loader per file family, keyed by district code. The cache
// holds promises so concurrent requests share one fetch (and StrictMode's
// double effects don't double-fetch); a failed fetch is evicted so a
// transient network error isn't remembered for the rest of the session.
function cachedLoader(dir) {
  const cache = new Map()
  return (code) => {
    if (!cache.has(code)) {
      const p = loadJSON(`${dir}/${code}.json`)
      p.catch(() => cache.delete(code))
      cache.set(code, p)
    }
    return cache.get(code)
  }
}

// District docs load per route, so a story embed pulls only the districts
// it draws. Subgroup, school and referenda docs exist only for config
// districts and load lazily when a view needs them.
const loadDistrict = cachedLoader('districts')
export const loadSubgroups = cachedLoader('subgroups')
export const loadSchools = cachedLoader('schools')
export const loadReferenda = cachedLoader('referenda')

export async function loadDocs(codes) {
  const unique = [...new Set(codes)]
  const loaded = await Promise.all(unique.map(loadDistrict))
  return Object.fromEntries(unique.map((code, i) => [code, loaded[i]]))
}
