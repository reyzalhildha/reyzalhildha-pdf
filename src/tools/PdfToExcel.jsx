import { useState } from 'react'
import * as XLSX from 'xlsx'
import { FileSpreadsheet } from 'lucide-react'
import Dropzone from '../components/Dropzone'
import FileBar from '../components/FileBar'
import Result from '../components/Result'
import { Button, Field, Notice, Panel, Segmented, TaskStatus, Toggle } from '../components/ui'
import { usePdfDoc, useTask } from '../lib/hooks'
import { extractTextItems, groupLines } from '../lib/pdfjs'
import { baseName } from '../lib/util'

function toValue(str, numFmt) {
  const s = str.trim()
  if (!s || s.length > 18) return str
  let m
  if (numFmt === 'us') {
    if (/^-?\d+(\.\d+)?$/.test(s) && !/^-?0\d/.test(s)) return Number(s)
    if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) return Number(s.replace(/,/g, ''))
    if ((m = s.match(/^\((\d{1,3}(?:,\d{3})*(?:\.\d+)?)\)$/))) return -Number(m[1].replace(/,/g, ''))
  } else {
    if (/^-?\d+(,\d+)?$/.test(s) && !/^-?0\d/.test(s)) return Number(s.replace(',', '.'))
    if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) return Number(s.replace(/\./g, '').replace(',', '.'))
  }
  if ((m = s.match(/^(-?\d+(?:[.,]\d+)?)\s?%$/))) return Number(m[1].replace(',', '.')) / 100
  return str
}

/** Cluster x positions into column anchors. */
function columnAnchors(lines, tol = 7) {
  const xs = []
  lines.forEach((l) => {
    if (l.segments.length > 1) l.segments.forEach((s) => xs.push(s.x))
  })
  xs.sort((a, b) => a - b)
  const clusters = []
  for (const x of xs) {
    const c = clusters[clusters.length - 1]
    if (c && x - c.max <= tol) {
      c.vals.push(x)
      c.max = x
    } else clusters.push({ vals: [x], max: x })
  }
  const anchors = clusters.filter((c) => c.vals.length >= 2).map((c) => Math.min(...c.vals))
  const left = Math.min(...lines.map((l) => l.x))
  if (!anchors.length || anchors[0] > left + tol) anchors.unshift(left)
  return anchors
}

export default function PdfToExcel() {
  const doc = usePdfDoc()
  const task = useTask()
  const [layout, setLayout] = useState('sheets')
  const [detect, setDetect] = useState(true)
  const [numbers, setNumbers] = useState(true)
  const [numFmt, setNumFmt] = useState('us')
  const [result, setResult] = useState(null)

  const convert = () =>
    task.run(async ({ progress }) => {
      const wb = XLSX.utils.book_new()
      let combined = []
      let previewRows = null
      for (let p = 1; p <= doc.numPages; p++) {
        progress((p - 1) / doc.numPages, `Reading page ${p} of ${doc.numPages}`)
        const { items } = await extractTextItems(doc.pdf, p)
        const lines = groupLines(items)
        const rows = []
        if (lines.length) {
          const anchors = detect ? columnAnchors(lines) : [Math.min(...lines.map((l) => l.x))]
          let prev = null
          for (const l of lines) {
            if (prev && l.baseline - prev.baseline > Math.max(l.fontSize, prev.fontSize) * 2.4) rows.push([])
            const row = []
            if (detect) {
              for (const s of l.segments) {
                let col = 0
                for (let a = 0; a < anchors.length; a++) if (anchors[a] <= s.x + 6) col = a
                row[col] = row[col] ? `${row[col]} ${s.text}` : s.text
              }
            } else row[0] = l.segments.map((s) => s.text).join('  ')
            rows.push(Array.from(row, (v) => (v == null ? '' : numbers ? toValue(v, numFmt) : v)))
            prev = l
          }
        }
        if (layout === 'sheets') {
          const ws = XLSX.utils.aoa_to_sheet(rows.length ? rows : [['(no selectable text on this page)']])
          const width = Math.max(1, ...rows.map((r) => r.length))
          ws['!cols'] = Array.from({ length: width }, (_, c) => ({ wch: Math.min(60, Math.max(8, ...rows.map((r) => String(r[c] ?? '').length + 2))) }))
          XLSX.utils.book_append_sheet(wb, ws, `Page ${p}`)
          if (!previewRows && rows.length) previewRows = rows
        } else {
          if (combined.length) combined.push([])
          combined = combined.concat(rows)
        }
      }
      if (layout === 'single') {
        const ws = XLSX.utils.aoa_to_sheet(combined.length ? combined : [['(no selectable text found)']])
        const width = Math.max(1, ...combined.map((r) => r.length))
        ws['!cols'] = Array.from({ length: width }, (_, c) => ({ wch: Math.min(60, Math.max(8, ...combined.slice(0, 200).map((r) => String(r[c] ?? '').length + 2))) }))
        XLSX.utils.book_append_sheet(wb, ws, 'Data')
        previewRows = combined
      }
      const out = XLSX.write(wb, { type: 'array', bookType: 'xlsx' })
      const empty = !previewRows || !previewRows.length
      setResult({
        files: [{ name: `${baseName(doc.file.name)}.xlsx`, blob: new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }) }],
        preview: (previewRows || []).slice(0, 40),
        empty,
      })
    })

  if (!doc.file || !doc.pdf)
    return (
      <>
        <Dropzone accept=".pdf,application/pdf" onFiles={(f) => doc.load(f[0])} title="Drop the PDF with tables or data" label="Select PDF file" disabled={doc.loading} />
        {doc.loading && <TaskStatus task={{ busy: true, progress: null, message: 'Opening PDF…' }} />}
        {doc.error && <Notice kind="error">{doc.error}</Notice>}
      </>
    )
  const reset = () => {
    setResult(null)
    doc.clear()
  }

  if (result) {
    const cols = Math.max(1, ...result.preview.map((r) => r.length))
    return (
      <Result title="Spreadsheet ready" files={result.files} onReset={reset} resetLabel="Convert another PDF">
        {result.empty ? (
          <Notice>No selectable text was found. This PDF is probably a scan — Excel conversion needs a PDF with real text.</Notice>
        ) : (
          <div>
            <p className="muted small" style={{ marginBottom: 8 }}>
              Preview (first {result.preview.length} rows)
            </p>
            <div className="table-preview">
              <table>
                <tbody>
                  {result.preview.map((r, i) => (
                    <tr key={i}>
                      {Array.from({ length: cols }, (_, c) => (
                        <td key={c} style={{ textAlign: typeof r[c] === 'number' ? 'right' : 'left' }}>
                          {r[c] ?? ''}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </Result>
    )
  }

  return (
    <>
      <FileBar file={doc.file} pages={doc.numPages} onRemove={reset} />
      <Panel title="Conversion settings">
        <Field label="Output layout">
          <Segmented value={layout} onChange={setLayout} options={[{ value: 'sheets', label: 'One sheet per page' }, { value: 'single', label: 'Everything in one sheet' }]} />
        </Field>
        <Toggle checked={detect} onChange={setDetect} label="Detect table columns" hint="Aligns text that sits in columns into separate cells" />
        <Toggle checked={numbers} onChange={setNumbers} label="Convert numbers" hint="Numeric-looking text becomes real numbers you can calculate with" />
        {numbers && (
          <Field label="Number format in the PDF">
            <Segmented value={numFmt} onChange={setNumFmt} options={[{ value: 'us', label: '1,234.56' }, { value: 'eu', label: '1.234,56' }]} />
          </Field>
        )}
        <TaskStatus task={task} />
        <div>
          <Button size="lg" icon={FileSpreadsheet} onClick={convert} loading={task.busy}>
            Convert to Excel
          </Button>
        </div>
      </Panel>
    </>
  )
}
