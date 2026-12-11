import { useState } from 'react'
import { PDFDocument, PDFName, PDFRawStream, PDFBool } from 'pdf-lib'
import { Minimize2 } from 'lucide-react'
import Dropzone from '../components/Dropzone'
import FileBar from '../components/FileBar'
import Result from '../components/Result'
import { Button, Notice, Panel, TaskStatus } from '../components/ui'
import { usePdfDoc, useTask } from '../lib/hooks'
import { optimizePdf } from '../lib/qpdf'
import { getPageSize, renderPage } from '../lib/pdfjs'
import { baseName, canvasToBytes, formatBytes, pdfBlob } from '../lib/util'

const LEVELS = [
  { id: 'light', title: 'Light', badge: 'Lossless', text: 'Repacks and recompresses the PDF structure. No visible change at all — best for text documents.' },
  { id: 'recommended', title: 'Recommended', badge: 'Best balance', text: 'Recompresses photos inside the PDF (text and vectors stay sharp). Great for scans and image-heavy files.' },
  { id: 'extreme', title: 'Extreme', badge: 'Smallest', text: 'Rebuilds every page as a compressed image. Biggest savings, but text is no longer selectable or searchable.' },
]

const N = PDFName.of
const SUBTYPE = N('Subtype')
const IMAGE = N('Image')
const FILTER = N('Filter')

function jpegInfo(b) {
  // returns { w, h, comps } from the first SOF marker
  if (b[0] !== 0xff || b[1] !== 0xd8) return null
  let i = 2
  while (i < b.length - 9) {
    if (b[i] !== 0xff) {
      i++
      continue
    }
    const m = b[i + 1]
    if (m === 0xff) {
      i++
      continue
    }
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
      return { h: (b[i + 5] << 8) | b[i + 6], w: (b[i + 7] << 8) | b[i + 8], comps: b[i + 9] }
    }
    i += 2 + ((b[i + 2] << 8) | b[i + 3])
  }
  return null
}

async function recompressImages(bytes, { quality, maxDim }, progress) {
  const doc = await PDFDocument.load(bytes, { updateMetadata: false })
  const ctx = doc.context
  const jobs = []
  for (const [ref, obj] of ctx.enumerateIndirectObjects()) {
    if (!(obj instanceof PDFRawStream)) continue
    const d = obj.dict
    if (d.get(SUBTYPE) !== IMAGE) continue
    let f = d.get(FILTER)
    if (f && f.asArray) f = f.size() === 1 ? f.get(0) : null
    if (f !== N('DCTDecode')) continue
    if (d.has(N('Mask')) || d.has(N('Decode'))) continue
    const im = d.get(N('ImageMask'))
    if (im instanceof PDFBool && im.asBoolean()) continue
    jobs.push({ ref, obj })
  }
  let replaced = 0
  for (let i = 0; i < jobs.length; i++) {
    const { ref, obj } = jobs[i]
    progress?.((i + 1) / Math.max(1, jobs.length), `Optimizing image ${i + 1} of ${jobs.length}`)
    try {
      const info = jpegInfo(obj.contents)
      if (!info || info.comps === 4) continue // skip CMYK
      const bmp = await createImageBitmap(new Blob([obj.contents], { type: 'image/jpeg' }))
      const k = Math.min(1, maxDim / Math.max(bmp.width, bmp.height))
      const w = Math.max(1, Math.round(bmp.width * k))
      const h = Math.max(1, Math.round(bmp.height * k))
      const c = document.createElement('canvas')
      c.width = w
      c.height = h
      const g = c.getContext('2d')
      g.fillStyle = '#fff'
      g.fillRect(0, 0, w, h)
      g.drawImage(bmp, 0, 0, w, h)
      bmp.close?.()
      const out = await canvasToBytes(c, 'image/jpeg', quality)
      if (out.length >= obj.contents.length * 0.92) continue
      const nd = ctx.obj({
        Type: 'XObject',
        Subtype: 'Image',
        Width: w,
        Height: h,
        ColorSpace: 'DeviceRGB',
        BitsPerComponent: 8,
        Filter: 'DCTDecode',
        Length: out.length,
      })
      const sm = obj.dict.get(N('SMask'))
      if (sm) nd.set(N('SMask'), sm)
      ctx.assign(ref, PDFRawStream.of(nd, out))
      replaced++
    } catch (e) {
      console.warn('image skipped', e)
    }
  }
  return { bytes: await doc.save({ useObjectStreams: true }), replaced, total: jobs.length }
}

async function rasterize(pdf, { dpi, quality }, progress) {
  const out = await PDFDocument.create()
  for (let i = 1; i <= pdf.numPages; i++) {
    const size = await getPageSize(pdf, i)
    const canvas = await renderPage(pdf, i, { scale: dpi / 72 })
    const jpg = await out.embedJpg(await canvasToBytes(canvas, 'image/jpeg', quality))
    const page = out.addPage([size.width, size.height])
    page.drawImage(jpg, { x: 0, y: 0, width: size.width, height: size.height })
    canvas.width = canvas.height = 0
    progress(i / pdf.numPages, `Compressing page ${i} of ${pdf.numPages}`)
  }
  return out.save({ useObjectStreams: true })
}

export default function CompressPdf() {
  const doc = usePdfDoc()
  const task = useTask()
  const [level, setLevel] = useState('recommended')
  const [result, setResult] = useState(null)

  const compress = () =>
    task.run(async ({ progress }) => {
      const original = doc.bytes
      let bytes
      let note = ''
      if (level === 'light') {
        progress(null, 'Optimizing structure…')
        try {
          bytes = await optimizePdf(original)
        } catch (e) {
          console.warn('qpdf failed, falling back to pdf-lib', e)
          const d = await PDFDocument.load(original)
          bytes = await d.save({ useObjectStreams: true })
        }
      } else if (level === 'recommended') {
        const r = await recompressImages(original, { quality: 0.6, maxDim: 1700 }, progress)
        bytes = r.bytes
        note = r.total ? `${r.replaced} of ${r.total} images recompressed` : 'No JPEG images found — only structure was optimized'
        progress(null, 'Final optimization…')
        try {
          const o = await optimizePdf(bytes)
          if (o.length < bytes.length) bytes = o
        } catch {
          /* keep pdf-lib output */
        }
      } else {
        bytes = await rasterize(doc.pdf, { dpi: 100, quality: 0.5 }, progress)
        note = 'Pages converted to images'
      }
      const smaller = bytes.length < original.length
      const finalBytes = smaller ? bytes : original
      setResult({
        files: [{ name: `${baseName(doc.file.name)}_compressed.pdf`, blob: pdfBlob(finalBytes) }],
        before: original.length,
        after: finalBytes.length,
        smaller,
        note,
      })
    })

  if (!doc.file || !doc.pdf)
    return (
      <>
        <Dropzone accept=".pdf,application/pdf" onFiles={(f) => doc.load(f[0])} title="Drop the PDF you want to compress" label="Select PDF file" disabled={doc.loading} />
        {doc.loading && <TaskStatus task={{ busy: true, progress: null, message: 'Opening PDF…' }} />}
        {doc.error && <Notice kind="error">{doc.error}</Notice>}
      </>
    )

  const reset = () => {
    setResult(null)
    doc.clear()
  }

  if (result) {
    const saved = result.before - result.after
    const pct = Math.round((saved / result.before) * 100)
    return (
      <>
        {!result.smaller && <Notice kind="info">This PDF is already well optimized — this level couldn’t make it smaller, so your original is returned unchanged. Try a stronger level.</Notice>}
        <Result
          title={result.smaller ? `Reduced by ${pct}%` : 'Already optimized'}
          files={result.files}
          stats={[
            { label: 'Before', value: formatBytes(result.before) },
            { label: 'After', value: formatBytes(result.after) },
            { label: 'Saved', value: result.smaller ? `${formatBytes(saved)} (${pct}%)` : '0 B' },
          ]}
          onReset={() => setResult(null)}
          resetLabel="Try another level"
        >
          {result.note && <p className="muted small">{result.note}</p>}
        </Result>
      </>
    )
  }

  return (
    <>
      <FileBar file={doc.file} pages={doc.numPages} onRemove={reset} />
      <Panel title="Compression level">
        <div className="grid-3">
          {LEVELS.map((l) => (
            <button
              key={l.id}
              type="button"
              onClick={() => setLevel(l.id)}
              className={`page-card ${level === l.id ? 'selected' : ''}`}
              style={{ textAlign: 'left', justifyItems: 'start', cursor: 'pointer', color: 'inherit', font: 'inherit', gap: 6, padding: 18 }}
              aria-pressed={level === l.id}
            >
              <span className="badge" style={{ position: 'static' }}>
                {l.badge}
              </span>
              <b style={{ fontFamily: 'var(--display)', fontSize: '1.2rem', fontWeight: 500 }}>{l.title}</b>
              <span className="muted small">{l.text}</span>
            </button>
          ))}
        </div>
        <TaskStatus task={task} />
        <div>
          <Button size="lg" icon={Minimize2} onClick={compress} loading={task.busy}>
            Compress PDF
          </Button>
        </div>
      </Panel>
    </>
  )
}
