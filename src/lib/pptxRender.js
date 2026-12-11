/**
 * A compact PPTX → canvas renderer (best effort).
 * Supports: slide size, backgrounds (solid / gradient / picture), shapes (rect, round-rect, ellipse, triangle,
 * diamond, lines), pictures with cropping, rich text (size/bold/italic/underline/colour/alignment/bullets),
 * tables, groups, rotation/flip and placeholder inheritance from layout + master.
 * Not supported: charts, SmartArt, WordArt effects, shadows, EMF/WMF images, animations.
 */
import JSZip from 'jszip'

const A = 'http://schemas.openxmlformats.org/drawingml/2006/main'
const kids = (el, name) => (el ? [...el.children].filter((c) => c.localName === name) : [])
const kid = (el, name) => (el ? [...el.children].find((c) => c.localName === name) : undefined)
const dig = (el, ...names) => names.reduce((e, n) => (e ? kid(e, n) : undefined), el)
const num = (v, d = 0) => (v == null || v === '' || isNaN(+v) ? d : +v)

const dirname = (p) => p.slice(0, p.lastIndexOf('/'))
const basename = (p) => p.slice(p.lastIndexOf('/') + 1)
function resolvePath(dir, target) {
  if (target.startsWith('/')) return target.slice(1)
  const out = dir ? dir.split('/') : []
  for (const seg of target.split('/')) {
    if (seg === '..') out.pop()
    else if (seg && seg !== '.') out.push(seg)
  }
  return out.join('/')
}

class Pkg {
  constructor(zip) {
    this.zip = zip
    this.xmlCache = new Map()
    this.relCache = new Map()
    this.imgCache = new Map()
  }
  async xml(path) {
    if (this.xmlCache.has(path)) return this.xmlCache.get(path)
    const f = this.zip.file(path)
    if (!f) return null
    const doc = new DOMParser().parseFromString(await f.async('string'), 'application/xml')
    this.xmlCache.set(path, doc)
    return doc
  }
  async rels(part) {
    if (this.relCache.has(part)) return this.relCache.get(part)
    const dir = dirname(part)
    const doc = await this.xml(`${dir}/_rels/${basename(part)}.rels`)
    const out = {}
    if (doc) {
      for (const r of doc.getElementsByTagName('Relationship')) {
        out[r.getAttribute('Id')] = { type: r.getAttribute('Type'), target: r.getAttribute('TargetMode') === 'External' ? null : resolvePath(dir, r.getAttribute('Target')) }
      }
    }
    this.relCache.set(part, out)
    return out
  }
  async image(path) {
    if (!path) return null
    if (this.imgCache.has(path)) return this.imgCache.get(path)
    let bmp = null
    try {
      const f = this.zip.file(path)
      if (f) {
        const ext = path.split('.').pop().toLowerCase()
        const type = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', svg: 'image/svg+xml', webp: 'image/webp', bmp: 'image/bmp' }[ext]
        if (type) bmp = await createImageBitmap(new Blob([await f.async('uint8array')], { type }))
      }
    } catch {
      bmp = null
    }
    this.imgCache.set(path, bmp)
    return bmp
  }
}

/* ----------------------------- colour ----------------------------- */
const PRESET = { black: '#000000', white: '#ffffff', red: '#ff0000', green: '#008000', blue: '#0000ff', yellow: '#ffff00', gray: '#808080', grey: '#808080', orange: '#ffa500', purple: '#800080' }

function rgbToHsl(r, g, b) {
  r /= 255
  g /= 255
  b /= 255
  const mx = Math.max(r, g, b)
  const mn = Math.min(r, g, b)
  let h = 0
  let s = 0
  const l = (mx + mn) / 2
  if (mx !== mn) {
    const d = mx - mn
    s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn)
    h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4
    h /= 6
  }
  return [h, s, l]
}
function hslToRgb(h, s, l) {
  if (s === 0) return [l * 255, l * 255, l * 255]
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s
  const p = 2 * l - q
  const f = (t) => {
    if (t < 0) t += 1
    if (t > 1) t -= 1
    return t < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p
  }
  return [f(h + 1 / 3) * 255, f(h) * 255, f(h - 1 / 3) * 255]
}

function colorOf(holder, env) {
  const c = holder && [...holder.children].find((k) => ['srgbClr', 'schemeClr', 'sysClr', 'prstClr', 'scrgbClr'].includes(k.localName))
  if (!c) return null
  let hex = '000000'
  const v = c.getAttribute('val')
  if (c.localName === 'srgbClr') hex = v
  else if (c.localName === 'sysClr') hex = c.getAttribute('lastClr') || (v === 'window' ? 'ffffff' : '000000')
  else if (c.localName === 'prstClr') hex = (PRESET[v] || '#000000').slice(1)
  else if (c.localName === 'schemeClr') {
    let name = v
    if (name === 'phClr') return env.phColor || '#000000'
    name = env.clrMap[name] || name
    hex = env.theme.colors[name] || '000000'
  }
  let [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) || 0)
  let alpha = 1
  for (const m of c.children) {
    const val = num(m.getAttribute('val')) / 100000
    if (m.localName === 'lumMod' || m.localName === 'lumOff' || m.localName === 'satMod') {
      let [h, s, l] = rgbToHsl(r, g, b)
      if (m.localName === 'lumMod') l *= val
      else if (m.localName === 'lumOff') l += val
      else s *= val
      ;[r, g, b] = hslToRgb(h, Math.min(1, s), Math.min(1, Math.max(0, l)))
    } else if (m.localName === 'tint') {
      ;[r, g, b] = [r, g, b].map((x) => x + (255 - x) * (1 - val))
    } else if (m.localName === 'shade') {
      ;[r, g, b] = [r, g, b].map((x) => x * val)
    } else if (m.localName === 'alpha') alpha = val
  }
  const q = (x) => Math.max(0, Math.min(255, Math.round(x)))
  return alpha < 1 ? `rgba(${q(r)},${q(g)},${q(b)},${alpha})` : `rgb(${q(r)},${q(g)},${q(b)})`
}

/* ----------------------------- fills ------------------------------ */
async function makeFill(ctx, fillEl, rect, env, part) {
  if (!fillEl) return null
  const n = fillEl.localName
  if (n === 'noFill') return null
  if (n === 'solidFill') return colorOf(fillEl, env)
  if (n === 'gradFill') {
    const stops = kids(dig(fillEl, 'gsLst') || fillEl, 'gs')
    if (!stops.length) return null
    const lin = kid(fillEl, 'lin')
    const ang = ((num(lin?.getAttribute('ang')) / 60000) * Math.PI) / 180
    const cx = rect.x + rect.w / 2
    const cy = rect.y + rect.h / 2
    const dx = (Math.cos(ang) * rect.w) / 2
    const dy = (Math.sin(ang) * rect.h) / 2
    const g = ctx.createLinearGradient(cx - dx, cy - dy, cx + dx, cy + dy)
    stops.forEach((s) => g.addColorStop(Math.min(1, Math.max(0, num(s.getAttribute('pos')) / 100000)), colorOf(s, env) || '#000'))
    return g
  }
  if (n === 'pattFill') return colorOf(kid(fillEl, 'fgClr'), env)
  if (n === 'blipFill') {
    const emb = dig(fillEl, 'blip')?.getAttribute('r:embed')
    const bmp = emb ? await env.pkg.image(part.rels[emb]?.target) : null
    return bmp ? { image: bmp } : null
  }
  return null
}

function fillOrImage(ctx, fill, rect) {
  if (!fill) return
  if (fill.image) {
    ctx.drawImage(fill.image, rect.x, rect.y, rect.w, rect.h)
  } else {
    ctx.fillStyle = fill
    ctx.fill()
  }
}

/* --------------------------- geometry ----------------------------- */
function shapePath(ctx, prst, r, spPr, flipH, flipV) {
  const { x, y, w, h } = r
  ctx.beginPath()
  switch (prst) {
    case 'ellipse':
      ctx.ellipse(x + w / 2, y + h / 2, Math.abs(w / 2), Math.abs(h / 2), 0, 0, Math.PI * 2)
      break
    case 'roundRect': {
      const gd = dig(spPr, 'prstGeom', 'avLst') && kids(dig(spPr, 'prstGeom', 'avLst'), 'gd')[0]
      const adj = gd ? num((gd.getAttribute('fmla') || '').replace('val ', ''), 16667) : 16667
      const rad = (Math.min(w, h) * adj) / 100000
      ctx.roundRect(x, y, w, h, rad)
      break
    }
    case 'triangle':
      ctx.moveTo(x + w / 2, y)
      ctx.lineTo(x + w, y + h)
      ctx.lineTo(x, y + h)
      ctx.closePath()
      break
    case 'rtTriangle':
      ctx.moveTo(x, y)
      ctx.lineTo(x + w, y + h)
      ctx.lineTo(x, y + h)
      ctx.closePath()
      break
    case 'diamond':
      ctx.moveTo(x + w / 2, y)
      ctx.lineTo(x + w, y + h / 2)
      ctx.lineTo(x + w / 2, y + h)
      ctx.lineTo(x, y + h / 2)
      ctx.closePath()
      break
    case 'line':
    case 'straightConnector1':
      ctx.moveTo(x, y)
      ctx.lineTo(x + w, y + h)
      break
    default:
      ctx.rect(x, y, w, h)
  }
}

/* ----------------------------- text ------------------------------- */
function lstSize(lst, lvl) {
  const d = dig(lst, `lvl${lvl + 1}pPr`, 'defRPr')
  return d?.getAttribute('sz') ? num(d.getAttribute('sz')) : null
}

function phKind(ph) {
  if (!ph) return null
  const t = ph.getAttribute('type')
  if (t === 'title' || t === 'ctrTitle') return 'title'
  if (t === 'subTitle') return 'sub'
  if (!t || t === 'body' || t === 'obj') return 'body'
  return t
}

function textStyleDefaults(env, kind, lvl) {
  const tx = env.master.txStyles
  const style = kind === 'title' ? 'titleStyle' : kind === 'body' ? 'bodyStyle' : 'otherStyle'
  const lvlEl = dig(tx, style, `lvl${lvl + 1}pPr`)
  const def = kid(lvlEl, 'defRPr')
  return {
    sz: def?.getAttribute('sz') ? num(def.getAttribute('sz')) : null,
    bold: def?.getAttribute('b') === '1',
    color: colorOf(kid(def, 'solidFill'), env),
    marL: lvlEl?.getAttribute('marL'),
    indent: lvlEl?.getAttribute('indent'),
    algn: lvlEl?.getAttribute('algn'),
    bullet: !!kid(lvlEl, 'buChar'),
    buChar: kid(lvlEl, 'buChar')?.getAttribute('char'),
  }
}

function fontFace(typeface, env) {
  let f = typeface
  if (!f) return env.theme.minor || 'Calibri'
  if (f === '+mj-lt') f = env.theme.major || 'Calibri'
  else if (f === '+mn-lt') f = env.theme.minor || 'Calibri'
  return f
}

function drawText(env, txBody, rect, opt) {
  const { ctx, k } = env
  const bodyPr = kid(txBody, 'bodyPr')
  const lIns = num(bodyPr?.getAttribute('lIns'), 91440) * k
  const rIns = num(bodyPr?.getAttribute('rIns'), 91440) * k
  const tIns = num(bodyPr?.getAttribute('tIns'), 45720) * k
  const bIns = num(bodyPr?.getAttribute('bIns'), 45720) * k
  const wrap = bodyPr?.getAttribute('wrap') !== 'none'
  const anchor = bodyPr?.getAttribute('anchor') || opt.anchor || 't'
  const fit = kid(bodyPr, 'normAutofit')
  const fontScale = fit ? num(fit.getAttribute('fontScale'), 100000) / 100000 : 1
  const lnReduce = fit ? num(fit.getAttribute('lnSpcReduction'), 0) / 100000 : 0
  const inner = { x: rect.x + lIns, y: rect.y + tIns, w: Math.max(1, rect.w - lIns - rIns), h: Math.max(1, rect.h - tIns - bIns) }

  const paras = []
  for (const p of kids(txBody, 'p')) {
    const pPr = kid(p, 'pPr')
    const lvl = num(pPr?.getAttribute('lvl'))
    const def = textStyleDefaults(env, opt.kind === 'sub' ? 'body' : opt.kind || 'other', lvl)
    const phSz = opt.lst ? lstSize(opt.lst, lvl) : null
    const endSz = kid(p, 'endParaRPr')?.getAttribute('sz')
    const baseSz = (phSz || def.sz || (opt.kind === 'title' ? 4400 : opt.kind === 'sub' ? 2400 : opt.kind === 'body' ? 2800 : 1800)) * fontScale
    const baseColor = opt.color || def.color || colorOf({ children: [{ localName: 'schemeClr', getAttribute: (a) => (a === 'val' ? 'tx1' : null), children: [] }] }, env) || '#000'
    const algn = pPr?.getAttribute('algn') || def.algn || opt.algn || 'l'
    const buNone = !!kid(pPr, 'buNone')
    const buCharEl = kid(pPr, 'buChar')
    const buAuto = kid(pPr, 'buAutoNum')
    const wantBullet = !buNone && (!!buCharEl || !!buAuto || (opt.kind === 'body' && def.bullet && !opt.noBullets))
    const marL = num(pPr?.getAttribute('marL'), wantBullet ? num(def.marL, 342900 + 342900 * lvl) : num(def.marL, 0)) * k
    const indent = num(pPr?.getAttribute('indent'), wantBullet ? num(def.indent, -342900) : num(def.indent, 0)) * k
    const spcBefEl = dig(pPr, 'spcBef')
    const spcPts = kid(spcBefEl, 'spcPts')
    const spcPct = kid(spcBefEl, 'spcPct')
    const lnSpcPct = dig(pPr, 'lnSpc', 'spcPct')
    const lnSpc = (lnSpcPct ? num(lnSpcPct.getAttribute('val')) / 100000 : 1) * (1 - lnReduce)
    const runs = []
    for (const r of p.children) {
      if (r.localName === 'br') runs.push({ br: true })
      else if (r.localName === 'r' || r.localName === 'fld') {
        const rPr = kid(r, 'rPr')
        const t = kid(r, 't')?.textContent ?? ''
        const sz = (rPr?.getAttribute('sz') ? num(rPr.getAttribute('sz')) * fontScale : baseSz) / 100
        runs.push({
          text: t,
          px: sz * 12700 * k,
          bold: rPr?.getAttribute('b') != null ? rPr.getAttribute('b') === '1' : def.bold,
          italic: rPr?.getAttribute('i') === '1',
          underline: rPr?.getAttribute('u') && rPr.getAttribute('u') !== 'none',
          color: colorOf(kid(rPr, 'solidFill'), env) || baseColor,
          face: fontFace(kid(rPr, 'latin')?.getAttribute('typeface'), env),
        })
      }
    }
    const para = {
      runs,
      algn,
      marL,
      indent,
      lnSpc,
      before: spcPts ? (num(spcPts.getAttribute('val')) / 100) * 12700 * k : spcPct ? (num(spcPct.getAttribute('val')) / 100000) * (baseSz / 100) * 12700 * k : 0,
      bullet: wantBullet ? (buCharEl?.getAttribute('char') || (buAuto ? null : def.buChar) || '•') : null,
      autoNum: !!buAuto,
      px: ((endSz ? num(endSz) * fontScale : baseSz) / 100) * 12700 * k,
      bulletColor: baseColor,
    }
    paras.push(para)
  }

  // layout
  const laid = []
  let numCounter = 0
  for (const para of paras) {
    const maxW = inner.w - para.marL
    const lines = []
    let line = { items: [], w: 0, px: 0 }
    const flush = () => {
      if (!line.px) line.px = para.px
      lines.push(line)
      line = { items: [], w: 0, px: 0 }
    }
    for (const run of para.runs) {
      if (run.br) {
        flush()
        continue
      }
      ctx.font = `${run.italic ? 'italic ' : ''}${run.bold ? '700 ' : '400 '}${run.px}px "${run.face}", Calibri, Carlito, Arial, sans-serif`
      for (const tok of run.text.split(/(\s+)/)) {
        if (!tok) continue
        const w = ctx.measureText(tok).width
        const ws = /^\s+$/.test(tok)
        if (wrap && !ws && line.w + w > maxW && line.items.length) flush()
        if (ws && !line.items.length) continue
        line.items.push({ text: tok, w, run })
        line.w += w
        line.px = Math.max(line.px, run.px)
      }
    }
    flush()
    if (para.bullet || para.autoNum) numCounter++
    else numCounter = 0
    laid.push({ para, lines, num: numCounter, maxW })
  }

  const lineH = (l, para) => (l.px || para.px) * 1.2 * para.lnSpc
  const totalH = laid.reduce((s, L, i) => s + (i ? L.para.before : 0) + L.lines.reduce((h, l) => h + lineH(l, L.para), 0), 0)
  let y = inner.y + (anchor === 'ctr' ? (inner.h - totalH) / 2 : anchor === 'b' ? inner.h - totalH : 0)

  laid.forEach((L, idx) => {
    const { para } = L
    if (idx) y += para.before
    L.lines.forEach((l, li) => {
      const lh = lineH(l, para)
      const startX = inner.x + para.marL + (li === 0 ? para.indent : 0) * (para.bullet || para.autoNum ? 0 : 1)
      const textLeft = inner.x + para.marL
      let x = textLeft
      const avail = inner.w - para.marL
      const trimmed = l.items.slice()
      while (trimmed.length && /^\s+$/.test(trimmed[trimmed.length - 1].text)) trimmed.pop()
      const lw = trimmed.reduce((s, it) => s + it.w, 0)
      if (para.algn === 'ctr') x = textLeft + (avail - lw) / 2
      else if (para.algn === 'r') x = textLeft + avail - lw
      const base = y + (l.px || para.px) * 0.96 + (lh - (l.px || para.px) * 1.2) / 2
      if (li === 0 && (para.bullet || para.autoNum) && trimmed.length) {
        ctx.font = `400 ${para.px}px Arial, sans-serif`
        ctx.fillStyle = para.bulletColor
        ctx.textBaseline = 'alphabetic'
        ctx.fillText(para.autoNum ? `${L.num}.` : para.bullet, inner.x + para.marL + para.indent, base)
      }
      void startX
      for (const it of trimmed) {
        const r = it.run
        ctx.font = `${r.italic ? 'italic ' : ''}${r.bold ? '700 ' : '400 '}${r.px}px "${r.face}", Calibri, Carlito, Arial, sans-serif`
        ctx.fillStyle = r.color
        ctx.textBaseline = 'alphabetic'
        ctx.fillText(it.text, x, base)
        if (r.underline) ctx.fillRect(x, base + r.px * 0.1, it.w, Math.max(1, r.px / 16))
        x += it.w
      }
      y += lh
    })
  })
}

/* ---------------------------- placeholders -------------------------- */
function findPlaceholder(doc, ph) {
  if (!doc || !ph) return null
  const idx = ph.getAttribute('idx')
  const type = ph.getAttribute('type')
  const alias = (t) => (t === 'ctrTitle' ? 'title' : t === 'subTitle' ? 'body' : t || 'body')
  const sps = doc.getElementsByTagNameNS('*', 'sp')
  let byType = null
  for (const sp of sps) {
    const p = dig(sp, 'nvSpPr', 'nvPr', 'ph')
    if (!p) continue
    if (idx && p.getAttribute('idx') === idx) return sp
    if (!byType && alias(p.getAttribute('type')) === alias(type)) byType = sp
  }
  return byType
}

function readXfrm(spPr) {
  const x = kid(spPr, 'xfrm')
  if (!x) return null
  const off = kid(x, 'off')
  const ext = kid(x, 'ext')
  if (!off || !ext) return null
  return { x: num(off.getAttribute('x')), y: num(off.getAttribute('y')), w: num(ext.getAttribute('cx')), h: num(ext.getAttribute('cy')), rot: num(x.getAttribute('rot')) / 60000, flipH: x.getAttribute('flipH') === '1', flipV: x.getAttribute('flipV') === '1' }
}

const rectOf = (env, xf, T) => ({ x: (T.ox + T.sx * xf.x) * env.k, y: (T.oy + T.sy * xf.y) * env.k, w: T.sx * xf.w * env.k, h: T.sy * xf.h * env.k })

function withTransform(env, rect, xf, fn) {
  const { ctx } = env
  ctx.save()
  const cx = rect.x + rect.w / 2
  const cy = rect.y + rect.h / 2
  if (xf.rot || xf.flipH || xf.flipV) {
    ctx.translate(cx, cy)
    if (xf.rot) ctx.rotate((xf.rot * Math.PI) / 180)
    ctx.scale(xf.flipH ? -1 : 1, xf.flipV ? -1 : 1)
    ctx.translate(-cx, -cy)
  }
  try {
    return fn()
  } finally {
    ctx.restore()
  }
}

/* ---------------------------- shapes ------------------------------- */
async function drawSp(env, sp, T, part, template) {
  const { ctx } = env
  const ph = dig(sp, 'nvSpPr', 'nvPr', 'ph')
  if (template && ph) return
  const spPr = kid(sp, 'spPr')
  let xf = readXfrm(spPr)
  let inherited = null
  if (ph) {
    inherited = findPlaceholder(env.layout.doc, ph)
    const master = findPlaceholder(env.master.doc, ph)
    if (!xf) xf = readXfrm(kid(inherited, 'spPr')) || readXfrm(kid(master, 'spPr'))
    inherited = { layout: inherited, master }
  }
  if (!xf) return
  const rect = rectOf(env, xf, T)
  const style = kid(sp, 'style')
  const fontRefColor = colorOf(kid(style, 'fontRef'), env)
  await withTransform(env, rect, xf, async () => {
    const prst = dig(spPr, 'prstGeom')?.getAttribute('prst') || 'rect'
    const fillEl = ['solidFill', 'gradFill', 'blipFill', 'noFill', 'pattFill'].map((n) => kid(spPr, n)).find(Boolean)
    let fill = null
    if (fillEl) fill = await makeFill(ctx, fillEl, rect, env, part)
    else if (style && num(kid(style, 'fillRef')?.getAttribute('idx')) > 0 && !ph) fill = colorOf(kid(style, 'fillRef'), env)
    const ln = kid(spPr, 'ln')
    let stroke = null
    let lw = 0
    if (ln && !kid(ln, 'noFill')) {
      stroke = colorOf(kid(ln, 'solidFill'), env) || (style ? colorOf(kid(style, 'lnRef'), env) : null)
      lw = Math.max(1, num(ln.getAttribute('w'), 12700) * env.k)
    } else if (!ln && style && num(kid(style, 'lnRef')?.getAttribute('idx')) > 0 && !ph) {
      stroke = colorOf(kid(style, 'lnRef'), env)
      lw = Math.max(1, 12700 * env.k)
    }
    if (fill || stroke) {
      shapePath(ctx, prst, rect, spPr)
      if (fill && prst !== 'line' && prst !== 'straightConnector1') fillOrImage(ctx, fill, rect)
      if (stroke) {
        ctx.strokeStyle = stroke
        ctx.lineWidth = lw
        ctx.stroke()
      }
    }
    const txBody = kid(sp, 'txBody')
    if (txBody && txBody.textContent.trim()) {
      const kind = phKind(ph)
      const lst = kid(kid(sp, 'txBody'), 'lstStyle')
      drawText(env, txBody, rect, {
        kind,
        lst: lst && lst.children.length ? lst : kid(kid(inherited?.layout, 'txBody'), 'lstStyle')?.children.length ? kid(kid(inherited.layout, 'txBody'), 'lstStyle') : kid(kid(inherited?.master, 'txBody'), 'lstStyle'),
        color: fontRefColor && !ph ? fontRefColor : null,
        anchor: kind === 'title' ? 'ctr' : undefined,
        algn: kind === 'title' && prst === 'rect' ? undefined : undefined,
        noBullets: kind === 'body' && ph?.getAttribute('type') == null && false,
      })
    }
  })
}

async function drawPic(env, pic, T, part) {
  const { ctx } = env
  const xf = readXfrm(kid(pic, 'spPr'))
  if (!xf) return
  const blip = dig(pic, 'blipFill', 'blip')
  const emb = blip?.getAttribute('r:embed')
  const bmp = emb ? await env.pkg.image(part.rels[emb]?.target) : null
  const rect = rectOf(env, xf, T)
  withTransform(env, rect, xf, () => {
    if (!bmp) {
      ctx.strokeStyle = 'rgba(128,128,128,.6)'
      ctx.setLineDash([6, 4])
      ctx.strokeRect(rect.x, rect.y, rect.w, rect.h)
      ctx.setLineDash([])
      return
    }
    const sr = dig(pic, 'blipFill', 'srcRect')
    const l = num(sr?.getAttribute('l')) / 100000
    const t = num(sr?.getAttribute('t')) / 100000
    const r = num(sr?.getAttribute('r')) / 100000
    const b = num(sr?.getAttribute('b')) / 100000
    ctx.drawImage(bmp, bmp.width * l, bmp.height * t, bmp.width * (1 - l - r), bmp.height * (1 - t - b), rect.x, rect.y, rect.w, rect.h)
  })
}

async function drawTable(env, gf, T) {
  const { ctx, k } = env
  const x = dig(gf, 'xfrm')
  if (!x) return
  const off = kid(x, 'off')
  const ox = num(off.getAttribute('x'))
  const oy = num(off.getAttribute('y'))
  const tbl = gf.getElementsByTagNameNS(A, 'tbl')[0]
  if (!tbl) return
  const cols = kids(kid(tbl, 'tblGrid'), 'gridCol').map((c) => num(c.getAttribute('w')))
  const rows = kids(tbl, 'tr')
  let yy = oy
  for (const tr of rows) {
    const rh = num(tr.getAttribute('h'))
    let xx = ox
    const cells = kids(tr, 'tc')
    for (let c = 0; c < cells.length; c++) {
      const tc = cells[c]
      let span = num(tc.getAttribute('gridSpan'), 1)
      let w = 0
      for (let s = 0; s < span; s++) w += cols[c + s] || 0
      if (tc.getAttribute('hMerge') !== '1') {
        const rect = { x: (T.ox + T.sx * xx) * k, y: (T.oy + T.sy * yy) * k, w: T.sx * w * k, h: T.sy * rh * k }
        const tcPr = kid(tc, 'tcPr')
        const fillEl = ['solidFill', 'gradFill'].map((n) => kid(tcPr, n)).find(Boolean)
        const fill = fillEl ? await makeFill(ctx, fillEl, rect, env, null) : null
        if (fill) {
          ctx.fillStyle = fill
          ctx.fillRect(rect.x, rect.y, rect.w, rect.h)
        }
        ctx.strokeStyle = 'rgba(120,120,120,.7)'
        ctx.lineWidth = 1
        ctx.strokeRect(rect.x, rect.y, rect.w, rect.h)
        const tx = kid(tc, 'txBody')
        if (tx && tx.textContent.trim()) drawText(env, tx, rect, { kind: 'other', noBullets: true })
      }
      xx += w
    }
    yy += rh
  }
}

async function drawTree(env, tree, T, part, template) {
  for (const el of tree.children) {
    try {
      switch (el.localName) {
        case 'sp':
          await drawSp(env, el, T, part, template)
          break
        case 'cxnSp':
          await drawSp(env, el, T, part, template)
          break
        case 'pic':
          await drawPic(env, el, T, part)
          break
        case 'grpSp': {
          const g = dig(el, 'grpSpPr', 'xfrm')
          if (!g) {
            await drawTree(env, el, T, part, template)
            break
          }
          const off = kid(g, 'off')
          const ext = kid(g, 'ext')
          const chOff = kid(g, 'chOff')
          const chExt = kid(g, 'chExt')
          const rx = num(ext.getAttribute('cx')) / (num(chExt.getAttribute('cx')) || 1)
          const ry = num(ext.getAttribute('cy')) / (num(chExt.getAttribute('cy')) || 1)
          const T2 = {
            sx: T.sx * rx,
            sy: T.sy * ry,
            ox: T.ox + T.sx * (num(off.getAttribute('x')) - num(chOff.getAttribute('x')) * rx),
            oy: T.oy + T.sy * (num(off.getAttribute('y')) - num(chOff.getAttribute('y')) * ry),
          }
          await drawTree(env, el, T2, part, template)
          break
        }
        case 'graphicFrame': {
          if (el.getElementsByTagNameNS(A, 'tbl').length) await drawTable(env, el, T)
          else {
            const xf = dig(el, 'xfrm')
            if (xf) {
              const off = kid(xf, 'off')
              const ext = kid(xf, 'ext')
              const rect = rectOf(env, { x: num(off.getAttribute('x')), y: num(off.getAttribute('y')), w: num(ext.getAttribute('cx')), h: num(ext.getAttribute('cy')) }, T)
              env.ctx.save()
              env.ctx.strokeStyle = 'rgba(128,128,128,.7)'
              env.ctx.setLineDash([8, 6])
              env.ctx.strokeRect(rect.x, rect.y, rect.w, rect.h)
              env.ctx.fillStyle = 'rgba(128,128,128,.9)'
              env.ctx.font = `${Math.max(12, rect.h / 14)}px Arial`
              env.ctx.textAlign = 'center'
              env.ctx.fillText('Chart / diagram (not rendered)', rect.x + rect.w / 2, rect.y + rect.h / 2)
              env.ctx.restore()
            }
          }
          break
        }
        default:
      }
    } catch (e) {
      console.warn('pptx shape skipped', e)
    }
  }
}

/* ------------------------------ main ------------------------------- */
function parseTheme(doc) {
  const colors = {}
  const scheme = doc?.getElementsByTagNameNS('*', 'clrScheme')[0]
  for (const c of scheme?.children || []) {
    const inner = c.firstElementChild
    colors[c.localName] = inner?.localName === 'srgbClr' ? inner.getAttribute('val') : inner?.getAttribute('lastClr') || '000000'
  }
  const fonts = doc?.getElementsByTagNameNS('*', 'fontScheme')[0]
  return {
    colors,
    major: dig(fonts, 'majorFont', 'latin')?.getAttribute('typeface'),
    minor: dig(fonts, 'minorFont', 'latin')?.getAttribute('typeface'),
  }
}

export async function renderPptx(buffer, { width = 1280, onProgress } = {}) {
  const zip = await JSZip.loadAsync(buffer)
  const pkg = new Pkg(zip)
  const pres = await pkg.xml('ppt/presentation.xml')
  if (!pres) throw new Error('This does not look like a valid .pptx file.')
  const sz = pres.getElementsByTagNameNS('*', 'sldSz')[0]
  const cx = num(sz?.getAttribute('cx'), 9144000)
  const cy = num(sz?.getAttribute('cy'), 6858000)
  const presRels = await pkg.rels('ppt/presentation.xml')
  const slidePaths = [...pres.getElementsByTagNameNS('*', 'sldId')].map((e) => presRels[e.getAttribute('r:id')]?.target).filter(Boolean)
  const themePath = Object.values(presRels).find((r) => /\/theme$/.test(r.type))?.target
  const theme = parseTheme(themePath ? await pkg.xml(themePath) : null)

  const W = width
  const H = Math.round((width * cy) / cx)
  const k = W / cx
  const canvases = []

  for (let i = 0; i < slidePaths.length; i++) {
    onProgress?.(i / slidePaths.length, `Rendering slide ${i + 1} of ${slidePaths.length}`)
    const sp = slidePaths[i]
    const slide = { doc: await pkg.xml(sp), rels: await pkg.rels(sp), path: sp }
    const layoutPath = Object.values(slide.rels).find((r) => /\/slideLayout$/.test(r.type))?.target
    const layout = layoutPath ? { doc: await pkg.xml(layoutPath), rels: await pkg.rels(layoutPath), path: layoutPath } : { doc: null, rels: {} }
    const masterPath = layoutPath ? Object.values(layout.rels).find((r) => /\/slideMaster$/.test(r.type))?.target : null
    const master = masterPath ? { doc: await pkg.xml(masterPath), rels: await pkg.rels(masterPath), path: masterPath } : { doc: null, rels: {} }
    master.txStyles = master.doc?.getElementsByTagNameNS('*', 'txStyles')[0]
    const cm = master.doc?.getElementsByTagNameNS('*', 'clrMap')[0]
    const clrMap = { bg1: 'lt1', tx1: 'dk1', bg2: 'lt2', tx2: 'dk2' }
    if (cm) for (const a of cm.attributes) clrMap[a.name] = a.value

    const canvas = document.createElement('canvas')
    canvas.width = W
    canvas.height = H
    const ctx = canvas.getContext('2d')
    const env = { pkg, theme, clrMap, ctx, k, layout, master }
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, W, H)

    // background: slide → layout → master
    for (const part of [slide, layout, master]) {
      const bg = dig(part.doc?.getElementsByTagNameNS('*', 'cSld')[0], 'bg')
      if (!bg) continue
      const rect = { x: 0, y: 0, w: W, h: H }
      const bgPr = kid(bg, 'bgPr')
      let fill = null
      if (bgPr) {
        const fe = ['solidFill', 'gradFill', 'blipFill', 'pattFill'].map((n) => kid(bgPr, n)).find(Boolean)
        fill = await makeFill(ctx, fe, rect, env, part)
      } else if (kid(bg, 'bgRef')) fill = colorOf(kid(bg, 'bgRef'), env)
      if (fill) {
        if (fill.image) ctx.drawImage(fill.image, 0, 0, W, H)
        else {
          ctx.fillStyle = fill
          ctx.fillRect(0, 0, W, H)
        }
        break
      }
    }

    const T0 = { ox: 0, oy: 0, sx: 1, sy: 1 }
    const treeOf = (p) => dig(p.doc?.getElementsByTagNameNS('*', 'cSld')[0], 'spTree')
    const showMaster = slide.doc?.documentElement.getAttribute('showMasterSp') !== '0'
    const showLayoutMaster = layout.doc?.documentElement.getAttribute('showMasterSp') !== '0'
    if (showMaster && showLayoutMaster && treeOf(master)) await drawTree(env, treeOf(master), T0, master, true)
    if (showMaster && treeOf(layout)) await drawTree(env, treeOf(layout), T0, layout, true)
    if (treeOf(slide)) await drawTree(env, treeOf(slide), T0, slide, false)
    canvases.push(canvas)
    await new Promise((r) => setTimeout(r))
  }
  return { canvases, widthPt: cx / 12700, heightPt: cy / 12700 }
}
