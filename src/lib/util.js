import JSZip from 'jszip'

let _id = 0
export const uid = () => `${Date.now().toString(36)}-${(_id++).toString(36)}-${Math.random().toString(36).slice(2, 6)}`

export function formatBytes(bytes) {
  if (bytes == null || isNaN(bytes)) return '—'
  if (bytes < 1024) return `${bytes} B`
  const units = ['KB', 'MB', 'GB']
  let v = bytes / 1024
  let i = 0
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024
    i++
  }
  return `${v.toFixed(v >= 100 ? 0 : v >= 10 ? 1 : 2)} ${units[i]}`
}

export const baseName = (name = 'document') => name.replace(/\.[^./\\]+$/, '')
export const extOf = (name = '') => (name.match(/\.([^./\\]+)$/)?.[1] || '').toLowerCase()

export const readBytes = async (file) => new Uint8Array(await file.arrayBuffer())
export const readText = (file) => file.text()

export function readDataUrl(blobOrFile) {
  return new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(r.result)
    r.onerror = reject
    r.readAsDataURL(blobOrFile)
  })
}

export function bytesToBlob(bytes, type = 'application/octet-stream') {
  return new Blob([bytes], { type })
}

export const MIME = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  jpg: 'image/jpeg',
  png: 'image/png',
  zip: 'application/zip',
}

export const pdfBlob = (bytes) => new Blob([bytes], { type: 'application/pdf' })

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

export async function zipBlobs(items, onProgress) {
  const zip = new JSZip()
  items.forEach((it) => zip.file(it.name, it.blob))
  return zip.generateAsync({ type: 'blob', compression: 'DEFLATE' }, (m) => onProgress?.(m.percent / 100))
}

export function canvasToBlob(canvas, type = 'image/jpeg', quality = 0.92) {
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Failed to encode image'))), type, quality),
  )
}

export async function canvasToBytes(canvas, type = 'image/jpeg', quality = 0.92) {
  return new Uint8Array(await (await canvasToBlob(canvas, type, quality)).arrayBuffer())
}

export function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('Could not load image'))
    img.src = src
  })
}

/** Decode an image File into a canvas, honouring EXIF orientation. */
export async function fileToCanvas(file, { maxSize = 4096, rotate = 0 } = {}) {
  let bitmap
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  } catch {
    const url = URL.createObjectURL(file)
    try {
      bitmap = await loadImage(url)
    } finally {
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    }
  }
  const w0 = bitmap.width
  const h0 = bitmap.height
  const k = Math.min(1, maxSize / Math.max(w0, h0))
  const w = Math.round(w0 * k)
  const h = Math.round(h0 * k)
  const turn = ((rotate % 360) + 360) % 360
  const canvas = document.createElement('canvas')
  canvas.width = turn % 180 ? h : w
  canvas.height = turn % 180 ? w : h
  const ctx = canvas.getContext('2d')
  ctx.translate(canvas.width / 2, canvas.height / 2)
  ctx.rotate((turn * Math.PI) / 180)
  ctx.drawImage(bitmap, -w / 2, -h / 2, w, h)
  bitmap.close?.()
  return canvas
}

export function rotateCanvas(src, degrees) {
  const turn = ((degrees % 360) + 360) % 360
  if (!turn) return src
  const c = document.createElement('canvas')
  c.width = turn % 180 ? src.height : src.width
  c.height = turn % 180 ? src.width : src.height
  const ctx = c.getContext('2d')
  ctx.translate(c.width / 2, c.height / 2)
  ctx.rotate((turn * Math.PI) / 180)
  ctx.drawImage(src, -src.width / 2, -src.height / 2)
  return c
}

/**
 * Parse "1-3, 5, 8-" style page lists.
 * Returns an array of groups; each group is an array of 1-based page numbers (in the order written).
 */
export function parsePageRanges(input, max) {
  const groups = []
  const parts = String(input || '')
    .split(/[,;\s]+/)
    .map((s) => s.trim())
    .filter(Boolean)
  if (!parts.length) throw new Error('Enter at least one page or range, e.g. 1-3, 5, 8-')
  for (const part of parts) {
    const m = part.match(/^(\d*)\s*-\s*(\d*)$/)
    let from
    let to
    if (m && (m[1] || m[2])) {
      from = m[1] ? parseInt(m[1], 10) : 1
      to = m[2] ? parseInt(m[2], 10) : max
    } else if (/^\d+$/.test(part)) {
      from = to = parseInt(part, 10)
    } else {
      throw new Error(`"${part}" is not a valid page or range`)
    }
    if (from < 1 || to < 1 || from > max || to > max)
      throw new Error(`Page "${part}" is outside the document (1–${max})`)
    const pages = []
    if (from <= to) for (let p = from; p <= to; p++) pages.push(p)
    else for (let p = from; p >= to; p--) pages.push(p)
    groups.push(pages)
  }
  return groups
}

export const flatPages = (groups) => groups.flat()

export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v))
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
export const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r()))

export function hexToRgb01(hex) {
  const h = hex.replace('#', '')
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16)
  return { r: ((n >> 16) & 255) / 255, g: ((n >> 8) & 255) / 255, b: (n & 255) / 255 }
}

export function friendlyError(e) {
  const msg = e?.message || String(e)
  if (e?.wrongPassword) return msg
  if (e?.name === 'PasswordException' || (/password/i.test(msg) && /pdf|encrypt|need/i.test(msg)))
    return 'This PDF is password protected. Remove the password first with the Unlock PDF tool.'
  if (/encrypted/i.test(msg)) return 'This PDF is encrypted. Remove the password first with the Unlock PDF tool.'
  if (/Invalid PDF|No PDF header|bad XRef|Failed to parse/i.test(msg))
    return 'This file does not look like a valid PDF, or it is damaged.'
  return msg
}

export function matchesAccept(file, accept) {
  if (!accept) return true
  const rules = accept.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean)
  const name = file.name.toLowerCase()
  const type = (file.type || '').toLowerCase()
  return rules.some((r) => {
    if (r.startsWith('.')) return name.endsWith(r)
    if (r.endsWith('/*')) return type.startsWith(r.slice(0, -1))
    return type === r
  })
}
