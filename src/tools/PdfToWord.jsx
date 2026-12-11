import { useState } from 'react'
import { AlignmentType, Document, ImageRun, Packer, Paragraph, SectionType, Tab, TextRun } from 'docx'
import { FileText } from 'lucide-react'
import Dropzone from '../components/Dropzone'
import FileBar from '../components/FileBar'
import Result from '../components/Result'
import { Button, Notice, Panel, Segmented, TaskStatus } from '../components/ui'
import { usePdfDoc, useTask } from '../lib/hooks'
import { extractTextItems, groupLines, renderPage } from '../lib/pdfjs'
import { baseName, canvasToBytes, clamp } from '../lib/util'

const fontFor = (s) => (s.mono ? 'Courier New' : s.serif ? 'Times New Roman' : 'Arial')

/** Turn positioned lines into paragraphs with a few layout heuristics. */
function buildParagraphs(lines, pageW) {
  if (!lines.length) return []
  const minX = Math.min(...lines.map((l) => l.x))
  const maxEnd = Math.max(...lines.map((l) => l.segments[l.segments.length - 1].end))
  const textW = Math.max(1, maxEnd - minX)
  const groups = []
  let cur = null
  let prev = null
  for (const l of lines) {
    const end = l.segments[l.segments.length - 1].end
    const multiCol = l.segments.length > 1
    let newPara = !cur
    if (cur && prev) {
      const gap = l.baseline - prev.baseline
      const prevEnd = prev.segments[prev.segments.length - 1].end
      const prevShort = prevEnd - minX < textW * 0.72
      const bigGap = gap > Math.max(prev.fontSize, l.fontSize) * 1.55
      const sizeChange = Math.abs(l.fontSize - prev.fontSize) > 1.2
      const indent = Math.abs(l.x - prev.x) > l.fontSize * 1.2
      newPara = bigGap || sizeChange || (prevShort && !multiCol) || multiCol || prev.segments.length > 1 || indent
    }
    if (newPara) {
      cur = { lines: [], x: l.x, end, gapBefore: prev ? Math.max(0, l.baseline - prev.baseline - l.fontSize * 1.2) : l.top }
      groups.push(cur)
    }
    cur.lines.push(l)
    cur.end = Math.max(cur.end, end)
    prev = l
  }

  return groups.map((g) => {
    const runs = []
    g.lines.forEach((l, li) => {
      l.segments.forEach((s, si) => {
        if (si > 0) runs.push(new TextRun({ children: [new Tab()] }))
        let text = s.text
        if (si === l.segments.length - 1 && li < g.lines.length - 1) {
          if (/[A-Za-z]-$/.test(text) && /^[a-z]/.test(g.lines[li + 1].segments[0].text)) text = text.slice(0, -1)
          else text += ' '
        }
        runs.push(new TextRun({ text, bold: s.bold, italics: s.italic, size: Math.max(2, Math.round(s.fontSize * 2)), font: fontFor(s) }))
      })
    })
    const first = g.lines[0]
    const center = (first.x + g.end) / 2
    const centered = g.lines.length <= 2 && g.lines[0].segments.length === 1 && Math.abs(center - pageW / 2) < pageW * 0.04 && first.x - minX > pageW * 0.08
    const tabStops = first.segments.length > 1 ? first.segments.slice(1).map((s) => ({ type: 'left', position: Math.round((s.x - minX) * 20) })) : undefined
    return new Paragraph({
      children: runs,
      alignment: centered ? AlignmentType.CENTER : AlignmentType.LEFT,
      indent: !centered && first.x - minX > 14 && first.segments.length === 1 ? { left: Math.round((first.x - minX) * 20) } : undefined,
      tabStops,
      spacing: { before: Math.round(clamp(g.gapBefore, 0, 30) * 20), after: 60, line: 264 },
    })
  })
}

export default function PdfToWord() {
  const doc = usePdfDoc()
  const task = useTask()
  const [mode, setMode] = useState('text')
  const [result, setResult] = useState(null)

  const convert = () =>
    task.run(async ({ progress }) => {
      const sections = []
      let scanned = 0
      for (let p = 1; p <= doc.numPages; p++) {
        progress((p - 1) / doc.numPages, `Reading page ${p} of ${doc.numPages}`)
        const page = await doc.pdf.getPage(p)
        const v = page.getViewport({ scale: 1 })
        const pageProps = {
          type: SectionType.NEXT_PAGE,
          page: { size: { width: Math.round(v.width * 20), height: Math.round(v.height * 20) }, margin: { top: 720, bottom: 720, left: 900, right: 900 } },
        }
        let children = []
        if (mode === 'text') {
          const { items, width } = await extractTextItems(doc.pdf, p)
          const lines = groupLines(items)
          children = buildParagraphs(lines, width)
          if (!children.length) {
            scanned++
          }
        }
        if (mode === 'image' || !children.length) {
          const canvas = await renderPage(doc.pdf, p, { scale: 2 })
          const bytes = await canvasToBytes(canvas, 'image/jpeg', 0.9)
          const maxW = v.width - 90 // pt (margins)
          const k = (maxW / canvas.width) * 0.96
          children = [
            new Paragraph({
              spacing: { before: 0, after: 0 },
              children: [new ImageRun({ type: 'jpg', data: bytes, transformation: { width: Math.round((canvas.width * k) / 0.75), height: Math.round((canvas.height * k) / 0.75) } })],
            }),
          ]
          pageProps.page.margin = { top: 360, bottom: 360, left: 720, right: 720 }
        }
        sections.push({ properties: pageProps, children })
      }
      progress(null, 'Building Word document…')
      const wordDoc = new Document({ creator: 'PDF Studio', title: baseName(doc.file.name), sections })
      const blob = await Packer.toBlob(wordDoc)
      setResult({ files: [{ name: `${baseName(doc.file.name)}.docx`, blob }], scanned })
    })

  if (!doc.file || !doc.pdf)
    return (
      <>
        <Dropzone accept=".pdf,application/pdf" onFiles={(f) => doc.load(f[0])} title="Drop the PDF you want to convert to Word" label="Select PDF file" disabled={doc.loading} />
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
      <Result title="Word document ready" files={result.files} onReset={reset} resetLabel="Convert another PDF">
        {result.scanned > 0 && <Notice>{result.scanned} page(s) contain no selectable text (probably scans), so they were inserted as pictures.</Notice>}
        <Notice>Complex layouts (columns, tables, text over images) may need a little tidying in Word.</Notice>
      </Result>
    )

  return (
    <>
      <FileBar file={doc.file} pages={doc.numPages} onRemove={reset} />
      <Panel title="Conversion mode">
        <Segmented
          value={mode}
          onChange={setMode}
          options={[
            { value: 'text', label: 'Editable text' },
            { value: 'image', label: 'Exact look (page pictures)' },
          ]}
        />
        <p className="muted small">
          {mode === 'text'
            ? 'Rebuilds paragraphs, fonts and sizes as real, editable Word text. Pages without selectable text (scans) are inserted as pictures.'
            : 'Places every page in the document as a picture, so it looks identical — but the text is not editable.'}
        </p>
        <TaskStatus task={task} />
        <div>
          <Button size="lg" icon={FileText} onClick={convert} loading={task.busy}>
            Convert to Word
          </Button>
        </div>
      </Panel>
    </>
  )
}
