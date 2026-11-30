import { useEffect, useLayoutEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { modalTop } from '../lib/modal'

// Expanded chart view, as a native modal <dialog>: the browser traps focus
// inside it, makes the page behind inert, and closes it on Esc. A click on
// the backdrop closes too; focus returns to the opener afterwards.
//
// Inside the auto-sized WordPress iframe the "viewport" is the whole
// iframe — often 8,000px tall — so a centered dialog would open far from
// where the reader is. There it opens over the button that was clicked
// (see lib/modal.js), which is the one spot known to be on screen.
const EMBEDDED = window.parent !== window

export default function ChartModal({ title, subtitle, onClose, children }) {
  const dialogRef = useRef(null)
  const openerRef = useRef(null)

  useLayoutEffect(() => {
    const dialog = dialogRef.current
    // Effects can run twice (StrictMode): keep the first opener, open once.
    if (dialog.open) return
    const opener = openerRef.current ?? document.activeElement
    openerRef.current = opener
    // Place before opening (focus lands in the dialog as it opens, and a
    // browser may scroll to it), then again with the real height.
    const place = (modalHeight) => {
      if (!EMBEDDED || !opener?.getBoundingClientRect) return
      const top = modalTop({
        anchorBottom: opener.getBoundingClientRect().bottom,
        modalHeight,
        frameHeight: document.documentElement.clientHeight,
      })
      dialog.style.margin = `${top}px auto auto`
    }
    place(640)
    dialog.showModal()
    place(dialog.offsetHeight || 640)
  }, [])

  useEffect(() => {
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = prevOverflow
      openerRef.current?.focus?.()
    }
  }, [])

  return createPortal(
    <dialog
      ref={dialogRef}
      className="chart-modal"
      aria-label={`${title} — expanded chart`}
      // Esc: let React own the open state rather than the dialog closing itself.
      onCancel={(e) => { e.preventDefault(); onClose() }}
      // The dialog element itself is only hit on the backdrop: its content
      // sits in the padded box below.
      onClick={(e) => { if (e.target === dialogRef.current) onClose() }}
    >
      <div className="chart-modal-box">
        <div className="chart-modal-head">
          <div>
            <h3>{title}</h3>
            {subtitle && <p className="chart-modal-sub">{subtitle}</p>}
          </div>
          <button className="chart-modal-close" onClick={onClose} aria-label="Close expanded chart">
            ✕
          </button>
        </div>
        {children}
      </div>
    </dialog>,
    document.body,
  )
}
