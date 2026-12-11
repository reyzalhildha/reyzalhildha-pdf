import { canvasToBytes, loadImage } from './util'

/** Rasterise text to a transparent canvas (any script / font the browser supports). */
export function makeTextStamp({ text, color = '#000000', fontFamily = 'Helvetica, Arial, sans-serif', bold = false, italic = false, size = 160 }) {
  const lines = String(text || ' ').split('\n')
  const font = `${italic ? 'italic ' : ''}${bold ? '700 ' : '400 '}${size}px ${fontFamily}`
  const probe = document.createElement('canvas').getContext('2d')
  probe.font = font
  const lineH = size * 1.2
  const w = Math.max(...lines.map((l) => probe.measureText(l).width)) + size * 0.2
  const h = lineH * lines.length + size * 0.1
  const c = document.createElement('canvas')
  c.width = Math.ceil(w)
  c.height = Math.ceil(h)
  const ctx = c.getContext('2d')
  ctx.font = font
  ctx.fillStyle = color
  ctx.textBaseline = 'alphabetic'
  ctx.textAlign = 'center'
  lines.forEach((l, i) => ctx.fillText(l, c.width / 2, size * 0.98 + i * lineH))
  return c
}

export async function imageFileToCanvas(file) {
  const url = URL.createObjectURL(file)
  try {
    const img = await loadImage(url)
    const c = document.createElement('canvas')
    c.width = img.naturalWidth
    c.height = img.naturalHeight
    c.getContext('2d').drawImage(img, 0, 0)
    return c
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
}

export const stampToPng = (canvas) => canvasToBytes(canvas, 'image/png')

export const POSITIONS = [
  ['top-left', 'top-center', 'top-right'],
  ['middle-left', 'center', 'middle-right'],
  ['bottom-left', 'bottom-center', 'bottom-right'],
]

/**
 * Centres (view space, origin top-left) where the stamp should be drawn.
 * `rect` stamps size is `sw` x `sh` (before rotation).
 */
export function placements(pageW, pageH, sw, sh, { position = 'center', margin = 24, tile = false, gap = 1.6, angle = 0 }) {
  if (tile) {
    const rad = (angle * Math.PI) / 180
    const bw = Math.abs(sw * Math.cos(rad)) + Math.abs(sh * Math.sin(rad))
    const bh = Math.abs(sw * Math.sin(rad)) + Math.abs(sh * Math.cos(rad))
    const stepX = Math.max(20, bw * gap)
    const stepY = Math.max(20, bh * gap)
    const out = []
    let row = 0
    for (let y = stepY / 2; y < pageH + stepY / 2; y += stepY, row++) {
      const off = row % 2 ? stepX / 2 : 0
      for (let x = stepX / 2 - off; x < pageW + stepX / 2; x += stepX) out.push({ cx: x, cy: y })
    }
    return out
  }
  const [v, h] = position === 'center' ? ['middle', 'center'] : position.split('-')
  const cx = h === 'left' ? margin + sw / 2 : h === 'right' ? pageW - margin - sw / 2 : pageW / 2
  const cy = v === 'top' ? margin + sh / 2 : v === 'bottom' ? pageH - margin - sh / 2 : pageH / 2
  return [{ cx, cy }]
}
