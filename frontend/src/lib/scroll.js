// Smooth-scroll an element into view, honoring reduced-motion.
export function scrollToEl(el, block = 'start') {
  el?.scrollIntoView({
    behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
    block,
  })
}
