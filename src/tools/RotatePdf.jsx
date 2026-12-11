import { useState } from 'react'
import { PDFDocument, degrees } from 'pdf-lib'
import { RotateCcw, RotateCw } from 'lucide-react'
import Dropzone from '../components/Dropzone'
import FileBar from '../components/FileBar'
import PdfThumb from '../components/PdfThumb'
import Result from '../components/Result'
import { Button, Notice, Panel, TaskStatus } from '../components/ui'
import { usePdfDoc, useTask } from '../lib/hooks'
import { baseName, pdfBlob } from '../lib/util'

export default function RotatePdf() {
  const doc = usePdfDoc()
  const task = useTask()
  const [rot, setRot] = useState([])
  const [result, setResult] = useState(null)

  const start = async (file) => {
    await doc.load(file)
  }
  // initialise rotations when the document loads
  if (doc.numPages && rot.length !== doc.numPages) setRot(Array(doc.numPages).fill(0))

  const turn = (i, d) => setRot((r) => r.map((v, k) => (k === i ? (v + d + 360) % 360 : v)))
  const all = (d) => setRot((r) => r.map((v) => (v + d + 360) % 360))
  const changed = rot.filter((r) => r).length

  const apply = () =>
    task.run(async () => {
      const pdf = await PDFDocument.load(doc.bytes)
      pdf.getPages().forEach((p, i) => {
        if (rot[i]) p.setRotation(degrees((p.getRotation().angle + rot[i]) % 360))
      })
      const bytes = await pdf.save()
      setResult([{ name: `${baseName(doc.file.name)}_rotated.pdf`, blob: pdfBlob(bytes) }])
    })

  if (!doc.file || !doc.pdf)
    return (
      <>
        <Dropzone accept=".pdf,application/pdf" onFiles={(f) => start(f[0])} title="Drop the PDF you want to rotate" label="Select PDF file" disabled={doc.loading} />
        {doc.loading && <TaskStatus task={{ busy: true, progress: null, message: 'Opening PDF…' }} />}
        {doc.error && <Notice kind="error">{doc.error}</Notice>}
      </>
    )

  const reset = () => {
    setResult(null)
    setRot([])
    doc.clear()
  }

  if (result) return <Result title="PDF rotated" files={result} onReset={() => setResult(null)} resetLabel="Rotate more" />

  return (
    <>
      <FileBar file={doc.file} pages={doc.numPages} onRemove={reset} />
      <Panel
        title="Rotate pages"
        actions={
          <div className="row">
            <Button size="sm" variant="secondary" icon={RotateCcw} onClick={() => all(-90)}>
              All left
            </Button>
            <Button size="sm" variant="secondary" icon={RotateCw} onClick={() => all(90)}>
              All right
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setRot(Array(doc.numPages).fill(0))} disabled={!changed}>
              Reset
            </Button>
          </div>
        }
      >
        <div className="sortable-grid" style={{ '--card-w': '170px' }}>
          {rot.map((r, i) => (
            <div key={i} className={`page-card ${r ? 'selected' : ''}`}>
              <PdfThumb pdf={doc.pdf} pageNumber={i + 1} boxW={150} boxH={190} rotation={r} />
              <span className="pnum">
                Page {i + 1}
                {r ? ` · ${r}°` : ''}
              </span>
              <div className="page-tools">
                <button className="icon-btn" onClick={() => turn(i, -90)} aria-label={`Rotate page ${i + 1} left`}>
                  <RotateCcw size={17} />
                </button>
                <button className="icon-btn" onClick={() => turn(i, 90)} aria-label={`Rotate page ${i + 1} right`}>
                  <RotateCw size={17} />
                </button>
              </div>
            </div>
          ))}
        </div>
        <TaskStatus task={task} />
        <div className="row">
          <Button size="lg" icon={RotateCw} onClick={apply} loading={task.busy} disabled={!changed}>
            Apply rotation{changed ? ` (${changed} page${changed > 1 ? 's' : ''})` : ''}
          </Button>
        </div>
      </Panel>
    </>
  )
}
