// Where to open the expanded chart inside a tall, non-scrolling iframe.
// The clicked button is the only thing known to be on the reader's screen,
// so the dialog is placed with the button about three-quarters of the way
// down it (the chart sits above its button), then kept inside the frame.
export function modalTop({ anchorBottom, modalHeight, frameHeight, gap = 12 }) {
  const wanted = anchorBottom - modalHeight * 0.75
  const max = Math.max(gap, frameHeight - modalHeight - gap)
  return Math.round(Math.min(Math.max(gap, wanted), max))
}

// The tallest a "large" chart should be. In the auto-sized iframe
// window.innerHeight is the whole page, so the device's screen is the
// only honest bound on what the reader can see at once.
export function viewHeight(win = window) {
  return win.parent !== win ? Math.min(win.innerHeight, win.screen.height) : win.innerHeight
}
