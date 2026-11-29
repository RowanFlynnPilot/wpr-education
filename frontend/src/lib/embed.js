// Build the paste-ready story-embed snippet for the chart on screen.
// Options: { metric, peers: [codes], school } — empty values are dropped.
export function embedUrl(base, districtCode, topicId, { metric, peers = [], school } = {}) {
  const params = new URLSearchParams()
  if (metric) params.set('metric', metric)
  if (peers.length) params.set('peers', peers.join(','))
  if (school) params.set('school', school)
  const qs = params.toString().replace(/%2C/g, ',')
  return `${base}#/embed/${districtCode}/${topicId}${qs ? `?${qs}` : ''}`
}

export function embedSnippet(url, title) {
  const safe = title.replace(/&/g, '&amp;').replace(/"/g, '&quot;')
  return `<iframe src="${url}" title="${safe}" style="width:100%; height:750px; border:0;" loading="lazy"></iframe>`
}
