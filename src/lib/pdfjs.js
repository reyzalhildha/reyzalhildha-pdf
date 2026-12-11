import * as pdfjs from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl

const BASE = import.meta.env.BASE_URL || './'
const assetUrl = (p) => new URL(`${BASE}pdfjs/${p}`, document.baseURI).href

/** Open a PDF with pdf.js. `source` is a Uint8Array/ArrayBuffer (copied, so the caller keeps its bytes). */
export async function openPdf(source, password) {
  const data = source instanceof Uint8Array ? source.slice() : new Uint8Array(source).slice()
  const task = pdfjs.getDocument({
    data,
    password,
    cMapUrl: assetUrl('cmaps/'),
    cMapPacked: true,
    standardFontDataUrl: assetUrl('standard_fonts/'),
    wasmUrl: assetUrl('wasm/'),
    iccUrl: assetUrl('iccs/'),
    isEvalSupported: false,
  })
  return task.promise
}

/** PDFDocumentProxy has no destroy(); the loading task owns the worker resources. */
export const destroyPdf = (pdf) => {
  try {
    ;(pdf?.loadingTask ?? pdf)?.destroy?.()
  } catch {
    /* already destroyed */
  }
}

export const isPasswordError = (e) => e?.name === 'PasswordException'

/** Render a page to a new canvas. Give either `scale` or `width` (target pixel width). */
export async function renderPage(pdf, pageNumber, { scale, width, rotation = 0, background = '#ffffff' } = {}) {
  const page = await pdf.getPage(pageNumber)
  const rot = (((page.rotate + rotation) % 360) + 360) % 360
  const base = page.getViewport({ scale: 1, rotation: rot })
  const s = width ? width / base.width : scale || 1
  const viewport = page.getViewport({ scale: s, rotation: rot })
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(viewport.width))
  canvas.height = Math.max(1, Math.round(viewport.height))
  const ctx = canvas.getContext('2d', { alpha: false })
  ctx.fillStyle = background
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  await page.render({ canvasContext: ctx, viewport }).promise
  page.cleanup()
  return canvas
}

/** Page size in PDF points (as displayed, i.e. rotation applied). */
export async function getPageSize(pdf, pageNumber) {
  const page = await pdf.getPage(pageNumber)
  const v = page.getViewport({ scale: 1 })
  return { width: v.width, height: v.height, rotate: page.rotate }
}

export async function getAllPageSizes(pdf) {
  const out = []
  for (let i = 1; i <= pdf.numPages; i++) out.push(await getPageSize(pdf, i))
  return out
}

/**
 * Extract positioned text. Returns items in view space (points, origin top-left, y down):
 * { str, x, y (top), w, h, fontSize, bold, italic, family }
 */
export async function extractTextItems(pdf, pageNumber) {
  const page = await pdf.getPage(pageNumber)
  const viewport = page.getViewport({ scale: 1 })
  const content = await page.getTextContent()
  // Loading operators makes the fonts available in commonObjs so we can read bold/italic flags.
  try {
    await page.getOperatorList()
  } catch {
    /* ignore */
  }
  const fontInfo = {}
  const info = (name) => {
    if (fontInfo[name] !== undefined) return fontInfo[name]
    let f = null
    try {
      if (page.commonObjs.has(name)) f = page.commonObjs.get(name)
    } catch {
      /* not resolved */
    }
    const real = (f?.name || '').toLowerCase()
    fontInfo[name] = {
      bold: !!f?.bold || /bold|black|heavy|semibold/.test(real),
      italic: !!f?.italic || /italic|oblique/.test(real),
      mono: !!f?.isMonospace || /courier|mono|consolas/.test(real),
      serif: !!f?.isSerifFont || /times|serif|georgia|garamond|palatino|cambria/.test(real),
    }
    return fontInfo[name]
  }
  const items = []
  for (const it of content.items) {
    if (!it.str || !it.str.trim()) {
      if (it.str === ' ' || it.hasEOL) {
        // keep spaces so words stay separated when merging
      } else continue
    }
    const tx = pdfjs.Util.transform(viewport.transform, it.transform)
    const fontSize = Math.hypot(tx[2], tx[3]) || it.height || 10
    const x = tx[4]
    const yBaseline = tx[5]
    const fi = info(it.fontName)
    items.push({
      str: it.str,
      x,
      y: yBaseline - fontSize * 0.85,
      baseline: yBaseline,
      w: it.width,
      h: fontSize,
      fontSize,
      bold: fi.bold,
      italic: fi.italic,
      mono: fi.mono,
      serif: fi.serif,
    })
  }
  page.cleanup()
  return { items, width: viewport.width, height: viewport.height }
}

/** Group text items into lines, then merge fragments into words/segments. */
export function groupLines(items) {
  const sorted = items.filter((i) => i.str.length).slice().sort((a, b) => a.baseline - b.baseline || a.x - b.x)
  const lines = []
  for (const it of sorted) {
    const tol = Math.max(2, it.fontSize * 0.45)
    let line = lines.find((l) => Math.abs(l.baseline - it.baseline) <= tol)
    if (!line) {
      line = { baseline: it.baseline, items: [] }
      lines.push(line)
    }
    line.items.push(it)
  }
  lines.sort((a, b) => a.baseline - b.baseline)
  for (const l of lines) {
    l.items.sort((a, b) => a.x - b.x)
    l.fontSize = Math.max(...l.items.map((i) => i.fontSize))
    l.x = l.items[0].x
    l.top = Math.min(...l.items.map((i) => i.y))
    l.segments = mergeSegments(l.items)
  }
  return lines
}

/** Merge adjacent items on one line into text segments; a big gap starts a new segment (cell). */
export function mergeSegments(lineItems, gapFactor = 0.9) {
  const segs = []
  let cur = null
  for (const it of lineItems) {
    if (!cur) {
      cur = { text: it.str, x: it.x, end: it.x + it.w, fontSize: it.fontSize, bold: it.bold, italic: it.italic, mono: it.mono, serif: it.serif, items: [it] }
      continue
    }
    const gap = it.x - cur.end
    if (gap > it.fontSize * gapFactor) {
      segs.push(cur)
      cur = { text: it.str, x: it.x, end: it.x + it.w, fontSize: it.fontSize, bold: it.bold, italic: it.italic, mono: it.mono, serif: it.serif, items: [it] }
    } else {
      const needSpace = gap > it.fontSize * 0.12 && !cur.text.endsWith(' ') && !it.str.startsWith(' ')
      cur.text += (needSpace ? ' ' : '') + it.str
      cur.end = it.x + it.w
      cur.fontSize = Math.max(cur.fontSize, it.fontSize)
      cur.bold = cur.bold && it.bold
      cur.items.push(it)
    }
  }
  if (cur) segs.push(cur)
  segs.forEach((s) => (s.text = s.text.replace(/\s+/g, ' ').trim()))
  return segs.filter((s) => s.text)
}

export { pdfjs }
