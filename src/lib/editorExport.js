import { BlendMode, LineCapStyle, PDFDocument, StandardFonts, degrees, rgb } from 'pdf-lib'
import { drawImageCentered, pageBox, viewToPdf } from './pdfgeom'
import { makeTextStamp, stampToPng } from './stamp'
import { hexToRgb01 } from './util'

export const FONT_FAMILIES = {
  helvetica: { label: 'Sans-serif (Helvetica)', css: 'Helvetica, Arial, sans-serif', std: ['Helvetica', 'HelveticaBold', 'HelveticaOblique', 'HelveticaBoldOblique'], baseline: 0.947 },
  times: { label: 'Serif (Times)', css: '"Times New Roman", Times, serif', std: ['TimesRoman', 'TimesRomanBold', 'TimesRomanItalic', 'TimesRomanBoldItalic'], baseline: 0.938 },
  courier: { label: 'Monospace (Courier)', css: '"Courier New", Courier, monospace', std: ['Courier', 'CourierBold', 'CourierOblique', 'CourierBoldOblique'], baseline: 0.866 },
}
export const LINE_HEIGHT = 1.2

const col = (hex) => {
  const c = hexToRgb01(hex || '#000000')
  return rgb(c.r, c.g, c.b)
}

function mapRect(box, x, y, w, h) {
  const a = viewToPdf(box, x, y)
  const b = viewToPdf(box, x + w, y + h)
  return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) }
}

function wrapLines(text, font, size, maxW) {
  const out = []
  for (const para of String(text).split('\n')) {
    if (!maxW) {
      out.push(para)
      continue
    }
    let line = ''
    for (const word of para.split(/(\s+)/)) {
      const test = line + word
      if (line && font.widthOfTextAtSize(test.trimEnd(), size) > maxW) {
        out.push(line.trimEnd())
        line = word.trimStart()
      } else line = test
    }
    out.push(line)
  }
  return out
}

async function dataUrlBytes(url) {
  return new Uint8Array(await (await fetch(url)).arrayBuffer())
}

export function objBBox(o) {
  if (o.type === 'line') {
    const x = Math.min(o.x1, o.x2)
    const y = Math.min(o.y1, o.y2)
    return { x, y, w: Math.abs(o.x2 - o.x1), h: Math.abs(o.y2 - o.y1) }
  }
  if (o.type === 'pen') {
    const xs = o.points.map((p) => p[0])
    const ys = o.points.map((p) => p[1])
    const x = Math.min(...xs)
    const y = Math.min(...ys)
    return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y }
  }
  return { x: o.x, y: o.y, w: o.w, h: o.h }
}

export async function applyEdits(bytes, objsByPage, onProgress) {
  const doc = await PDFDocument.load(bytes)
  const pages = doc.getPages()
  const fontCache = new Map()
  const imgCache = new Map()
  const getFont = async (family, bold, italic) => {
    const names = FONT_FAMILIES[family]?.std || FONT_FAMILIES.helvetica.std
    const name = names[(bold ? 1 : 0) + (italic ? 2 : 0)]
    if (!fontCache.has(name)) fontCache.set(name, await doc.embedFont(StandardFonts[name]))
    return fontCache.get(name)
  }
  const getImage = async (url) => {
    if (!imgCache.has(url)) {
      const b = await dataUrlBytes(url)
      imgCache.set(url, /^data:image\/jpe?g/i.test(url) ? await doc.embedJpg(b) : await doc.embedPng(b))
    }
    return imgCache.get(url)
  }

  const entries = Object.entries(objsByPage).filter(([, list]) => list?.length)
  let done = 0
  for (const [pageNo, list] of entries) {
    const page = pages[Number(pageNo) - 1]
    if (!page) continue
    const box = pageBox(page)
    for (const o of list) {
      const opacity = o.opacity ?? 1
      switch (o.type) {
        case 'whiteout':
        case 'highlight':
        case 'rect': {
          const r = mapRect(box, o.x, o.y, o.w, o.h)
          if (o.type === 'whiteout') page.drawRectangle({ x: r.x, y: r.y, width: r.w, height: r.h, color: rgb(1, 1, 1) })
          else if (o.type === 'highlight') page.drawRectangle({ x: r.x, y: r.y, width: r.w, height: r.h, color: col(o.color), opacity: o.opacity ?? 0.4, blendMode: BlendMode.Multiply })
          else
            page.drawRectangle({
              x: r.x,
              y: r.y,
              width: r.w,
              height: r.h,
              color: o.fill ? col(o.fill) : undefined,
              borderColor: o.stroke ? col(o.stroke) : undefined,
              borderWidth: o.stroke ? o.strokeWidth : 0,
              opacity: o.fill ? opacity : undefined,
              borderOpacity: opacity,
            })
          break
        }
        case 'ellipse': {
          const r = mapRect(box, o.x, o.y, o.w, o.h)
          page.drawEllipse({
            x: r.x + r.w / 2,
            y: r.y + r.h / 2,
            xScale: r.w / 2,
            yScale: r.h / 2,
            color: o.fill ? col(o.fill) : undefined,
            borderColor: o.stroke ? col(o.stroke) : undefined,
            borderWidth: o.stroke ? o.strokeWidth : 0,
            opacity: o.fill ? opacity : undefined,
            borderOpacity: opacity,
          })
          break
        }
        case 'line': {
          const seg = (ax, ay, bx, by) => {
            const s = viewToPdf(box, ax, ay)
            const e = viewToPdf(box, bx, by)
            page.drawLine({ start: s, end: e, thickness: o.strokeWidth, color: col(o.stroke), opacity, lineCap: LineCapStyle.Round })
          }
          seg(o.x1, o.y1, o.x2, o.y2)
          if (o.arrow) {
            const a = Math.atan2(o.y2 - o.y1, o.x2 - o.x1)
            const len = Math.max(9, o.strokeWidth * 4.5)
            for (const d of [-0.45, 0.45]) seg(o.x2, o.y2, o.x2 - len * Math.cos(a + d), o.y2 - len * Math.sin(a + d))
          }
          break
        }
        case 'pen': {
          for (let i = 1; i < o.points.length; i++) {
            const s = viewToPdf(box, o.points[i - 1][0], o.points[i - 1][1])
            const e = viewToPdf(box, o.points[i][0], o.points[i][1])
            page.drawLine({ start: s, end: e, thickness: o.strokeWidth, color: col(o.stroke), opacity, lineCap: LineCapStyle.Round })
          }
          if (o.points.length === 1) {
            const c = viewToPdf(box, o.points[0][0], o.points[0][1])
            page.drawCircle({ x: c.x, y: c.y, size: o.strokeWidth / 2, color: col(o.stroke), opacity })
          }
          break
        }
        case 'image': {
          const img = await getImage(o.dataUrl)
          drawImageCentered(page, img, { cx: o.x + o.w / 2, cy: o.y + o.h / 2, w: o.w, h: o.h, angle: 0, opacity })
          break
        }
        case 'text': {
          if (!o.text?.trim()) break
          const fam = FONT_FAMILIES[o.family] || FONT_FAMILIES.helvetica
          const font = await getFont(o.family, o.bold, o.italic)
          let ok = true
          try {
            font.encodeText(o.text.replace(/\n/g, ' '))
          } catch {
            ok = false
          }
          if (ok) {
            const lines = wrapLines(o.text, font, o.fontSize, o.w || 0)
            lines.forEach((line, i) => {
              if (!line) return
              const p = viewToPdf(box, o.x, o.y + o.fontSize * fam.baseline + i * o.fontSize * LINE_HEIGHT)
              page.drawText(line, { x: p.x, y: p.y, size: o.fontSize, font, color: col(o.color), rotate: degrees(box.R), opacity })
            })
          } else {
            // characters outside WinAnsi: draw the text as a crisp image instead
            const st = makeTextStamp({ text: o.text, color: o.color, fontFamily: fam.css, bold: o.bold, italic: o.italic, size: o.fontSize * 4 })
            const img = await doc.embedPng(await stampToPng(st))
            const w = st.width / 4
            const h = st.height / 4
            drawImageCentered(page, img, { cx: o.x + w / 2, cy: o.y + h / 2, w, h, angle: 0, opacity })
          }
          break
        }
        default:
      }
    }
    onProgress?.(++done / entries.length)
  }
  return doc.save()
}
