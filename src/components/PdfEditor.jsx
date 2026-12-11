import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowUpRight,
  Calendar,
  Circle,
  Copy,
  Download,
  Eraser,
  Highlighter,
  ImagePlus,
  Minus,
  MousePointer2,
  Pencil,
  PenLine,
  Plus,
  Redo2,
  Signature,
  Square,
  Trash2,
  Type,
  Undo2,
  X,
} from 'lucide-react'
import Dropzone from './Dropzone'
import FileBar from './FileBar'
import PdfThumb from './PdfThumb'
import Result from './Result'
import SignaturePad from './SignaturePad'
import { Button, Field, Notice, Panel, Range, TaskStatus, Toggle } from './ui'
import { usePdfDoc, useTask } from '../lib/hooks'
import { applyEdits, FONT_FAMILIES, LINE_HEIGHT, objBBox } from '../lib/editorExport'
import { getPageSize, renderPage } from '../lib/pdfjs'
import { baseName, clamp, pdfBlob, readDataUrl, uid } from '../lib/util'

/* ------------------------------ history ------------------------------ */
function useHistory(initial) {
  const [s, setS] = useState({ past: [], present: initial, future: [] })
  const set = useCallback((next, { record = true } = {}) => {
    setS((h) => {
      const value = typeof next === 'function' ? next(h.present) : next
      if (value === h.present) return h
      return record ? { past: [...h.past.slice(-100), h.present], present: value, future: [] } : { ...h, present: value }
    })
  }, [])
  const mark = useCallback(() => setS((h) => ({ past: [...h.past.slice(-100), h.present], present: h.present, future: [] })), [])
  const undo = useCallback(() => setS((h) => (h.past.length ? { past: h.past.slice(0, -1), present: h.past[h.past.length - 1], future: [h.present, ...h.future] } : h)), [])
  const redo = useCallback(() => setS((h) => (h.future.length ? { past: [...h.past, h.present], present: h.future[0], future: h.future.slice(1) } : h)), [])
  const reset = useCallback((v) => setS({ past: [], present: v, future: [] }), [])
  return { objs: s.present, set, mark, undo, redo, reset, canUndo: s.past.length > 0, canRedo: s.future.length > 0 }
}

const translate = (o, dx, dy) => {
  if (o.type === 'line') return { ...o, x1: o.x1 + dx, y1: o.y1 + dy, x2: o.x2 + dx, y2: o.y2 + dy }
  if (o.type === 'pen') return { ...o, points: o.points.map(([x, y]) => [x + dx, y + dy]) }
  return { ...o, x: o.x + dx, y: o.y + dy }
}

const COLORS = ['#111111', '#d62828', '#f77f00', '#fcbf49', '#2a9d8f', '#1d4ed8', '#7b2cbf', '#ffffff']
const BOXY = new Set(['rect', 'ellipse', 'highlight', 'whiteout', 'image'])

const measureText = (() => {
  const ctx = document.createElement('canvas').getContext('2d')
  return (o) => {
    const fam = FONT_FAMILIES[o.family] || FONT_FAMILIES.helvetica
    ctx.font = `${o.italic ? 'italic ' : ''}${o.bold ? '700 ' : '400 '}${o.fontSize}px ${fam.css}`
    const lines = String(o.text || '').split('\n')
    return { w: Math.max(...lines.map((l) => ctx.measureText(l).width), 6), h: lines.length * o.fontSize * LINE_HEIGHT }
  }
})()

function ColorPicker({ value, onChange, allowNone = false }) {
  return (
    <div className="swatches">
      {allowNone && <button className={`swatch ${!value ? 'on' : ''}`} style={{ background: 'repeating-linear-gradient(45deg,#333 0 4px,#777 4px 8px)' }} onClick={() => onChange(null)} aria-label="No colour" title="None" />}
      {COLORS.map((c) => (
        <button key={c} className={`swatch ${value === c ? 'on' : ''}`} style={{ background: c }} onClick={() => onChange(c)} aria-label={c} />
      ))}
      <input type="color" value={value || '#000000'} onChange={(e) => onChange(e.target.value)} style={{ width: 28, height: 28 }} aria-label="Custom colour" />
    </div>
  )
}

/* ------------------------------ editor ------------------------------- */
export default function PdfEditor({ mode = 'edit' }) {
  const doc = usePdfDoc()
  const task = useTask()
  const H = useHistory([])
  const { objs } = H
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(null)
  const [zoomMul, setZoomMul] = useState(1)
  const [stageW, setStageW] = useState(800)
  const [tool, setTool] = useState('select')
  const [selId, setSelId] = useState(null)
  const [editingId, setEditingId] = useState(null)
  const [draft, setDraft] = useState(null)
  const [result, setResult] = useState(null)
  const [pad, setPad] = useState(null) // null | 'signature' | 'initials'
  const [style, setStyle] = useState({ color: '#111111', fontSize: 18, family: 'helvetica', bold: false, italic: false, stroke: '#d62828', strokeWidth: 2, fill: null, opacity: 1, hl: '#ffe600', arrow: false })

  const stageRef = useRef(null)
  const surfaceRef = useRef(null)
  const canvasRef = useRef(null)
  const dragRef = useRef(null)
  const createRef = useRef(null)
  const imageInputRef = useRef(null)
  const stateRef = useRef({})

  const dpr = Math.min(2, window.devicePixelRatio || 1)
  const fit = pageSize ? Math.min(1.6, Math.max(0.3, (stageW - 36) / pageSize.width)) : 1
  const s = fit * zoomMul
  stateRef.current = { s, objs, tool, page }

  /* stage width */
  useEffect(() => {
    const el = stageRef.current
    if (!el) return
    const ro = new ResizeObserver(() => setStageW(el.clientWidth))
    ro.observe(el)
    setStageW(el.clientWidth)
    return () => ro.disconnect()
  }, [doc.pdf])

  /* page size */
  useEffect(() => {
    if (!doc.pdf) return
    let dead = false
    getPageSize(doc.pdf, page).then((sz) => !dead && setPageSize(sz))
    return () => {
      dead = true
    }
  }, [doc.pdf, page])

  /* render page canvas */
  useEffect(() => {
    if (!doc.pdf || !pageSize) return
    let dead = false
    const t = setTimeout(async () => {
      const c = await renderPage(doc.pdf, page, { scale: s * dpr })
      if (dead || !canvasRef.current) return
      canvasRef.current.width = c.width
      canvasRef.current.height = c.height
      canvasRef.current.getContext('2d').drawImage(c, 0, 0)
    }, 60)
    return () => {
      dead = true
      clearTimeout(t)
    }
  }, [doc.pdf, page, pageSize, s, dpr])

  const pageObjs = useMemo(() => objs.filter((o) => o.page === page), [objs, page])
  const sel = objs.find((o) => o.id === selId) || null

  const patchObj = useCallback((id, patch, record = true) => H.set((l) => l.map((o) => (o.id === id ? { ...o, ...(typeof patch === 'function' ? patch(o) : patch) } : o)), { record }), [H.set])
  const removeObj = useCallback((id) => {
    H.set((l) => l.filter((o) => o.id !== id))
    setSelId(null)
    setEditingId(null)
  }, [H.set])

  const addObj = (o, { select = true } = {}) => {
    const full = { id: uid(), page: stateRef.current.page, ...o }
    H.set((l) => [...l, full])
    if (select) setSelId(full.id)
    return full
  }

  const toPt = (e) => {
    const r = surfaceRef.current.getBoundingClientRect()
    return { x: (e.clientX - r.left) / stateRef.current.s, y: (e.clientY - r.top) / stateRef.current.s }
  }

  /* ----- creating objects by dragging on the page ----- */
  const onOverlayDown = (e) => {
    if (e.button !== 0) return
    if (tool === 'select') {
      setSelId(null)
      setEditingId(null)
      return
    }
    const p = toPt(e)
    if (tool === 'text') {
      const o = addObj({ type: 'text', x: p.x, y: p.y - style.fontSize * 0.6, text: '', color: style.color, fontSize: style.fontSize, family: style.family, bold: style.bold, italic: style.italic, opacity: 1 })
      setTool('select')
      // open the editor after the browser has finished its own mousedown focus handling
      setTimeout(() => setEditingId(o.id), 40)
      return
    }
    e.currentTarget.setPointerCapture(e.pointerId)
    createRef.current = { tool, start: p }
    if (tool === 'pen') setDraft({ type: 'pen', points: [[p.x, p.y]], stroke: style.stroke, strokeWidth: Math.max(1, style.strokeWidth), opacity: style.opacity })
    else if (tool === 'line') setDraft({ type: 'line', x1: p.x, y1: p.y, x2: p.x, y2: p.y, stroke: style.stroke, strokeWidth: style.strokeWidth, arrow: style.arrow, opacity: style.opacity })
    else setDraft({ type: tool, x: p.x, y: p.y, w: 0, h: 0 })
  }
  const onOverlayMove = (e) => {
    const c = createRef.current
    if (!c) return
    const p = toPt(e)
    setDraft((d) => {
      if (!d) return d
      if (d.type === 'pen') {
        const last = d.points[d.points.length - 1]
        return Math.hypot(p.x - last[0], p.y - last[1]) < 1.2 ? d : { ...d, points: [...d.points, [p.x, p.y]] }
      }
      if (d.type === 'line') {
        let { x: x2, y: y2 } = p
        if (e.shiftKey) {
          const a = Math.round(Math.atan2(y2 - d.y1, x2 - d.x1) / (Math.PI / 4)) * (Math.PI / 4)
          const len = Math.hypot(x2 - d.x1, y2 - d.y1)
          x2 = d.x1 + len * Math.cos(a)
          y2 = d.y1 + len * Math.sin(a)
        }
        return { ...d, x2, y2 }
      }
      return { ...d, x: Math.min(c.start.x, p.x), y: Math.min(c.start.y, p.y), w: Math.abs(p.x - c.start.x), h: Math.abs(p.y - c.start.y) }
    })
  }
  const onOverlayUp = () => {
    const c = createRef.current
    createRef.current = null
    const d = draft
    setDraft(null)
    if (!c || !d) return
    if (d.type === 'pen') {
      if (d.points.length > 0) addObj(d, { select: false })
      return
    }
    if (d.type === 'line') {
      if (Math.hypot(d.x2 - d.x1, d.y2 - d.y1) < 4) return
      addObj(d)
      setTool('select')
      return
    }
    if (d.w < 4 || d.h < 4) return
    const base = { ...d }
    if (d.type === 'rect' || d.type === 'ellipse') Object.assign(base, { stroke: style.stroke, strokeWidth: style.strokeWidth, fill: style.fill, opacity: style.opacity })
    if (d.type === 'highlight') Object.assign(base, { color: style.hl, opacity: 0.4 })
    addObj(base)
    setTool('select')
  }

  /* ----- moving / resizing ----- */
  const startDrag = (e, o, mode) => {
    if (e.button !== 0) return
    e.stopPropagation()
    e.preventDefault()
    setSelId(o.id)
    H.mark()
    dragRef.current = { id: o.id, mode, start: toPt(e), orig: o }
  }
  useEffect(() => {
    const move = (e) => {
      const d = dragRef.current
      if (!d) return
      const r = surfaceRef.current?.getBoundingClientRect()
      if (!r) return
      const sc = stateRef.current.s
      const p = { x: (e.clientX - r.left) / sc, y: (e.clientY - r.top) / sc }
      const dx = p.x - d.start.x
      const dy = p.y - d.start.y
      const o = d.orig
      let next
      if (d.mode === 'move') next = translate(o, dx, dy)
      else if (d.mode === 'p1') next = { ...o, x1: o.x1 + dx, y1: o.y1 + dy }
      else if (d.mode === 'p2') next = { ...o, x2: o.x2 + dx, y2: o.y2 + dy }
      else if (d.mode === 'e') next = { ...o, w: Math.max(30, (o.w || measureText(o).w) + dx) }
      else {
        let { x, y, w, h } = o
        const east = d.mode.includes('e')
        const south = d.mode.includes('s')
        let nw = east ? w + dx : w - dx
        let nh = south ? h + dy : h - dy
        if (o.type === 'image') {
          nh = nw * (h / w)
        }
        nw = Math.max(8, nw)
        nh = Math.max(8, nh)
        x = east ? x : x + (w - nw)
        y = south ? y : y + (h - nh)
        next = { ...o, x, y, w: nw, h: nh }
      }
      H.set((l) => l.map((q) => (q.id === d.id ? next : q)), { record: false })
    }
    const up = () => (dragRef.current = null)
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    return () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
    }
  }, [H.set, H.mark])

  /* ----- keyboard ----- */
  useEffect(() => {
    const onKey = (e) => {
      const tag = e.target.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target.isContentEditable) return
      const mod = e.ctrlKey || e.metaKey
      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        e.shiftKey ? H.redo() : H.undo()
      } else if (mod && e.key.toLowerCase() === 'y') {
        e.preventDefault()
        H.redo()
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selId) {
          e.preventDefault()
          removeObj(selId)
        }
      } else if (e.key === 'Escape') {
        setSelId(null)
        setTool('select')
      } else if (selId && e.key.startsWith('Arrow')) {
        e.preventDefault()
        const st = e.shiftKey ? 10 : 1
        const dx = e.key === 'ArrowLeft' ? -st : e.key === 'ArrowRight' ? st : 0
        const dy = e.key === 'ArrowUp' ? -st : e.key === 'ArrowDown' ? st : 0
        H.set((l) => l.map((o) => (o.id === selId ? translate(o, dx, dy) : o)))
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [H.undo, H.redo, H.set, selId, removeObj])

  /* ----- adding images / signatures / dates ----- */
  const addImageObj = async (dataUrl, targetW) => {
    const img = new Image()
    await new Promise((res, rej) => {
      img.onload = res
      img.onerror = rej
      img.src = dataUrl
    })
    const maxW = pageSize.width * 0.5
    const w = Math.min(targetW || 200, maxW)
    const h = (w * img.naturalHeight) / img.naturalWidth
    addObj({ type: 'image', dataUrl, x: (pageSize.width - w) / 2, y: (pageSize.height - h) / 2, w, h, opacity: 1 })
    setTool('select')
  }
  const onImageFile = async (files) => {
    const f = files[0]
    if (f) await addImageObj(await readDataUrl(f), 220)
  }
  const addDate = () => {
    const o = addObj({ type: 'text', x: pageSize.width / 2 - 40, y: pageSize.height / 2, text: new Date().toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }), color: style.color, fontSize: style.fontSize, family: style.family, bold: style.bold, italic: style.italic, opacity: 1 })
    setSelId(o.id)
  }

  /* ----- property edits ----- */
  const setProp = (patch) => {
    if (sel) patchObj(sel.id, patch)
    const d = { ...patch }
    if (sel?.type === 'highlight' && 'color' in patch) {
      delete d.color
      d.hl = patch.color
    }
    if (sel?.type === 'highlight') delete d.opacity
    setStyle((st) => ({ ...st, ...d }))
  }
  const kind = sel?.type || (tool !== 'select' ? tool : null)
  const cur = sel || {
    color: style.color,
    fontSize: style.fontSize,
    family: style.family,
    bold: style.bold,
    italic: style.italic,
    stroke: style.stroke,
    strokeWidth: style.strokeWidth,
    fill: style.fill,
    opacity: style.opacity,
    arrow: style.arrow,
  }

  /* ----- save ----- */
  const save = () =>
    task.run(async ({ progress }) => {
      const by = {}
      objs.forEach((o) => {
        if (o.type === 'text' && !o.text?.trim()) return
        ;(by[o.page] ||= []).push(o)
      })
      if (!Object.keys(by).length) throw new Error('Nothing to save yet — add some text, a signature or a shape first.')
      const bytes = await applyEdits(doc.bytes, by, (p) => progress(p, 'Applying changes…'))
      setResult([{ name: `${baseName(doc.file.name)}_${mode === 'sign' ? 'signed' : 'edited'}.pdf`, blob: pdfBlob(bytes) }])
    })

  const reset = () => {
    setResult(null)
    H.reset([])
    setSelId(null)
    setPage(1)
    doc.clear()
  }

  /* ------------------------------ render ------------------------------ */
  if (!doc.file || !doc.pdf)
    return (
      <>
        <Dropzone accept=".pdf,application/pdf" onFiles={(f) => doc.load(f[0])} title={mode === 'sign' ? 'Drop the PDF you want to sign' : 'Drop the PDF you want to edit'} label="Select PDF file" disabled={doc.loading} />
        {doc.loading && <TaskStatus task={{ busy: true, progress: null, message: 'Opening PDF…' }} />}
        {doc.error && <Notice kind="error">{doc.error}</Notice>}
      </>
    )

  if (result)
    return (
      <Result title={mode === 'sign' ? 'PDF signed' : 'PDF saved'} files={result} onReset={() => setResult(null)} resetLabel="Keep editing">
        <button className="btn btn-ghost btn-sm" style={{ justifySelf: 'start' }} onClick={reset}>
          Choose another PDF
        </button>
        {mode === 'sign' && <Notice>This adds a visible signature image to the page. It is not a certificate-based digital signature.</Notice>}
      </Result>
    )

  const toolDefs =
    mode === 'sign'
      ? [
          { id: 'select', label: 'Select', icon: MousePointer2 },
          { id: 'text', label: 'Text', icon: Type },
        ]
      : [
          { id: 'select', label: 'Select', icon: MousePointer2 },
          { id: 'text', label: 'Text', icon: Type },
          { id: 'rect', label: 'Rectangle', icon: Square },
          { id: 'ellipse', label: 'Ellipse', icon: Circle },
          { id: 'line', label: 'Line', icon: Minus },
          { id: 'pen', label: 'Draw', icon: Pencil },
          { id: 'highlight', label: 'Highlight', icon: Highlighter },
          { id: 'whiteout', label: 'Whiteout', icon: Eraser },
        ]

  const px = (v) => v * s

  const renderObj = (o, isDraft = false) => {
    const selected = !isDraft && o.id === selId
    const interactive = !isDraft && tool === 'select'
    const down = (e) => interactive && editingId !== o.id && startDrag(e, o, 'move')
    const op = o.opacity ?? 1
    const common = {
      className: `obj obj-${o.type} ${selected ? 'selected' : ''}`,
      style: { pointerEvents: interactive ? 'auto' : 'none', opacity: op, cursor: interactive ? 'move' : undefined },
      onPointerDown: down,
    }
    const delBtn = selected && (
      <button className="obj-del" onPointerDown={(e) => e.stopPropagation()} onClick={() => removeObj(o.id)} aria-label="Delete object">
        <X size={14} />
      </button>
    )
    const corners = selected && BOXY.has(o.type) && ['nw', 'ne', 'sw', 'se'].map((h) => <span key={h} className={`handle ${h}`} onPointerDown={(e) => startDrag(e, o, h)} />)

    if (o.type === 'text') {
      const fam = FONT_FAMILIES[o.family] || FONT_FAMILIES.helvetica
      const m = measureText(o)
      const fontStyle = { fontSize: px(o.fontSize), fontFamily: fam.css, fontWeight: o.bold ? 700 : 400, fontStyle: o.italic ? 'italic' : 'normal', color: o.color, lineHeight: LINE_HEIGHT }
      if (editingId === o.id)
        return (
          <textarea
            key={o.id}
            autoFocus
            className="obj obj-text"
            defaultValue={o.text}
            style={{ ...common.style, ...fontStyle, left: px(o.x), top: px(o.y), width: px(Math.max(o.w || 0, m.w + 12, 40)), height: px(Math.max(m.h, o.fontSize * LINE_HEIGHT)) + 6, minHeight: 0, padding: 0, background: 'rgba(255,255,255,.6)', outline: '1.5px dashed #3b82f6', border: 0, resize: 'none', overflow: 'hidden', cursor: 'text', pointerEvents: 'auto' }}
            onChange={(e) => patchObj(o.id, { text: e.target.value }, false)}
            onBlur={(e) => {
              const text = e.target.value
              setEditingId(null)
              if (!text.trim()) removeObj(o.id)
              else H.set((l) => l.map((q) => (q.id === o.id ? { ...q, text } : q)))
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') e.currentTarget.blur()
              e.stopPropagation()
            }}
            onPointerDown={(e) => e.stopPropagation()}
          />
        )
      return (
        <div
          key={o.id}
          {...common}
          onDoubleClick={() => interactive && setEditingId(o.id)}
          style={{ ...common.style, ...fontStyle, left: px(o.x), top: px(o.y), width: o.w ? px(o.w) : undefined, whiteSpace: o.w ? 'pre-wrap' : 'pre', minWidth: 8 }}
        >
          {o.text || ' '}
          {selected && <span className="handle e" style={{ right: -6, top: '50%', marginTop: -5, cursor: 'ew-resize' }} onPointerDown={(e) => startDrag(e, o, 'e')} />}
          {delBtn}
        </div>
      )
    }
    if (o.type === 'line' || o.type === 'pen') {
      const bb = objBBox(o)
      const pad = Math.max(10, (o.strokeWidth || 2) + 8)
      const left = px(bb.x) - pad
      const top = px(bb.y) - pad
      const w = px(bb.w) + pad * 2
      const h = px(bb.h) + pad * 2
      const P = (x, y) => `${px(x) - left},${px(y) - top}`
      let inner
      if (o.type === 'line') {
        const a = Math.atan2(o.y2 - o.y1, o.x2 - o.x1)
        const len = Math.max(9, o.strokeWidth * 4.5)
        const head = o.arrow ? [-0.45, 0.45].map((d) => P(o.x2 - len * Math.cos(a + d), o.y2 - len * Math.sin(a + d))) : []
        inner = (
          <>
            <line x1={px(o.x1) - left} y1={px(o.y1) - top} x2={px(o.x2) - left} y2={px(o.y2) - top} stroke="transparent" strokeWidth={Math.max(14, px(o.strokeWidth))} style={{ pointerEvents: interactive ? 'stroke' : 'none' }} />
            <line x1={px(o.x1) - left} y1={px(o.y1) - top} x2={px(o.x2) - left} y2={px(o.y2) - top} stroke={o.stroke} strokeWidth={px(o.strokeWidth)} strokeLinecap="round" />
            {head.map((h2, i) => (
              <line key={i} x1={px(o.x2) - left} y1={px(o.y2) - top} x2={h2.split(',')[0]} y2={h2.split(',')[1]} stroke={o.stroke} strokeWidth={px(o.strokeWidth)} strokeLinecap="round" />
            ))}
          </>
        )
      } else {
        const pts = o.points.map(([x, y]) => P(x, y)).join(' ')
        inner = (
          <>
            <polyline points={pts} fill="none" stroke="transparent" strokeWidth={Math.max(14, px(o.strokeWidth))} strokeLinejoin="round" style={{ pointerEvents: interactive ? 'stroke' : 'none' }} />
            <polyline points={pts} fill="none" stroke={o.stroke} strokeWidth={px(o.strokeWidth)} strokeLinecap="round" strokeLinejoin="round" />
            {o.points.length === 1 && <circle cx={px(o.points[0][0]) - left} cy={px(o.points[0][1]) - top} r={px(o.strokeWidth) / 2} fill={o.stroke} />}
          </>
        )
      }
      return (
        <div key={o.id || 'draft'} {...common} style={{ ...common.style, left, top, width: w, height: h, pointerEvents: 'none', outline: 'none' }}>
          <svg width={w} height={h} style={{ overflow: 'visible', position: 'absolute', inset: 0 }} onPointerDown={down}>
            {selected && <rect x={pad - 3} y={pad - 3} width={px(bb.w) + 6} height={px(bb.h) + 6} fill="none" stroke="#3b82f6" strokeWidth={1.5} strokeDasharray="4 3" />}
            {inner}
          </svg>
          {selected && o.type === 'line' && (
            <>
              <span className="handle pt" style={{ left: px(o.x1) - left - 5, top: px(o.y1) - top - 5, pointerEvents: 'auto' }} onPointerDown={(e) => startDrag(e, o, 'p1')} />
              <span className="handle pt" style={{ left: px(o.x2) - left - 5, top: px(o.y2) - top - 5, pointerEvents: 'auto' }} onPointerDown={(e) => startDrag(e, o, 'p2')} />
            </>
          )}
          {selected && (
            <button className="obj-del" style={{ pointerEvents: 'auto', top: 0, right: 0 }} onPointerDown={(e) => e.stopPropagation()} onClick={() => removeObj(o.id)} aria-label="Delete object">
              <X size={14} />
            </button>
          )}
        </div>
      )
    }

    const box = { left: px(o.x), top: px(o.y), width: px(o.w), height: px(o.h) }
    if (o.type === 'image')
      return (
        <div key={o.id} {...common} style={{ ...common.style, ...box }}>
          <img src={o.dataUrl} alt="" draggable={false} style={{ width: '100%', height: '100%', display: 'block', pointerEvents: 'none' }} />
          {corners}
          {delBtn}
        </div>
      )
    const shapeStyle =
      o.type === 'highlight'
        ? { background: o.color || style.hl, mixBlendMode: 'multiply' }
        : o.type === 'whiteout'
          ? { background: '#fff', boxShadow: selected || isDraft ? 'inset 0 0 0 1px #bbb' : 'none' }
          : { border: o.stroke ? `${px(o.strokeWidth)}px solid ${o.stroke}` : '1px dashed #999', background: o.fill || 'transparent', borderRadius: o.type === 'ellipse' ? '50%' : 0, boxSizing: 'border-box' }
    return (
      <div key={o.id || 'draft'} {...common} style={{ ...common.style, ...box, ...shapeStyle, opacity: o.type === 'highlight' ? (o.opacity ?? 0.4) : op }}>
        {corners}
        {delBtn}
      </div>
    )
  }

  return (
    <>
      <FileBar file={doc.file} pages={doc.numPages} onRemove={reset} />

      <div className="editor-toolbar" role="toolbar" aria-label="Editing tools">
        {toolDefs.map((t) => (
          <button key={t.id} className={`tool-btn ${tool === t.id ? 'on' : ''}`} onClick={() => { setTool(t.id); if (t.id !== 'select') setSelId(null) }} title={t.label}>
            <t.icon size={17} /> {t.label}
          </button>
        ))}
        {mode === 'sign' ? (
          <>
            <span className="tb-sep" />
            <button className="tool-btn" onClick={() => setPad('signature')}>
              <Signature size={17} /> Signature
            </button>
            <button className="tool-btn" onClick={() => setPad('initials')}>
              <PenLine size={17} /> Initials
            </button>
            <button className="tool-btn" onClick={addDate}>
              <Calendar size={17} /> Date
            </button>
          </>
        ) : null}
        <button className="tool-btn" onClick={() => imageInputRef.current?.click()}>
          <ImagePlus size={17} /> Image
        </button>
        <input ref={imageInputRef} type="file" accept="image/*" hidden onChange={(e) => { onImageFile([...e.target.files]); e.target.value = '' }} />
        <span className="tb-sep" />
        <button className="icon-btn" onClick={H.undo} disabled={!H.canUndo} title="Undo (Ctrl+Z)" aria-label="Undo">
          <Undo2 size={18} />
        </button>
        <button className="icon-btn" onClick={H.redo} disabled={!H.canRedo} title="Redo (Ctrl+Y)" aria-label="Redo">
          <Redo2 size={18} />
        </button>
        <span className="tb-sep" />
        <button className="icon-btn" onClick={() => setZoomMul((z) => clamp(z - 0.15, 0.4, 2.5))} aria-label="Zoom out">
          <Minus size={18} />
        </button>
        <button className="tool-btn" onClick={() => setZoomMul(1)} title="Reset zoom" style={{ minWidth: 56, justifyContent: 'center' }}>
          {Math.round(s * 100)}%
        </button>
        <button className="icon-btn" onClick={() => setZoomMul((z) => clamp(z + 0.15, 0.4, 2.5))} aria-label="Zoom in">
          <Plus size={18} />
        </button>
        <span style={{ flex: 1 }} />
        <Button icon={Download} onClick={save} loading={task.busy}>
          {mode === 'sign' ? 'Apply & save' : 'Save PDF'}
        </Button>
      </div>
      <TaskStatus task={task} />

      <div className="editor">
        <div className="pages-rail" aria-label="Pages">
          {Array.from({ length: doc.numPages }, (_, i) => i + 1).map((p) => {
            const count = objs.filter((o) => o.page === p).length
            return (
              <button key={p} className={`rail-item ${p === page ? 'on' : ''}`} onClick={() => { setPage(p); setSelId(null) }} aria-label={`Page ${p}`}>
                <PdfThumb pdf={doc.pdf} pageNumber={p} boxW={84} boxH={112} />
                <span>
                  {p}
                  {count ? ` · ${count}` : ''}
                </span>
              </button>
            )
          })}
        </div>

        <div className="editor-stage" ref={stageRef}>
          {pageSize && (
            <div ref={surfaceRef} className="page-surface" style={{ width: px(pageSize.width), height: px(pageSize.height) }}>
              <canvas ref={canvasRef} />
              <div className={`overlay tool-${tool}`} onMouseDown={(e) => tool !== 'select' && e.preventDefault()} onPointerDown={onOverlayDown} onPointerMove={onOverlayMove} onPointerUp={onOverlayUp} onPointerCancel={onOverlayUp}>
                {pageObjs.map((o) => renderObj(o))}
                {draft && renderObj(draft, true)}
              </div>
            </div>
          )}
        </div>

        <aside className="props">
          <Panel title={sel ? 'Selected object' : kind ? 'Tool options' : 'Properties'}>
            {!kind && (
              <p className="muted small">
                {mode === 'sign'
                  ? 'Create a signature, then drag it to the right place and resize it with the corner handles. Double-click text to edit it.'
                  : 'Pick a tool above, then click or drag on the page. Click an object to move, resize or style it. Double-click text to edit it.'}
              </p>
            )}
            {(kind === 'text') && (
              <>
                <Field label="Font">
                  <select value={cur.family} onChange={(e) => setProp({ family: e.target.value })}>
                    {Object.entries(FONT_FAMILIES).map(([k, f]) => (
                      <option key={k} value={k}>
                        {f.label}
                      </option>
                    ))}
                  </select>
                </Field>
                <Range label="Size" value={cur.fontSize} onChange={(v) => setProp({ fontSize: v })} min={6} max={96} format={(v) => `${v} pt`} />
                <div className="row">
                  <Toggle checked={!!cur.bold} onChange={(v) => setProp({ bold: v })} label="Bold" />
                  <Toggle checked={!!cur.italic} onChange={(v) => setProp({ italic: v })} label="Italic" />
                </div>
                <Field label="Colour">
                  <ColorPicker value={cur.color} onChange={(c) => setProp({ color: c })} />
                </Field>
              </>
            )}
            {(kind === 'rect' || kind === 'ellipse') && (
              <>
                <Field label="Outline">
                  <ColorPicker value={cur.stroke} onChange={(c) => setProp({ stroke: c })} allowNone />
                </Field>
                <Range label="Outline width" value={cur.strokeWidth} onChange={(v) => setProp({ strokeWidth: v })} min={1} max={16} format={(v) => `${v} pt`} />
                <Field label="Fill">
                  <ColorPicker value={cur.fill} onChange={(c) => setProp({ fill: c })} allowNone />
                </Field>
                <Range label="Opacity" value={Math.round((cur.opacity ?? 1) * 100)} onChange={(v) => setProp({ opacity: v / 100 })} min={10} max={100} format={(v) => `${v}%`} />
              </>
            )}
            {(kind === 'line' || kind === 'pen') && (
              <>
                <Field label="Colour">
                  <ColorPicker value={cur.stroke} onChange={(c) => setProp({ stroke: c })} />
                </Field>
                <Range label="Thickness" value={cur.strokeWidth} onChange={(v) => setProp({ strokeWidth: v })} min={1} max={16} format={(v) => `${v} pt`} />
                {kind === 'line' && <Toggle checked={!!cur.arrow} onChange={(v) => setProp({ arrow: v })} label="Arrow head" />}
              </>
            )}
            {kind === 'highlight' && (
              <>
                <Field label="Colour">
                  <ColorPicker value={sel ? sel.color : style.hl} onChange={(c) => setProp({ color: c })} />
                </Field>
                <p className="muted small">Drag over text to highlight it.</p>
              </>
            )}
            {kind === 'whiteout' && <p className="muted small">Drag a box to cover content with white — handy for hiding text before typing a correction on top. The covered content is not removed from the file.</p>}
            {kind === 'image' && <Range label="Opacity" value={Math.round((cur.opacity ?? 1) * 100)} onChange={(v) => setProp({ opacity: v / 100 })} min={10} max={100} format={(v) => `${v}%`} />}
            {sel && (
              <div className="row">
                <Button variant="secondary" size="sm" icon={Copy} onClick={() => { const c = translate({ ...sel, id: uid() }, 12, 12); H.set((l) => [...l, c]); setSelId(c.id) }}>
                  Duplicate
                </Button>
                <Button variant="danger" size="sm" icon={Trash2} onClick={() => removeObj(sel.id)}>
                  Delete
                </Button>
              </div>
            )}
          </Panel>
        </aside>
      </div>

      {pad && (
        <SignaturePad
          title={pad === 'initials' ? 'Create your initials' : 'Create your signature'}
          onClose={() => setPad(null)}
          onDone={async (url) => {
            setPad(null)
            await addImageObj(url, pad === 'initials' ? 90 : 190)
          }}
        />
      )}
    </>
  )
}
