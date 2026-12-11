import { useEffect, useRef, useState } from 'react'
import { renderPage } from '../lib/pdfjs'
import { useInView } from '../lib/hooks'

/**
 * Lazily rendered page thumbnail. `rotation` (extra degrees) is shown with a CSS transform
 * so rotating is instant and doesn't re-render.
 */
export default function PdfThumb({ pdf, pageNumber, boxW = 150, boxH = 200, rotation = 0, className = '' }) {
  const boxRef = useRef(null)
  const canvasRef = useRef(null)
  const seen = useInView(boxRef)
  const [size, setSize] = useState(null)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    if (!pdf) return
    let cancelled = false
    pdf
      .getPage(pageNumber)
      .then((p) => {
        const v = p.getViewport({ scale: 1 })
        if (!cancelled) setSize({ w: v.width, h: v.height })
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [pdf, pageNumber])

  useEffect(() => {
    if (!seen || !size || !pdf) return
    let cancelled = false
    ;(async () => {
      try {
        const dpr = Math.min(2, window.devicePixelRatio || 1)
        const longest = Math.max(boxW, boxH) * dpr
        const scale = longest / Math.max(size.w, size.h)
        const c = await renderPage(pdf, pageNumber, { scale })
        if (cancelled || !canvasRef.current) return
        const t = canvasRef.current
        t.width = c.width
        t.height = c.height
        t.getContext('2d').drawImage(c, 0, 0)
        setReady(true)
      } catch {
        /* document destroyed or page failed */
      }
    })()
    return () => {
      cancelled = true
    }
  }, [seen, size, pdf, pageNumber, boxW, boxH])

  const turned = ((rotation % 360) + 360) % 360
  const swap = turned % 180 !== 0
  let css = { width: boxW * 0.8, height: boxH * 0.8 }
  if (size) {
    const ew = swap ? size.h : size.w
    const eh = swap ? size.w : size.h
    const s = Math.min(boxW / ew, boxH / eh)
    css = { width: size.w * s, height: size.h * s }
  }
  return (
    <div ref={boxRef} className={`pdf-thumb ${ready ? 'ready' : ''} ${className}`} style={{ width: boxW, height: boxH }}>
      <canvas
        ref={canvasRef}
        style={{ ...css, transform: `translate(-50%,-50%) rotate(${turned}deg)` }}
      />
    </div>
  )
}
