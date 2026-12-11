import html2canvas from 'html2canvas'
import { PDFDocument } from 'pdf-lib'
import { PAGE_SIZES } from './imaging'
import { canvasToBytes } from './util'

/**
 * Render a DOM element into paginated PDF pages (appended to `pdfDoc`).
 * Page breaks avoid cutting through lines of text / images when possible.
 *
 * opts: { pageSize, orientation, marginPt, fitWidth (shrink wide content), scale, background }
 * Returns the width in CSS px that content should be laid out at (see contentWidthPx()).
 */
export function pageGeometry({ pageSize = 'a4', orientation = 'portrait', marginPt = 36 } = {}) {
  const s = PAGE_SIZES[pageSize] || PAGE_SIZES.a4
  let [w, h] = [Math.min(s.w, s.h), Math.max(s.w, s.h)]
  if (orientation === 'landscape') [w, h] = [h, w]
  return { pageW: w, pageH: h, marginPt, contentW: w - marginPt * 2, contentH: h - marginPt * 2 }
}

/** CSS px width the source element should be laid out at (96dpi). */
export const contentWidthPx = (opts) => Math.round(pageGeometry(opts).contentW / 0.75)

function collectBoxes(root) {
  const doc = root.ownerDocument
  const rootTop = root.getBoundingClientRect().top
  const boxes = []
  const walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  const range = doc.createRange()
  let node
  while ((node = walker.nextNode())) {
    if (!node.nodeValue.trim()) continue
    range.selectNodeContents(node)
    for (const r of range.getClientRects()) {
      if (r.height > 0) boxes.push({ top: r.top - rootTop, bottom: r.bottom - rootTop })
    }
  }
  root.querySelectorAll('img,svg,canvas,hr,video').forEach((el) => {
    const r = el.getBoundingClientRect()
    if (r.height > 0) boxes.push({ top: r.top - rootTop, bottom: r.bottom - rootTop })
  })
  // table rows are unbreakable units too
  root.querySelectorAll('tr').forEach((el) => {
    const r = el.getBoundingClientRect()
    if (r.height > 0) boxes.push({ top: r.top - rootTop, bottom: r.bottom - rootTop })
  })
  boxes.sort((a, b) => a.top - b.top)
  return boxes
}

function planBreaks(root, totalH, pageHpx) {
  const boxes = collectBoxes(root)
  const breaks = [0]
  let start = 0
  while (start + pageHpx < totalH - 1) {
    let end = start + pageHpx
    // pull the break up above any box that straddles it (as long as that doesn't waste >40% of the page)
    let guard = 0
    let moved = true
    while (moved && guard++ < 20) {
      moved = false
      for (const b of boxes) {
        if (b.top >= end) break
        if (b.top < end - 0.5 && b.bottom > end + 0.5 && b.bottom - b.top < pageHpx * 0.6 && b.top > start + pageHpx * 0.6) {
          end = b.top
          moved = true
        }
      }
    }
    breaks.push(end)
    start = end
  }
  breaks.push(totalH)
  return breaks
}

export async function appendDomToPdf(pdfDoc, root, opts = {}, onProgress) {
  const { fitWidth = false, scale = 2, background = '#ffffff', jpegQuality = 0.92 } = opts
  const g = pageGeometry(opts)
  const targetW = contentWidthPx(opts)
  const natural = Math.ceil(Math.max(root.scrollWidth, root.getBoundingClientRect().width))
  const srcW = fitWidth ? Math.max(natural, targetW) : targetW
  const k = g.contentW / srcW // pt per css px
  const pageHpx = g.contentH / k
  const totalH = Math.ceil(root.scrollHeight)
  const breaks = planBreaks(root, totalH, pageHpx)
  const pages = breaks.length - 1
  // keep each canvas under browser limits
  const effScale = Math.min(scale, 16000 / pageHpx, 8000 / srcW)

  for (let i = 0; i < pages; i++) {
    const y = breaks[i]
    const h = Math.max(1, Math.ceil(breaks[i + 1] - y))
    const canvas = await html2canvas(root, {
      scale: effScale,
      backgroundColor: background,
      useCORS: true,
      logging: false,
      x: 0,
      y,
      width: srcW,
      height: h,
      windowWidth: srcW,
      windowHeight: Math.max(h, 800),
      scrollX: 0,
      scrollY: 0,
    })
    const bytes = await canvasToBytes(canvas, 'image/jpeg', jpegQuality)
    const img = await pdfDoc.embedJpg(bytes)
    const page = pdfDoc.addPage([g.pageW, g.pageH])
    const w = srcW * k
    const hh = h * k
    page.drawImage(img, { x: g.marginPt, y: g.pageH - g.marginPt - hh, width: w, height: hh })
    onProgress?.((i + 1) / pages)
  }
  return pages
}

export async function domToPdfBytes(root, opts, onProgress) {
  const doc = await PDFDocument.create()
  await appendDomToPdf(doc, root, opts, onProgress)
  return doc.save()
}

/**
 * Mount a detached HTML string / node in an off-screen (but laid-out and paintable) container.
 * Returns { el, destroy }.
 */
export function mountOffscreen(widthPx, { className = '', html = '', css = '' } = {}) {
  const host = document.createElement('div')
  host.setAttribute('aria-hidden', 'true')
  host.style.cssText = `position:absolute;left:0;top:0;width:${widthPx}px;z-index:-1000;pointer-events:none;`
  const style = document.createElement('style')
  style.textContent = css
  const el = document.createElement('div')
  el.className = className
  el.style.cssText = `width:${widthPx}px;background:#fff;color:#000;`
  el.innerHTML = html
  host.append(style, el)
  document.body.appendChild(host)
  return { el, destroy: () => host.remove() }
}

export async function waitForImages(root, timeout = 8000) {
  const imgs = [...root.querySelectorAll('img')]
  await Promise.race([
    Promise.all(
      imgs.map((im) => (im.complete ? null : new Promise((r) => { im.onload = im.onerror = r }))),
    ),
    new Promise((r) => setTimeout(r, timeout)),
  ])
  if (root.ownerDocument.fonts?.ready) await root.ownerDocument.fonts.ready
}
