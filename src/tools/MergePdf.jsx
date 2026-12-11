import { useState } from 'react'
import { PDFDocument } from 'pdf-lib'
import { ArrowDownAZ, ArrowLeft, ArrowRight, Merge, Trash2, X } from 'lucide-react'
import Dropzone from '../components/Dropzone'
import SortableGrid from '../components/SortableGrid'
import PdfThumb from '../components/PdfThumb'
import Result from '../components/Result'
import { Button, Notice, Panel, TaskStatus } from '../components/ui'
import { useTask } from '../lib/hooks'
import { destroyPdf, openPdf } from '../lib/pdfjs'
import { formatBytes, friendlyError, pdfBlob, readBytes, uid } from '../lib/util'

export default function MergePdf() {
  const [items, setItems] = useState([])
  const [result, setResult] = useState(null)
  const [loading, setLoading] = useState(false)
  const [errors, setErrors] = useState([])
  const task = useTask()

  const addFiles = async (files) => {
    setResult(null)
    setLoading(true)
    const errs = []
    const added = []
    for (const file of files) {
      try {
        const bytes = await readBytes(file)
        const pdf = await openPdf(bytes)
        added.push({ id: uid(), file, bytes, pdf, pages: pdf.numPages })
      } catch (e) {
        errs.push(`${file.name}: ${friendlyError(e)}`)
      }
    }
    setItems((p) => [...p, ...added])
    setErrors(errs)
    setLoading(false)
  }

  const remove = (id) => {
    setResult(null)
    setItems((p) => {
      destroyPdf(p.find((x) => x.id === id)?.pdf)
      return p.filter((x) => x.id !== id)
    })
  }
  const shift = (i, d) =>
    setItems((p) => {
      const j = i + d
      if (j < 0 || j >= p.length) return p
      const n = p.slice()
      ;[n[i], n[j]] = [n[j], n[i]]
      return n
    })
  const clearAll = () => {
    items.forEach((x) => destroyPdf(x.pdf))
    setItems([])
    setResult(null)
    setErrors([])
  }

  const totalPages = items.reduce((s, x) => s + x.pages, 0)

  const merge = () =>
    task.run(async ({ progress }) => {
      const out = await PDFDocument.create()
      for (let i = 0; i < items.length; i++) {
        const src = await PDFDocument.load(items[i].bytes)
        const pages = await out.copyPages(src, src.getPageIndices())
        pages.forEach((p) => out.addPage(p))
        progress((i + 1) / items.length, `Merging ${items[i].file.name}`)
      }
      const bytes = await out.save()
      setResult({ files: [{ name: 'merged.pdf', blob: pdfBlob(bytes) }], pages: totalPages, count: items.length })
    })

  if (!items.length)
    return (
      <>
        <Dropzone accept=".pdf,application/pdf" multiple onFiles={addFiles} title="Drop your PDFs here" hint="Select two or more PDF files — you can reorder them next" label="Select PDF files" disabled={loading} />
        {loading && <TaskStatus task={{ busy: true, progress: null, message: 'Reading files…' }} />}
        {errors.map((e) => (
          <Notice key={e} kind="error">
            {e}
          </Notice>
        ))}
      </>
    )

  return (
    <>
      {!result && (
        <Panel
          title={`${items.length} file${items.length > 1 ? 's' : ''} · ${totalPages} pages`}
          actions={
            <div className="row">
              <Dropzone compact multiple accept=".pdf,application/pdf" onFiles={addFiles} disabled={loading} />
              <Button variant="ghost" size="sm" icon={ArrowDownAZ} onClick={() => setItems((p) => p.slice().sort((a, b) => a.file.name.localeCompare(b.file.name, undefined, { numeric: true })))}>
                Sort A–Z
              </Button>
              <Button variant="danger" size="sm" icon={Trash2} onClick={clearAll}>
                Clear
              </Button>
            </div>
          }
        >
          {errors.map((e) => (
            <Notice key={e} kind="error">
              {e}
            </Notice>
          ))}
          <p className="muted small">Drag the cards to change the order of the merged document.</p>
          <SortableGrid
            items={items}
            getKey={(x) => x.id}
            onReorder={(n) => {
              setResult(null)
              setItems(n)
            }}
            renderItem={(it, i) => (
              <div className="file-card">
                <span className="fc-index">{i + 1}</span>
                <button className="icon-btn fc-remove" onClick={() => remove(it.id)} aria-label={`Remove ${it.file.name}`}>
                  <X size={16} />
                </button>
                <PdfThumb pdf={it.pdf} pageNumber={1} boxW={140} boxH={180} />
                <div className="fc-name" title={it.file.name}>
                  {it.file.name}
                </div>
                <div className="fc-meta">
                  {it.pages} page{it.pages > 1 ? 's' : ''} · {formatBytes(it.file.size)}
                </div>
                <div className="fc-actions">
                  <button className="icon-btn" disabled={i === 0} onClick={() => shift(i, -1)} aria-label="Move earlier">
                    <ArrowLeft size={16} />
                  </button>
                  <button className="icon-btn" disabled={i === items.length - 1} onClick={() => shift(i, 1)} aria-label="Move later">
                    <ArrowRight size={16} />
                  </button>
                </div>
              </div>
            )}
          />
          {items.length < 2 && <Notice>Add at least one more PDF to merge.</Notice>}
          <TaskStatus task={task} />
          <div>
            <Button size="lg" icon={Merge} onClick={merge} loading={task.busy} disabled={items.length < 2}>
              Merge {items.length} PDFs
            </Button>
          </div>
        </Panel>
      )}
      {result && (
        <Result
          title="PDFs merged"
          files={result.files}
          stats={[
            { label: 'Files merged', value: result.count },
            { label: 'Total pages', value: result.pages },
            { label: 'Size', value: formatBytes(result.files[0].blob.size) },
          ]}
          onReset={() => setResult(null)}
          resetLabel="Change order / add files"
        />
      )}
    </>
  )
}
