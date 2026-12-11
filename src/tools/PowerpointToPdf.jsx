import { useState } from 'react'
import { PDFDocument } from 'pdf-lib'
import { Presentation } from 'lucide-react'
import Dropzone from '../components/Dropzone'
import FileBar from '../components/FileBar'
import Result from '../components/Result'
import { Button, Notice, Panel, Range, TaskStatus } from '../components/ui'
import { useTask } from '../lib/hooks'
import { renderPptx } from '../lib/pptxRender'
import { baseName, canvasToBytes, extOf, pdfBlob } from '../lib/util'

export default function PowerpointToPdf() {
  const task = useTask()
  const [file, setFile] = useState(null)
  const [quality, setQuality] = useState(90)
  const [result, setResult] = useState(null)
  const [error, setError] = useState(null)

  const pick = (f) => {
    if (extOf(f.name) !== 'pptx') {
      setError('Only .pptx files are supported. Open older .ppt files in PowerPoint and “Save As” .pptx first.')
      return
    }
    setError(null)
    setFile(f)
  }

  const convert = () =>
    task.run(async ({ progress }) => {
      const { canvases, widthPt, heightPt } = await renderPptx(await file.arrayBuffer(), { width: 1600, onProgress: (p, m) => progress(p * 0.8, m) })
      if (!canvases.length) throw new Error('No slides were found in this presentation.')
      const pdf = await PDFDocument.create()
      for (let i = 0; i < canvases.length; i++) {
        const img = await pdf.embedJpg(await canvasToBytes(canvases[i], 'image/jpeg', quality / 100))
        const page = pdf.addPage([widthPt, heightPt])
        page.drawImage(img, { x: 0, y: 0, width: widthPt, height: heightPt })
        progress(0.8 + ((i + 1) / canvases.length) * 0.2, 'Building PDF…')
      }
      const bytes = await pdf.save()
      setResult([{ name: `${baseName(file.name)}.pdf`, blob: pdfBlob(bytes), note: `${canvases.length} slide${canvases.length > 1 ? 's' : ''}` }])
    })

  if (!file)
    return (
      <>
        <Dropzone accept=".pptx,application/vnd.openxmlformats-officedocument.presentationml.presentation" onFiles={(f) => pick(f[0])} title="Drop your PowerPoint file here" hint="PPTX files" label="Select PowerPoint file" icon={Presentation} />
        {error && <Notice kind="error">{error}</Notice>}
      </>
    )
  const reset = () => {
    setFile(null)
    setResult(null)
  }
  if (result)
    return (
      <Result title="PDF created" files={result} onReset={reset} resetLabel="Convert another file">
        <Notice>Slides are drawn from the presentation’s content in your browser. Charts, SmartArt, effects and some fonts may look different from PowerPoint — check the result before sharing.</Notice>
      </Result>
    )

  return (
    <>
      <FileBar file={file} icon={Presentation} onRemove={reset} />
      <Panel title="PDF settings">
        <Range label="Image quality" value={quality} onChange={setQuality} min={50} max={100} format={(v) => `${v}%`} />
        <p className="muted small">Each slide becomes one PDF page with the slide’s exact proportions.</p>
        <TaskStatus task={task} />
        <div>
          <Button size="lg" icon={Presentation} onClick={convert} loading={task.busy}>
            Convert to PDF
          </Button>
        </div>
      </Panel>
    </>
  )
}
