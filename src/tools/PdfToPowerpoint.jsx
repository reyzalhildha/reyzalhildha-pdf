import { useState } from 'react'
import PptxGenJS from 'pptxgenjs'
import { Presentation } from 'lucide-react'
import Dropzone from '../components/Dropzone'
import FileBar from '../components/FileBar'
import Result from '../components/Result'
import { Button, Notice, Panel, Segmented, TaskStatus } from '../components/ui'
import { usePdfDoc, useTask } from '../lib/hooks'
import { extractTextItems, getPageSize, groupLines, renderPage } from '../lib/pdfjs'
import { baseName, canvasToBlob, readDataUrl } from '../lib/util'

export default function PdfToPowerpoint() {
  const doc = usePdfDoc()
  const task = useTask()
  const [mode, setMode] = useState('image')
  const [result, setResult] = useState(null)

  const convert = () =>
    task.run(async ({ progress }) => {
      const pptx = new PptxGenJS()
      const first = await getPageSize(doc.pdf, 1)
      const W = first.width / 72
      const H = first.height / 72
      pptx.defineLayout({ name: 'PDFPAGE', width: W, height: H })
      pptx.layout = 'PDFPAGE'
      pptx.title = baseName(doc.file.name)
      pptx.author = 'PDF Studio'

      for (let p = 1; p <= doc.numPages; p++) {
        progress((p - 1) / doc.numPages, `Converting page ${p} of ${doc.numPages}`)
        const slide = pptx.addSlide()
        const size = await getPageSize(doc.pdf, p)
        // contain the page inside the slide layout
        const k = Math.min(first.width / size.width, first.height / size.height)
        const ox = (first.width - size.width * k) / 2
        const oy = (first.height - size.height * k) / 2
        if (mode === 'image') {
          const canvas = await renderPage(doc.pdf, p, { width: Math.min(2000, Math.round(size.width * 2.5)) })
          const data = await readDataUrl(await canvasToBlob(canvas, 'image/jpeg', 0.88))
          slide.addImage({ data, x: ox / 72, y: oy / 72, w: (size.width * k) / 72, h: (size.height * k) / 72 })
          canvas.width = canvas.height = 0
        } else {
          const { items } = await extractTextItems(doc.pdf, p)
          for (const line of groupLines(items)) {
            for (const s of line.segments) {
              const w = (s.end - s.x) * 1.18 + 6
              slide.addText(s.text, {
                x: (ox + s.x * k) / 72,
                y: (oy + line.top * k) / 72,
                w: (w * k) / 72,
                h: (s.fontSize * 1.3 * k) / 72,
                fontSize: Math.max(4, s.fontSize * k),
                fontFace: s.mono ? 'Courier New' : s.serif ? 'Times New Roman' : 'Arial',
                bold: s.bold,
                italic: s.italic,
                color: '000000',
                margin: 0,
                valign: 'top',
                wrap: false,
                fit: 'none',
              })
            }
          }
        }
      }
      progress(null, 'Building presentation…')
      const out = await pptx.write({ outputType: 'blob' })
      const blob = new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' })
      setResult([{ name: `${baseName(doc.file.name)}.pptx`, blob, note: `${doc.numPages} slides` }])
    })

  if (!doc.file || !doc.pdf)
    return (
      <>
        <Dropzone accept=".pdf,application/pdf" onFiles={(f) => doc.load(f[0])} title="Drop the PDF you want to turn into slides" label="Select PDF file" disabled={doc.loading} />
        {doc.loading && <TaskStatus task={{ busy: true, progress: null, message: 'Opening PDF…' }} />}
        {doc.error && <Notice kind="error">{doc.error}</Notice>}
      </>
    )
  const reset = () => {
    setResult(null)
    doc.clear()
  }
  if (result) return <Result title="Presentation ready" files={result} onReset={reset} resetLabel="Convert another PDF" />

  return (
    <>
      <FileBar file={doc.file} pages={doc.numPages} onRemove={reset} />
      <Panel title="Conversion mode">
        <Segmented
          value={mode}
          onChange={setMode}
          options={[
            { value: 'image', label: 'Exact look (slide images)' },
            { value: 'text', label: 'Editable text boxes' },
          ]}
        />
        <p className="muted small">
          {mode === 'image'
            ? 'Each page becomes one full-slide picture, so the slide looks exactly like the PDF page.'
            : 'Text is rebuilt as editable text boxes in their original positions. Pictures, lines and backgrounds are not carried over.'}
        </p>
        <TaskStatus task={task} />
        <div>
          <Button size="lg" icon={Presentation} onClick={convert} loading={task.busy}>
            Convert to PowerPoint
          </Button>
        </div>
      </Panel>
    </>
  )
}
