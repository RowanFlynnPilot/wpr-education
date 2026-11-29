// Turn a thrown error into words a reader can act on. Three cases behave
// differently enough to be worth telling apart:
//   - "stale":   a lazy page chunk no longer exists because the site was
//                redeployed while this tab was open — only a reload fixes it,
//   - "offline": the request never completed (fetch rejects with TypeError),
//   - "missing": the server answered, but not with the file (HTTP status).
// Anything else is "unknown". The raw message rides along as `detail`.

const STALE = /dynamically imported module|module script failed|Unable to preload CSS/i

export function describeError(error, online = true) {
  const detail = error?.message ?? String(error)
  if (STALE.test(detail)) {
    return {
      kind: 'stale',
      text: 'This tool was updated while you had it open. Reload to get the current version.',
      action: 'Reload',
      detail,
    }
  }
  if (!online || error instanceof TypeError) {
    return {
      kind: 'offline',
      text: online
        ? 'The data didn’t arrive — the connection dropped partway. This is usually temporary.'
        : 'You appear to be offline. Reconnect, then try again.',
      action: 'Try again',
      detail,
    }
  }
  const status = /HTTP (\d{3})/.exec(detail)?.[1]
  if (status) {
    return {
      kind: 'missing',
      text: `The server didn’t return the data file (error ${status}). Trying again in a minute usually fixes it.`,
      action: 'Try again',
      detail,
    }
  }
  return {
    kind: 'unknown',
    text: 'Something went wrong while showing this page.',
    action: 'Reload',
    detail,
  }
}
