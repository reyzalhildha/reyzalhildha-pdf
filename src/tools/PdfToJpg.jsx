import { useState } from 'react'
import { ImageDown } from 'lucide-react'
import Dropzone from '../components/Dropzone'
import FileBar from '../components/FileBar'
import ImageGallery from '../components/ImageGallery'
import Result from '../components/Result'
import { Button, Field, Notice, Panel, Range, Segmented, TaskStatus } from '../components/ui'
import { usePdfDoc, useTask } from '../lib/hooks'
import { renderPage } from '../lib/pdfjs'
import { baseName, canvasToBlob, parsePageRanges } from '../lib/util'

export default function PdfToJpg() {
  const doc = usePdfDoc()
  const task = useTask()
  const [format, setFormat] = useState('jpg')
  const [dpi, setDpi] = useState(150)
  const [quality, setQuality] = useState(90)
  const [pages, setPages] = useState('')
  const [result, setResult] = useState(null)

  const convert = () =>
    task.run(async ({ progress }) => {
      const list = pages.trim() ? parsePageRanges(pages, doc.numPages).flat() : Array.from({ length: doc.numPages }, (_, i) => i + 1)
      const base = baseName(doc.file.name)
      const pad = String(doc.numPages).length
      const files = []
      for (let i = 0; i < list.length; i++) {
        const p = list[i]
        const page = await doc.pdf.getPage(p)
        const v = page.getViewport({ scale: 1 })
        const scale = Math.min(dpi / 72, 8000 / Math.max(v.width, v.height))
        const canvas = await renderPage(doc.pdf, p, { scale })
        const blob = await canvasToBlob(canvas, format === 'png' ? 'image/png' : 'image/jpeg', quality / 100)
        files.push({ name: `${base}_page-${String(p).padStart(pad, '0')}.${format}`, blob, note: `${canvas.width}×${canvas.height}px` })
        canvas.width = canvas.height = 0
        progress((i + 1) / list.length, `Converting page ${p}`)
      }
      setResult(files)
    })

  if (!doc.file || !doc.pdf)
    return (
      <>
        <Dropzone accept=".pdf,application/pdf" onFiles={(f) => doc.load(f[0])} title="Drop the PDF you want to convert" label="Select PDF file" disabled={doc.loading} />
        {doc.loading && <TaskStatus task={{ busy: true, progress: null, message: 'Opening PDF…' }} />}
        {doc.error && <Notice kind="error">{doc.error}</Notice>}
      </>
    )

  const reset = () => {
    setResult(null)
    doc.clear()
  }

  if (result)
    return (
      <Result title={`${result.length} image${result.length > 1 ? 's' : ''} ready`} files={result} zipName={`${baseName(doc.file.name)}_images.zip`} onReset={() => setResult(null)} resetLabel="Convert again">
        <ImageGallery files={result} />
      </Result>
    )

  return (
    <>
      <FileBar file={doc.file} pages={doc.numPages} onRemove={reset} />
      <Panel title="Image settings">
        <div className="grid-2">
          <Field label="Format">
            <Segmented value={format} onChange={setFormat} options={[{ value: 'jpg', label: 'JPG' }, { value: 'png', label: 'PNG (lossless)' }]} />
          </Field>
          <Field label="Resolution">
            <Segmented
              value={dpi}
              onChange={setDpi}
              options={[
                { value: 72, label: 'Low · 72 dpi' },
                { value: 150, label: 'Good · 150 dpi' },
                { value: 300, label: 'High · 300 dpi' },
              ]}
            />
          </Field>
        </div>
        {format === 'jpg' && <Range label="JPG quality" value={quality} onChange={setQuality} min={40} max={100} format={(v) => `${v}%`} />}
        <Field label="Pages" hint="Leave empty to convert every page, or enter e.g. 1-3, 7">
          <input type="text" value={pages} onChange={(e) => setPages(e.target.value)} placeholder={`All ${doc.numPages} pages`} />
        </Field>
        <TaskStatus task={task} />
        <div>
          <Button size="lg" icon={ImageDown} onClick={convert} loading={task.busy}>
            Convert to {format.toUpperCase()}
          </Button>
        </div>
      </Panel>
    </>
  )
}
