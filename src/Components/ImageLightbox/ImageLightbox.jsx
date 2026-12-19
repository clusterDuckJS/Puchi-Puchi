import { useEffect, useRef } from 'react'
import { LuChevronLeft, LuChevronRight, LuX } from 'react-icons/lu'
import './image-lightbox.css'

const isPointOutsideDialog = (event, dialog) => {
  const rect = dialog.getBoundingClientRect()
  return (
    event.clientX < rect.left ||
    event.clientX > rect.right ||
    event.clientY < rect.top ||
    event.clientY > rect.bottom
  )
}

function ImageLightbox({
  images = [],
  activeIndex = null,
  onClose,
  onChangeIndex,
  title = 'Image preview',
}) {
  const dialogRef = useRef(null)
  const pressedOutsideRef = useRef(false)
  const isOpen = activeIndex !== null && images.length > 0
  const safeIndex = isOpen ? Math.max(0, Math.min(images.length - 1, activeIndex)) : 0
  const current = isOpen ? images[safeIndex] : null
  const hasMultiple = images.length > 1

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return

    if (isOpen && !dialog.open) {
      dialog.showModal()
    } else if (!isOpen && dialog.open) {
      dialog.close()
    }
  }, [isOpen])

  useEffect(() => {
    if (!isOpen || !hasMultiple) return undefined

    const handleKeyDown = (event) => {
      if (event.key === 'ArrowLeft') {
        event.preventDefault()
        onChangeIndex?.((safeIndex - 1 + images.length) % images.length)
      } else if (event.key === 'ArrowRight') {
        event.preventDefault()
        onChangeIndex?.((safeIndex + 1) % images.length)
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isOpen, hasMultiple, safeIndex, images.length, onChangeIndex])

  return (
    <dialog
      ref={dialogRef}
      className="image-lightbox-dialog"
      aria-label={title}
      closedby="any"
      onClose={() => {
        if (dialogRef.current) {
          dialogRef.current.returnValue = ''
        }
        onClose?.()
      }}
      onPointerDown={(event) => {
        const dialog = dialogRef.current
        if (!dialog || 'closedBy' in HTMLDialogElement.prototype) return
        pressedOutsideRef.current = isPointOutsideDialog(event, dialog)
      }}
      onPointerUp={(event) => {
        const dialog = dialogRef.current
        if (!dialog || 'closedBy' in HTMLDialogElement.prototype) return
        if (pressedOutsideRef.current && isPointOutsideDialog(event, dialog)) {
          dialog.close()
        }
        pressedOutsideRef.current = false
      }}
    >
      {current && (
        <div className="image-lightbox-inner">
          <button
            type="button"
            className="image-lightbox-close"
            aria-label="Close image viewer"
            autoFocus
            onClick={() => dialogRef.current?.close()}
          >
            <LuX aria-hidden="true" />
          </button>

          {hasMultiple && (
            <button
              type="button"
              className="image-lightbox-nav prev"
              aria-label="Previous image"
              onClick={() => onChangeIndex?.((safeIndex - 1 + images.length) % images.length)}
            >
              <LuChevronLeft aria-hidden="true" />
            </button>
          )}

          <img
            src={current.src}
            alt={current.alt || title}
            className="image-lightbox-img"
          />

          {hasMultiple && (
            <button
              type="button"
              className="image-lightbox-nav next"
              aria-label="Next image"
              onClick={() => onChangeIndex?.((safeIndex + 1) % images.length)}
            >
              <LuChevronRight aria-hidden="true" />
            </button>
          )}

          {hasMultiple && (
            <span className="image-lightbox-counter" aria-live="polite">
              {safeIndex + 1} / {images.length}
            </span>
          )}
        </div>
      )}
    </dialog>
  )
}

export default ImageLightbox
