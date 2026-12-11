import { useState } from 'react'
import * as XLSX from 'xlsx'
import { PDFDocument } from 'pdf-lib'
import { FileSpreadsheet } from 'lucide-react'
import Dropzone from '../components/Dropzone'
import FileBar from '../components/FileBar'
import PageOptions from '../components/PageOptions'
import Result from '../components/Result'
import { Button, Notice, Panel, TaskStatus, Toggle } from '../components/ui'
import { useTask } from '../lib/hooks'
import { appendDomToPdf, contentWidthPx, mountOffscreen } from '../lib/domToPdf'
import { baseName, extOf, pdfBlob } from '../lib/util'

const SHEET_CSS = `
.sheet{font-family:Calibri,'Segoe UI',Arial,sans-serif;font-size:10pt;color:#111}
.sheet h2{font-size:13pt;margin:0 0 8px;color:#22333b}
.sheet table{border-collapse:collapse;white-space:nowrap}
.sheet td,.sheet th{padding:3px 8px;vertical-align:middle}
.sheet.grid td,.sheet.grid th{border:1px solid #bbb}
.sheet tr:first-child td{font-weight:600}
`

export default function ExcelToPdf() {
  const task = useTask()
  const [file, setFile] = useState(null)
  const [wb, setWb] = useState(null)
  const [chosen, setChosen] = useState({})
  const [grid, setGrid] = useState(true)
  const [titles, setTitles] = useState(true)
  const [fit, setFit] = useState(true)
  const [opts, setOpts] = useState({ pageSize: 'a4', orientation: 'landscape', marginPt: 28 })
  const [result, setResult] = useState(null)
  const [error, setError] = useState(null)

  const pick = async (f) => {
    setError(null)
    try {
      const ext = extOf(f.name)
      const book = ext === 'csv' ? XLSX.read(await f.text(), { type: 'string' }) : XLSX.read(await f.arrayBuffer(), { type: 'array', cellDates: true })
      const sel = {}
      book.SheetNames.forEach((n) => (sel[n] = !!book.Sheets[n]['!ref']))
      setWb(book)
      setChosen(sel)
      setFile(f)
    } catch (e) {
      console.error(e)
      setError('Could not read this spreadsheet. Make sure it is a valid .xlsx, .xls or .csv file.')
    }
  }

  const convert = () =>
    task.run(async ({ progress }) => {
      const names = wb.SheetNames.filter((n) => chosen[n])
      if (!names.length) throw new Error('Select at least one sheet.')
      const pdf = await PDFDocument.create()
      let total = 0
      for (let i = 0; i < names.length; i++) {
        const name = names[i]
        const html = XLSX.utils.sheet_to_html(wb.Sheets[name], { header: '', footer: '' })
        const { el, destroy } = mountOffscreen(contentWidthPx(opts), { className: `sheet ${grid ? 'grid' : ''}`, html: `${titles ? `<h2>${name.replace(/</g, '&lt;')}</h2>` : ''}${html}`, css: SHEET_CSS })
        try {
          const t = el.querySelector('table')
          if (t) el.style.width = `${Math.max(contentWidthPx(opts), t.offsetWidth + 4)}px`
          total += await appendDomToPdf(pdf, el, { ...opts, fitWidth: fit }, (p) => progress((i + p) / names.length, `Sheet “${name}”`))
        } finally {
          destroy()
        }
      }
      const bytes = await pdf.save()
      setResult([{ name: `${baseName(file.name)}.pdf`, blob: pdfBlob(bytes), note: `${total} page${total > 1 ? 's' : ''}` }])
    })

  if (!file)
    return (
      <>
        <Dropzone accept=".xlsx,.xls,.xlsm,.csv" onFiles={(f) => pick(f[0])} title="Drop your spreadsheet here" hint="XLSX, XLS or CSV" label="Select Excel file" icon={FileSpreadsheet} />
        {error && <Notice kind="error">{error}</Notice>}
      </>
    )
  const reset = () => {
    setFile(null)
    setWb(null)
    setResult(null)
  }
  if (result) return <Result title="PDF created" files={result} onReset={reset} resetLabel="Convert another file" />

  return (
    <>
      <FileBar file={file} icon={FileSpreadsheet} onRemove={reset} extra={`${wb.SheetNames.length} sheet${wb.SheetNames.length > 1 ? 's' : ''}`} />
      <div className="workspace">
        <Panel title="Sheets to include">
          <div className="checks">
            {wb.SheetNames.map((n) => (
              <label key={n}>
                <input type="checkbox" checked={!!chosen[n]} onChange={(e) => setChosen({ ...chosen, [n]: e.target.checked })} />
                {n}
                {!wb.Sheets[n]['!ref'] && <span className="muted small">(empty)</span>}
              </label>
            ))}
          </div>
        </Panel>
        <aside>
          <Panel title="PDF settings">
            <PageOptions value={opts} onChange={setOpts} />
            <Toggle checked={fit} onChange={setFit} label="Fit columns to page width" hint="Shrinks wide sheets so no column is cut off" />
            <Toggle checked={grid} onChange={setGrid} label="Show cell borders" />
            <Toggle checked={titles} onChange={setTitles} label="Print sheet names" />
            <TaskStatus task={task} />
            <Button size="lg" icon={FileSpreadsheet} onClick={convert} loading={task.busy}>
              Convert to PDF
            </Button>
          </Panel>
        </aside>
      </div>
    </>
  )
}
