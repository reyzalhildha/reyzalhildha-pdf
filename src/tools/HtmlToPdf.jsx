import { useEffect, useMemo, useRef, useState } from 'react'
import { PDFDocument } from 'pdf-lib'
import { Code2, FileCode } from 'lucide-react'
import Dropzone from '../components/Dropzone'
import PageOptions from '../components/PageOptions'
import Result from '../components/Result'
import { Button, Field, Notice, Panel, Segmented, TaskStatus } from '../components/ui'
import { useTask } from '../lib/hooks'
import { appendDomToPdf, contentWidthPx, waitForImages } from '../lib/domToPdf'
import { baseName, pdfBlob } from '../lib/util'

const SAMPLE = `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<style>
  body { font-family: Georgia, serif; color: #222; line-height: 1.55; }
  h1 { color: #22333b; border-bottom: 3px solid #c6ac8f; padding-bottom: 6px; }
  table { border-collapse: collapse; width: 100%; margin: 16px 0; }
  th { background: #22333b; color: #eae0d5; text-align: left; }
  th, td { padding: 8px 10px; border: 1px solid #c6ac8f; }
  .note { background: #f4ece3; border-left: 4px solid #5e503f; padding: 10px 14px; }
</style>
</head>
<body>
  <h1>Quarterly report</h1>
  <p>This page was converted from <b>HTML</b> to <i>PDF</i> directly in your browser.</p>
  <table>
    <tr><th>Region</th><th>Q1</th><th>Q2</th></tr>
    <tr><td>North</td><td>1,200</td><td>1,540</td></tr>
    <tr><td>South</td><td>980</td><td>1,105</td></tr>
  </table>
  <p class="note">Tip: scripts are not executed — use static HTML and CSS.</p>
</body>
</html>`

export default function HtmlToPdf() {
  const task = useTask()
  const [src, setSrc] = useState('code')
  const [html, setHtml] = useState(SAMPLE)
  const [fileName, setFileName] = useState('')
  const [opts, setOpts] = useState({ pageSize: 'a4', orientation: 'portrait', marginPt: 36 })
  const [result, setResult] = useState(null)
  const frameRef = useRef(null)
  const [frameH, setFrameH] = useState(500)
  const width = contentWidthPx(opts)

  const srcDoc = useMemo(() => {
    const hasHtml = /<html[\s>]/i.test(html)
    return hasHtml ? html : `<!doctype html><html><head><meta charset="utf-8"><style>body{font-family:Arial,sans-serif;margin:0}</style></head><body>${html}</body></html>`
  }, [html])

  const onLoad = () => {
    const d = frameRef.current?.contentDocument
    if (d) setFrameH(Math.max(200, Math.min(2000, d.documentElement.scrollHeight)))
  }
  useEffect(() => {
    const t = setTimeout(onLoad, 400)
    return () => clearTimeout(t)
  }, [srcDoc, width])

  const loadFile = async (files) => {
    setHtml(await files[0].text())
    setFileName(files[0].name)
  }

  const convert = () =>
    task.run(async ({ progress }) => {
      const d = frameRef.current?.contentDocument
      if (!d) throw new Error('The preview is not ready yet.')
      await waitForImages(d.documentElement)
      const pdf = await PDFDocument.create()
      const pages = await appendDomToPdf(pdf, d.documentElement, opts, (p) => progress(p, 'Rendering pages…'))
      const bytes = await pdf.save()
      setResult([{ name: `${fileName ? baseName(fileName) : 'page'}.pdf`, blob: pdfBlob(bytes), note: `${pages} page${pages > 1 ? 's' : ''}` }])
    })

  if (result) return <Result title="PDF created" files={result} onReset={() => setResult(null)} resetLabel="Edit HTML" />

  return (
    <div className="workspace">
      <div className="stack">
        <Panel
          title="HTML source"
          actions={<Segmented value={src} onChange={setSrc} options={[{ value: 'code', label: 'Paste code', icon: Code2 }, { value: 'file', label: 'Upload file', icon: FileCode }]} />}
        >
          {src === 'file' && <Dropzone compact accept=".html,.htm,text/html" onFiles={loadFile} label={fileName ? `Replace ${fileName}` : 'Choose .html file'} />}
          <Field>
            <textarea value={html} onChange={(e) => setHtml(e.target.value)} rows={12} spellCheck={false} aria-label="HTML code" />
          </Field>
        </Panel>
        <Panel title="Preview">
          <div className="html-frame-wrap">
            <iframe
              ref={frameRef}
              title="HTML preview"
              sandbox="allow-same-origin"
              srcDoc={srcDoc}
              onLoad={onLoad}
              style={{ width, height: frameH }}
            />
          </div>
          <p className="muted small">Shown at the printable width of the chosen page. Scripts are disabled; external images and fonts load only if their servers allow it.</p>
        </Panel>
      </div>
      <aside>
        <Panel title="PDF settings">
          <PageOptions value={opts} onChange={setOpts} />
          <TaskStatus task={task} />
          <Button size="lg" icon={Code2} onClick={convert} loading={task.busy} disabled={!html.trim()}>
            Convert to PDF
          </Button>
          <Notice>Pages are rendered as high-resolution images, so text in the PDF is not selectable.</Notice>
        </Panel>
      </aside>
    </div>
  )
}
