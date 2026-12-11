import { useEffect, useRef, useState } from 'react'
import { Eraser, PenLine, Trash2, Type, Upload, X } from 'lucide-react'
import { Button, Segmented } from './ui'
import { imageFileToCanvas, makeTextStamp } from '../lib/stamp'

const INKS = ['#111111', '#1d3a8a', '#0b6b3a', '#a11d2b']
const SCRIPT_FONTS = [
  '"Segoe Script", "Brush Script MT", "Snell Roundhand", cursive',
  '"Lucida Handwriting", "Apple Chancery", cursive',
  '"Ink Free", "Comic Sans MS", cursive',
]
const STORE = 'pdfstudio.signatures.v1'

export const loadSaved = () => {
  try {
    return JSON.parse(localStorage.getItem(STORE) || '[]')
  } catch {
    return []
  }
}
export const saveSaved = (list) => {
  try {
    localStorage.setItem(STORE, JSON.stringify(list.slice(0, 6)))
  } catch {
    /* storage full or unavailable */
  }
}

/** Trim transparent borders so the signature hugs its ink. */
function trim(canvas) {
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  const { width: w, height: h } = canvas
  const d = ctx.getImageData(0, 0, w, h).data
  let x0 = w
  let y0 = h
  let x1 = 0
  let y1 = 0
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (d[(y * w + x) * 4 + 3] > 8) {
        if (x < x0) x0 = x
        if (x > x1) x1 = x
        if (y < y0) y0 = y
        if (y > y1) y1 = y
      }
  if (x1 < x0) return null
  const pad = 6
  x0 = Math.max(0, x0 - pad)
  y0 = Math.max(0, y0 - pad)
  x1 = Math.min(w - 1, x1 + pad)
  y1 = Math.min(h - 1, y1 + pad)
  const out = document.createElement('canvas')
  out.width = x1 - x0 + 1
  out.height = y1 - y0 + 1
  out.getContext('2d').drawImage(canvas, x0, y0, out.width, out.height, 0, 0, out.width, out.height)
  return out
}

/** Modal to create a signature (draw / type / upload). Calls onDone(dataUrl). */
export default function SignaturePad({ title = 'Create your signature', onDone, onClose }) {
  const [tab, setTab] = useState('draw')
  const [ink, setInk] = useState(INKS[0])
  const [typed, setTyped] = useState('')
  const [fontIdx, setFontIdx] = useState(0)
  const [upload, setUpload] = useState(null)
  const [hasInk, setHasInk] = useState(false)
  const [saved, setSaved] = useState(loadSaved)
  const [remember, setRemember] = useState(true)
  const canvasRef = useRef(null)
  const drawing = useRef(false)
  const last = useRef(null)

  useEffect(() => {
    const c = canvasRef.current
    if (!c) return
    const r = c.getBoundingClientRect()
    c.width = r.width * 2
    c.height = r.height * 2
  }, [tab])

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const pos = (e) => {
    const c = canvasRef.current
    const r = c.getBoundingClientRect()
    return [((e.clientX - r.left) / r.width) * c.width, ((e.clientY - r.top) / r.height) * c.height]
  }
  const down = (e) => {
    e.preventDefault()
    canvasRef.current.setPointerCapture(e.pointerId)
    drawing.current = true
    last.current = pos(e)
    const ctx = canvasRef.current.getContext('2d')
    ctx.fillStyle = ink
    ctx.beginPath()
    ctx.arc(last.current[0], last.current[1], 2.5, 0, Math.PI * 2)
    ctx.fill()
    setHasInk(true)
  }
  const move = (e) => {
    if (!drawing.current) return
    const ctx = canvasRef.current.getContext('2d')
    const p = pos(e)
    ctx.strokeStyle = ink
    ctx.lineWidth = 5
    ctx.lineCap = ctx.lineJoin = 'round'
    ctx.beginPath()
    ctx.moveTo(...last.current)
    // quadratic smoothing through the midpoint
    const mid = [(last.current[0] + p[0]) / 2, (last.current[1] + p[1]) / 2]
    ctx.quadraticCurveTo(last.current[0], last.current[1], mid[0], mid[1])
    ctx.stroke()
    last.current = p
  }
  const up = () => (drawing.current = false)
  const clear = () => {
    const c = canvasRef.current
    c.getContext('2d').clearRect(0, 0, c.width, c.height)
    setHasInk(false)
  }

  const typedCanvas = () => makeTextStamp({ text: typed, color: ink, fontFamily: SCRIPT_FONTS[fontIdx], size: 120, italic: false })

  const finish = async () => {
    let canvas = null
    if (tab === 'draw') canvas = trim(canvasRef.current)
    else if (tab === 'type') canvas = typed.trim() ? trim(typedCanvas()) : null
    else if (upload) canvas = trim(upload)
    if (!canvas) return
    const url = canvas.toDataURL('image/png')
    if (remember) {
      const list = [url, ...saved.filter((s) => s !== url)].slice(0, 6)
      saveSaved(list)
    }
    onDone(url)
  }

  const ready = tab === 'draw' ? hasInk : tab === 'type' ? !!typed.trim() : !!upload

  return (
    <div className="modal-back" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={title}>
        <div className="row between">
          <h3>{title}</h3>
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>
        <Segmented
          value={tab}
          onChange={setTab}
          options={[
            { value: 'draw', label: 'Draw', icon: PenLine },
            { value: 'type', label: 'Type', icon: Type },
            { value: 'upload', label: 'Upload', icon: Upload },
          ]}
        />
        {tab === 'draw' && <canvas ref={canvasRef} className="sig-canvas" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} />}
        {tab === 'type' && (
          <>
            <input type="text" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Type your name" autoFocus maxLength={40} />
            <div className="sig-type" style={{ fontFamily: SCRIPT_FONTS[fontIdx], color: ink }}>
              {typed || <span style={{ opacity: 0.25 }}>Your signature</span>}
            </div>
            <div className="row">
              {SCRIPT_FONTS.map((f, i) => (
                <button key={i} className={`btn btn-sm ${fontIdx === i ? 'btn-primary' : 'btn-secondary'}`} style={{ fontFamily: f }} onClick={() => setFontIdx(i)}>
                  {typed || 'Signature'}
                </button>
              ))}
            </div>
          </>
        )}
        {tab === 'upload' && (
          <label className="dropzone" style={{ padding: 30 }}>
            <input
              type="file"
              hidden
              accept="image/*"
              onChange={async (e) => {
                const f = e.target.files?.[0]
                if (f) setUpload(await imageFileToCanvas(f))
              }}
            />
            {upload ? <img src={upload.toDataURL()} alt="Uploaded signature" style={{ maxHeight: 120, background: '#fff', borderRadius: 8, padding: 6 }} /> : <p>Choose an image of your signature (PNG with a transparent background works best)</p>}
            <span className="btn btn-secondary btn-md">{upload ? 'Choose another' : 'Choose image'}</span>
          </label>
        )}
        {tab !== 'upload' && (
          <div className="row between">
            <div className="swatches" role="radiogroup" aria-label="Ink colour">
              {INKS.map((c) => (
                <button key={c} className={`swatch ${ink === c ? 'on' : ''}`} style={{ background: c }} onClick={() => setInk(c)} aria-label={c} role="radio" aria-checked={ink === c} />
              ))}
            </div>
            {tab === 'draw' && (
              <Button variant="ghost" size="sm" icon={Eraser} onClick={clear}>
                Clear
              </Button>
            )}
          </div>
        )}
        {saved.length > 0 && (
          <div className="stack" style={{ gap: 8 }}>
            <div className="row between">
              <span className="field-label">Saved on this device</span>
              <button
                className="btn btn-ghost btn-sm"
                onClick={() => {
                  saveSaved([])
                  setSaved([])
                }}
              >
                <Trash2 size={14} /> Forget all
              </button>
            </div>
            <div className="sig-saved">
              {saved.map((s) => (
                <button key={s.slice(-40)} onClick={() => onDone(s)} aria-label="Use saved signature">
                  <img src={s} alt="Saved signature" />
                </button>
              ))}
            </div>
          </div>
        )}
        <label className="toggle">
          <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
          <span className="toggle-track" aria-hidden />
          <span className="toggle-text">
            Remember on this device
            <small>Stored only in your browser’s local storage</small>
          </span>
        </label>
        <div className="row" style={{ justifyContent: 'flex-end' }}>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={finish} disabled={!ready}>
            Use signature
          </Button>
        </div>
      </div>
    </div>
  )
}
