import { useState } from 'react'
import mammoth from 'mammoth'
import { PDFDocument } from 'pdf-lib'
import { FileType } from 'lucide-react'
import Dropzone from '../components/Dropzone'
import FileBar from '../components/FileBar'
import PageOptions from '../components/PageOptions'
import Result from '../components/Result'
import { Button, Notice, Panel, TaskStatus } from '../components/ui'
import { useTask } from '../lib/hooks'
import { appendDomToPdf, contentWidthPx, mountOffscreen, waitForImages } from '../lib/domToPdf'
import { baseName, extOf, pdfBlob } from '../lib/util'

export const DOC_CSS = `
.doc{font-family:Calibri,'Segoe UI',Carlito,Arial,sans-serif;font-size:11pt;line-height:1.45;color:#111;word-wrap:break-word}
.doc p{margin:0 0 .6em}
.doc h1{font-size:20pt;margin:.8em 0 .4em;line-height:1.2}
.doc h2{font-size:16pt;margin:.8em 0 .4em;line-height:1.2}
.doc h3{font-size:13pt;margin:.8em 0 .3em}
.doc h4,.doc h5,.doc h6{font-size:11pt;margin:.7em 0 .3em}
.doc ul,.doc ol{margin:0 0 .7em;padding-left:1.8em}
.doc table{border-collapse:collapse;margin:.5em 0;max-width:100%}
.doc td,.doc th{border:1px solid #999;padding:4px 7px;vertical-align:top}
.doc img{max-width:100%;height:auto}
.doc a{color:#0b57d0}
.doc blockquote{margin:.6em 0;padding-left:1em;border-left:3px solid #bbb;color:#444}
.doc code,.doc pre{font-family:Consolas,'Courier New',monospace;font-size:10pt}
`

export default function WordToPdf() {
  const task = useTask()
  const [file, setFile] = useState(null)
  const [opts, setOpts] = useState({ pageSize: 'a4', orientation: 'portrait', marginPt: 54 })
  const [result, setResult] = useState(null)
  const [error, setError] = useState(null)

  const pick = (f) => {
    if (extOf(f.name) !== 'docx') {
      setError('Only .docx files are supported. Open older .doc files in Word and “Save As” .docx first.')
      return
    }
    setError(null)
    setFile(f)
  }

  const convert = () =>
    task.run(async ({ progress }) => {
      progress(null, 'Reading document…')
      const { value: html, messages } = await mammoth.convertToHtml({ arrayBuffer: await file.arrayBuffer() })
      progress(null, 'Laying out pages…')
      const { el, destroy } = mountOffscreen(contentWidthPx(opts), { className: 'doc', html, css: DOC_CSS })
      try {
        await waitForImages(el)
        const pdf = await PDFDocument.create()
        const pages = await appendDomToPdf(pdf, el, opts, (p) => progress(p, 'Rendering pages…'))
        pdf.setTitle(baseName(file.name))
        const bytes = await pdf.save()
        setResult({ files: [{ name: `${baseName(file.name)}.pdf`, blob: pdfBlob(bytes), note: `${pages} page${pages > 1 ? 's' : ''}` }], warnings: messages.filter((m) => m.type === 'warning').length })
      } finally {
        destroy()
      }
    })

  if (!file)
    return (
      <>
        <Dropzone accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document" onFiles={(f) => pick(f[0])} title="Drop your Word document here" hint="DOCX files" label="Select Word file" icon={FileType} />
        {error && <Notice kind="error">{error}</Notice>}
      </>
    )
  const reset = () => {
    setFile(null)
    setResult(null)
  }
  if (result)
    return (
      <Result title="PDF created" files={result.files} onReset={reset} resetLabel="Convert another file">
        <Notice>Converted in your browser from the document’s content and basic styles. Complex layouts, headers/footers, text boxes and some fonts may look different from Word.</Notice>
      </Result>
    )

  return (
    <>
      <FileBar file={file} icon={FileType} onRemove={reset} />
      <Panel title="PDF settings">
        <PageOptions value={opts} onChange={setOpts} />
        <TaskStatus task={task} />
        <div>
          <Button size="lg" icon={FileType} onClick={convert} loading={task.busy}>
            Convert to PDF
          </Button>
        </div>
      </Panel>
    </>
  )
}
