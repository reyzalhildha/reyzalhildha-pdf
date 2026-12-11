import { useMemo, useState } from 'react'
import { PDFDocument } from 'pdf-lib'
import { Check, Scissors } from 'lucide-react'
import Dropzone from '../components/Dropzone'
import FileBar from '../components/FileBar'
import PdfThumb from '../components/PdfThumb'
import Result from '../components/Result'
import { Button, Field, Notice, Panel, Segmented, TaskStatus, Toggle } from '../components/ui'
import { usePdfDoc, useTask } from '../lib/hooks'
import { baseName, parsePageRanges, pdfBlob } from '../lib/util'

const label = (g) => {
  if (g.length === 1) return `page-${g[0]}`
  const consecutive = g.every((p, i) => i === 0 || p === g[i - 1] + 1)
  return consecutive ? `pages-${g[0]}-${g[g.length - 1]}` : `pages-${g.slice(0, 4).join('_')}${g.length > 4 ? '_etc' : ''}`
}

export default function SplitPdf() {
  const doc = usePdfDoc()
  const task = useTask()
  const [result, setResult] = useState(null)
  const [mode, setMode] = useState('ranges')
  const [ranges, setRanges] = useState('')
  const [every, setEvery] = useState(2)
  const [selected, setSelected] = useState(() => new Set())
  const [single, setSingle] = useState(false)

  // Live parse of the typed ranges: highlights pages and shows errors early
  const parsed = useMemo(() => {
    if (mode !== 'ranges' || !doc.numPages || !ranges.trim()) return { groups: [], error: null }
    try {
      return { groups: parsePageRanges(ranges, doc.numPages), error: null }
    } catch (e) {
      return { groups: [], error: e.message }
    }
  }, [mode, ranges, doc.numPages])

  const highlighted = useMemo(() => {
    if (mode === 'ranges') return new Set(parsed.groups.flat())
    if (mode === 'select') return selected
    return new Set()
  }, [mode, parsed, selected])

  const toggle = (p) => {
    if (mode !== 'select') return
    setSelected((s) => {
      const n = new Set(s)
      n.has(p) ? n.delete(p) : n.add(p)
      return n
    })
  }

  const buildGroups = () => {
    const n = doc.numPages
    if (mode === 'ranges') return single ? [parsePageRanges(ranges, n).flat()] : parsePageRanges(ranges, n)
    if (mode === 'every') {
      const k = Math.max(1, Math.floor(every))
      const out = []
      for (let s = 1; s <= n; s += k) out.push(Array.from({ length: Math.min(k, n - s + 1) }, (_, i) => s + i))
      return out
    }
    if (mode === 'select') {
      const pages = [...selected].sort((a, b) => a - b)
      if (!pages.length) throw new Error('Click the pages you want to extract.')
      return single ? [pages] : pages.map((p) => [p])
    }
    return Array.from({ length: n }, (_, i) => [i + 1])
  }

  const split = () =>
    task.run(async ({ progress }) => {
      const groups = buildGroups()
      const src = await PDFDocument.load(doc.bytes)
      const base = baseName(doc.file.name)
      const files = []
      for (let i = 0; i < groups.length; i++) {
        const out = await PDFDocument.create()
        const pages = await out.copyPages(src, groups[i].map((p) => p - 1))
        pages.forEach((p) => out.addPage(p))
        const bytes = await out.save()
        const name = groups.length === 1 ? `${base}_${label(groups[i])}.pdf` : `${base}_${String(i + 1).padStart(2, '0')}_${label(groups[i])}.pdf`
        files.push({ name, blob: pdfBlob(bytes), note: `${groups[i].length} page${groups[i].length > 1 ? 's' : ''}` })
        progress((i + 1) / groups.length, `Creating file ${i + 1} of ${groups.length}`)
        await new Promise((r) => setTimeout(r))
      }
      setResult(files)
    })

  if (!doc.file || !doc.pdf)
    return (
      <>
        <Dropzone accept=".pdf,application/pdf" onFiles={(f) => doc.load(f[0])} title="Drop the PDF you want to split" label="Select PDF file" disabled={doc.loading} />
        {doc.loading && <TaskStatus task={{ busy: true, progress: null, message: 'Opening PDF…' }} />}
        {doc.error && <Notice kind="error">{doc.error}</Notice>}
      </>
    )

  const reset = () => {
    setResult(null)
    doc.clear()
    setSelected(new Set())
    setRanges('')
  }

  if (result)
    return (
      <Result
        title={`Split into ${result.length} file${result.length > 1 ? 's' : ''}`}
        files={result}
        zipName={`${baseName(doc.file.name)}_split.zip`}
        onReset={() => setResult(null)}
        resetLabel="Split differently"
      >
        <button className="btn btn-ghost btn-sm" style={{ justifySelf: 'start' }} onClick={reset}>
          Choose another PDF
        </button>
      </Result>
    )

  return (
    <>
      <FileBar file={doc.file} pages={doc.numPages} onRemove={reset} />
      <div className="workspace">
        <Panel title={mode === 'select' ? 'Click pages to extract' : 'Pages'}>
          <div className="sortable-grid" style={{ '--card-w': '130px', maxHeight: 640, overflow: 'auto', padding: 4 }}>
            {Array.from({ length: doc.numPages }, (_, i) => i + 1).map((p) => (
              <div
                key={p}
                className={`page-card ${mode === 'select' ? 'thumb-click' : ''} ${highlighted.has(p) ? 'selected' : ''}`}
                onClick={() => toggle(p)}
              >
                {highlighted.has(p) && (
                  <span className="sel-mark">
                    <Check size={15} />
                  </span>
                )}
                <PdfThumb pdf={doc.pdf} pageNumber={p} boxW={110} boxH={145} />
                <span className="pnum">{p}</span>
              </div>
            ))}
          </div>
        </Panel>

        <aside>
          <Panel title="Split options">
            <Segmented
              value={mode}
              onChange={setMode}
              options={[
                { value: 'ranges', label: 'Ranges' },
                { value: 'every', label: 'Every N' },
                { value: 'select', label: 'Select' },
                { value: 'all', label: 'All pages' },
              ]}
            />
            {mode === 'ranges' && (
              <>
                <Field label="Page ranges" hint={parsed.error || 'Each comma-separated part becomes its own PDF, e.g. 1-3, 5, 8-'}>
                  <input type="text" value={ranges} onChange={(e) => setRanges(e.target.value)} placeholder="1-3, 5, 8-" autoFocus />
                </Field>
                <Toggle checked={single} onChange={setSingle} label="Merge all ranges into one PDF" />
              </>
            )}
            {mode === 'every' && (
              <Field label="Pages per file" hint={`Creates ${Math.ceil(doc.numPages / Math.max(1, every))} file(s)`}>
                <input type="number" min={1} max={doc.numPages} value={every} onChange={(e) => setEvery(Number(e.target.value))} />
              </Field>
            )}
            {mode === 'select' && (
              <>
                <p className="muted small">{selected.size} page(s) selected</p>
                <div className="row">
                  <Button size="sm" variant="ghost" onClick={() => setSelected(new Set(Array.from({ length: doc.numPages }, (_, i) => i + 1)))}>
                    Select all
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>
                    Clear
                  </Button>
                </div>
                <Toggle checked={single} onChange={setSingle} label="Put selected pages in one PDF" hint="Off = one PDF per selected page" />
              </>
            )}
            {mode === 'all' && <p className="muted small">Every page becomes its own PDF ({doc.numPages} files).</p>}
            <TaskStatus task={task} />
            <Button size="lg" icon={Scissors} onClick={split} loading={task.busy} disabled={(mode === 'ranges' && (!ranges.trim() || !!parsed.error)) || (mode === 'select' && !selected.size)}>
              Split PDF
            </Button>
          </Panel>
        </aside>
      </div>
    </>
  )
}
