import { useEffect, useMemo, useRef, useState } from 'react'
import { PDFDocument } from 'pdf-lib'
import { ChevronLeft, ChevronRight, ImagePlus, Stamp } from 'lucide-react'
import Dropzone from '../components/Dropzone'
import FileBar from '../components/FileBar'
import Result from '../components/Result'
import { Button, Field, Notice, Panel, Range, Segmented, TaskStatus, Toggle } from '../components/ui'
import { usePdfDoc, useTask } from '../lib/hooks'
import { getPageSize, renderPage } from '../lib/pdfjs'
import { drawImageCentered, pageBox, viewSize } from '../lib/pdfgeom'
import { imageFileToCanvas, makeTextStamp, placements, POSITIONS, stampToPng } from '../lib/stamp'
import { baseName, parsePageRanges, pdfBlob } from '../lib/util'

const FONTS = [
  { value: 'Helvetica, Arial, sans-serif', label: 'Sans-serif' },
  { value: '"Times New Roman", Times, serif', label: 'Serif' },
  { value: '"Courier New", Courier, monospace', label: 'Monospace' },
  { value: 'Georgia, serif', label: 'Georgia' },
  { value: '"Brush Script MT", "Segoe Script", cursive', label: 'Script' },
]

export default function Watermark() {
  const doc = usePdfDoc()
  const task = useTask()
  const [result, setResult] = useState(null)
  const [kind, setKind] = useState('text')
  const [text, setText] = useState('CONFIDENTIAL')
  const [font, setFont] = useState(FONTS[0].value)
  const [color, setColor] = useState('#c0392b')
  const [bold, setBold] = useState(true)
  const [italic, setItalic] = useState(false)
  const [imgCanvas, setImgCanvas] = useState(null)
  const [imgName, setImgName] = useState('')
  const [size, setSize] = useState(55)
  const [opacity, setOpacity] = useState(30)
  const [angle, setAngle] = useState(45)
  const [position, setPosition] = useState('center')
  const [tile, setTile] = useState(false)
  const [pages, setPages] = useState('')
  const [pageNo, setPageNo] = useState(1)
  const [pageSize, setPageSize] = useState(null)
  const baseRef = useRef(null)
  const overlayRef = useRef(null)

  const stamp = useMemo(() => {
    if (kind === 'image') return imgCanvas
    return text.trim() ? makeTextStamp({ text, color, fontFamily: font, bold, italic }) : null
  }, [kind, imgCanvas, text, color, font, bold, italic])

  // render the preview page
  useEffect(() => {
    if (!doc.pdf) return
    let dead = false
    ;(async () => {
      const sz = await getPageSize(doc.pdf, pageNo)
      const c = await renderPage(doc.pdf, pageNo, { width: 640 })
      if (dead || !baseRef.current) return
      baseRef.current.width = c.width
      baseRef.current.height = c.height
      baseRef.current.getContext('2d').drawImage(c, 0, 0)
      setPageSize({ w: sz.width, h: sz.height, cw: c.width, ch: c.height })
    })()
    return () => {
      dead = true
    }
  }, [doc.pdf, pageNo])

  // draw the stamp overlay
  useEffect(() => {
    const o = overlayRef.current
    if (!o || !pageSize) return
    o.width = pageSize.cw
    o.height = pageSize.ch
    const ctx = o.getContext('2d')
    ctx.clearRect(0, 0, o.width, o.height)
    if (!stamp) return
    const k = o.width / pageSize.w
    const sw = (pageSize.w * size) / 100
    const sh = (sw * stamp.height) / stamp.width
    ctx.globalAlpha = opacity / 100
    for (const { cx, cy } of placements(pageSize.w, pageSize.h, sw, sh, { position, tile, angle })) {
      ctx.save()
      ctx.translate(cx * k, cy * k)
      ctx.rotate((-angle * Math.PI) / 180)
      ctx.drawImage(stamp, (-sw / 2) * k, (-sh / 2) * k, sw * k, sh * k)
      ctx.restore()
    }
  }, [stamp, pageSize, size, opacity, angle, position, tile])

  const onImage = async (files) => {
    setImgCanvas(await imageFileToCanvas(files[0]))
    setImgName(files[0].name)
  }

  const apply = () =>
    task.run(async ({ progress }) => {
      if (!stamp) throw new Error(kind === 'text' ? 'Enter the watermark text.' : 'Choose a watermark image.')
      const targets = pages.trim() ? new Set(parsePageRanges(pages, doc.numPages).flat()) : null
      const pdf = await PDFDocument.load(doc.bytes)
      const img = await pdf.embedPng(await stampToPng(stamp))
      const list = pdf.getPages()
      for (let i = 0; i < list.length; i++) {
        if (targets && !targets.has(i + 1)) continue
        const page = list[i]
        const vs = viewSize(pageBox(page))
        const sw = (vs.w * size) / 100
        const sh = (sw * stamp.height) / stamp.width
        for (const { cx, cy } of placements(vs.w, vs.h, sw, sh, { position, tile, angle })) {
          drawImageCentered(page, img, { cx, cy, w: sw, h: sh, angle, opacity: opacity / 100 })
        }
        progress((i + 1) / list.length, `Stamping page ${i + 1}`)
      }
      const bytes = await pdf.save()
      setResult([{ name: `${baseName(doc.file.name)}_watermarked.pdf`, blob: pdfBlob(bytes) }])
    })

  if (!doc.file || !doc.pdf)
    return (
      <>
        <Dropzone accept=".pdf,application/pdf" onFiles={(f) => doc.load(f[0])} title="Drop the PDF you want to watermark" label="Select PDF file" disabled={doc.loading} />
        {doc.loading && <TaskStatus task={{ busy: true, progress: null, message: 'Opening PDF…' }} />}
        {doc.error && <Notice kind="error">{doc.error}</Notice>}
      </>
    )

  const reset = () => {
    setResult(null)
    doc.clear()
    setPageNo(1)
  }
  if (result) return <Result title="Watermark added" files={result} onReset={() => setResult(null)} resetLabel="Adjust watermark" />

  return (
    <>
      <FileBar file={doc.file} pages={doc.numPages} onRemove={reset} />
      <div className="workspace">
        <div className="stack">
          <div className="preview-stage">
            <div style={{ position: 'relative', maxWidth: '100%', lineHeight: 0 }}>
              <canvas ref={baseRef} />
              <canvas ref={overlayRef} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', boxShadow: 'none', background: 'transparent', pointerEvents: 'none' }} />
            </div>
          </div>
          <div className="preview-nav">
            <button className="icon-btn" disabled={pageNo <= 1} onClick={() => setPageNo((p) => p - 1)} aria-label="Previous page">
              <ChevronLeft size={18} />
            </button>
            Preview · page {pageNo} of {doc.numPages}
            <button className="icon-btn" disabled={pageNo >= doc.numPages} onClick={() => setPageNo((p) => p + 1)} aria-label="Next page">
              <ChevronRight size={18} />
            </button>
          </div>
        </div>

        <aside>
          <Panel title="Watermark">
            <Segmented value={kind} onChange={setKind} options={[{ value: 'text', label: 'Text' }, { value: 'image', label: 'Image' }]} />
            {kind === 'text' ? (
              <>
                <Field label="Text">
                  <textarea rows={2} value={text} onChange={(e) => setText(e.target.value)} style={{ minHeight: 60, fontFamily: 'var(--font)' }} />
                </Field>
                <div className="grid-2">
                  <Field label="Font">
                    <select value={font} onChange={(e) => setFont(e.target.value)}>
                      {FONTS.map((f) => (
                        <option key={f.label} value={f.value}>
                          {f.label}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Color">
                    <input type="color" value={color} onChange={(e) => setColor(e.target.value)} />
                  </Field>
                </div>
                <div className="row">
                  <Toggle checked={bold} onChange={setBold} label="Bold" />
                  <Toggle checked={italic} onChange={setItalic} label="Italic" />
                </div>
              </>
            ) : (
              <div className="stack">
                <Dropzone compact accept="image/png,image/jpeg,image/webp,image/gif" onFiles={onImage} label={imgName ? 'Change image' : 'Choose image'} />
                {imgName && <p className="muted small">{imgName}</p>}
                {!imgName && (
                  <p className="muted small">
                    <ImagePlus size={14} style={{ verticalAlign: '-2px' }} /> PNG with a transparent background works best.
                  </p>
                )}
              </div>
            )}
            <hr className="sep" />
            <Range label="Size (% of page width)" value={size} onChange={setSize} min={5} max={100} format={(v) => `${v}%`} />
            <Range label="Opacity" value={opacity} onChange={setOpacity} min={5} max={100} format={(v) => `${v}%`} />
            <Range label="Rotation" value={angle} onChange={setAngle} min={-180} max={180} step={5} format={(v) => `${v}°`} />
            <Toggle checked={tile} onChange={setTile} label="Repeat across the page" />
            {!tile && (
              <Field label="Position">
                <div className="pos-grid">
                  {POSITIONS.flat().map((p) => (
                    <button key={p} className={position === p ? 'on' : ''} onClick={() => setPosition(p)} aria-label={p} title={p.replace('-', ' ')} />
                  ))}
                </div>
              </Field>
            )}
            <Field label="Pages" hint="Leave empty for all pages, or e.g. 1-3, 5">
              <input type="text" value={pages} onChange={(e) => setPages(e.target.value)} placeholder="All pages" />
            </Field>
            <TaskStatus task={task} />
            <Button size="lg" icon={Stamp} onClick={apply} loading={task.busy} disabled={!stamp}>
              Add watermark
            </Button>
          </Panel>
        </aside>
      </div>
    </>
  )
}
