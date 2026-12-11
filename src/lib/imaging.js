import { PDFDocument } from 'pdf-lib'
import { canvasToBytes } from './util'

export const PAGE_SIZES = {
  a4: { label: 'A4', w: 595.28, h: 841.89 },
  letter: { label: 'US Letter', w: 612, h: 792 },
  legal: { label: 'US Legal', w: 612, h: 1008 },
  a3: { label: 'A3', w: 841.89, h: 1190.55 },
  a5: { label: 'A5', w: 419.53, h: 595.28 },
}

/**
 * Build a PDF from canvases.
 * opts: { pageSize: 'fit'|keyof PAGE_SIZES, orientation: 'auto'|'portrait'|'landscape', margin (pt), quality (0-1) }
 */
export async function canvasesToPdf(canvases, opts = {}, onProgress) {
  const { pageSize = 'fit', orientation = 'auto', margin = 0, quality = 0.9, format = 'jpeg' } = opts
  const doc = await PDFDocument.create()
  for (let i = 0; i < canvases.length; i++) {
    const c = canvases[i]
    const bytes = await canvasToBytes(c, format === 'png' ? 'image/png' : 'image/jpeg', quality)
    const img = format === 'png' ? await doc.embedPng(bytes) : await doc.embedJpg(bytes)
    let pw
    let ph
    if (pageSize === 'fit') {
      // 1 image pixel = 0.75pt (96 dpi), capped so huge photos don't create gigantic pages
      const k = Math.min(0.75, 1400 / Math.max(c.width, c.height))
      pw = c.width * k + margin * 2
      ph = c.height * k + margin * 2
    } else {
      const s = PAGE_SIZES[pageSize]
      pw = s.w
      ph = s.h
      const landscape = orientation === 'landscape' || (orientation === 'auto' && c.width > c.height)
      if (landscape) [pw, ph] = [Math.max(pw, ph), Math.min(pw, ph)]
      else [pw, ph] = [Math.min(pw, ph), Math.max(pw, ph)]
    }
    const page = doc.addPage([pw, ph])
    const aw = pw - margin * 2
    const ah = ph - margin * 2
    const k = Math.min(aw / c.width, ah / c.height)
    const w = c.width * k
    const h = c.height * k
    page.drawImage(img, { x: (pw - w) / 2, y: (ph - h) / 2, width: w, height: h })
    onProgress?.((i + 1) / canvases.length)
    await new Promise((r) => setTimeout(r)) // let the UI breathe
  }
  return doc.save()
}

/* ------------------------------------------------------------------ */
/* Scan filters                                                        */
/* ------------------------------------------------------------------ */

export function applyScanFilter(src, mode) {
  if (mode === 'original') return src
  const c = document.createElement('canvas')
  c.width = src.width
  c.height = src.height
  const ctx = c.getContext('2d', { willReadFrequently: true })
  ctx.drawImage(src, 0, 0)
  const img = ctx.getImageData(0, 0, c.width, c.height)
  const d = img.data
  const n = c.width * c.height
  const gray = new Uint8ClampedArray(n)
  for (let i = 0, p = 0; i < n; i++, p += 4) gray[i] = (d[p] * 0.299 + d[p + 1] * 0.587 + d[p + 2] * 0.114) | 0

  if (mode === 'gray') {
    for (let i = 0, p = 0; i < n; i++, p += 4) d[p] = d[p + 1] = d[p + 2] = gray[i]
  } else if (mode === 'enhance') {
    // colour-preserving contrast stretch + slight brightening of paper
    const hist = new Uint32Array(256)
    for (let i = 0; i < n; i++) hist[gray[i]]++
    let lo = 0
    let hi = 255
    let acc = 0
    while (lo < 255 && acc + hist[lo] < n * 0.01) acc += hist[lo++]
    acc = 0
    while (hi > 0 && acc + hist[hi] < n * 0.01) acc += hist[hi--]
    const range = Math.max(1, hi - lo)
    for (let p = 0; p < d.length; p += 4) {
      for (let k = 0; k < 3; k++) d[p + k] = Math.min(255, Math.max(0, ((d[p + k] - lo) * 255) / range))
    }
  } else if (mode === 'bw') {
    // adaptive threshold using an integral image (mean of local window)
    const w = c.width
    const h = c.height
    const integral = new Float64Array((w + 1) * (h + 1))
    for (let y = 0; y < h; y++) {
      let row = 0
      for (let x = 0; x < w; x++) {
        row += gray[y * w + x]
        integral[(y + 1) * (w + 1) + (x + 1)] = integral[y * (w + 1) + (x + 1)] + row
      }
    }
    const r = Math.max(8, Math.round(Math.min(w, h) / 24))
    for (let y = 0; y < h; y++) {
      const y0 = Math.max(0, y - r)
      const y1 = Math.min(h, y + r + 1)
      for (let x = 0; x < w; x++) {
        const x0 = Math.max(0, x - r)
        const x1 = Math.min(w, x + r + 1)
        const sum =
          integral[y1 * (w + 1) + x1] - integral[y0 * (w + 1) + x1] - integral[y1 * (w + 1) + x0] + integral[y0 * (w + 1) + x0]
        const mean = sum / ((x1 - x0) * (y1 - y0))
        const v = gray[y * w + x] < mean * 0.9 ? 0 : 255
        const p = (y * w + x) * 4
        d[p] = d[p + 1] = d[p + 2] = v
      }
    }
  }
  ctx.putImageData(img, 0, 0)
  return c
}
