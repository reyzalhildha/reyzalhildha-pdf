import { useRef, useState } from 'react'
import { PDFDocument, degrees } from 'pdf-lib'
import { ArrowLeftRight, Copy, FilePlus, LayoutGrid, RotateCcw, RotateCw, Trash2 } from 'lucide-react'
import Dropzone from '../components/Dropzone'
import FileBar from '../components/FileBar'
import PdfThumb from '../components/PdfThumb'
import Result from '../components/Result'
import SortableGrid from '../components/SortableGrid'
import { Button, Notice, Panel, TaskStatus } from '../components/ui'
import { useTask } from '../lib/hooks'
import { destroyPdf, getPageSize, openPdf } from '../lib/pdfjs'
import { baseName, friendlyError, pdfBlob, readBytes, uid } from '../lib/util'

const pagesOf = (src) => Array.from({ length: src.pdf.numPages }, (_, i) => ({ id: uid(), srcId: src.id, page: i + 1, rot: 0 }))

export default function OrganizePdf() {
  const [sources, setSources] = useState([]) // {id, file, bytes, pdf}
  const [items, setItems] = useState([])
  const [error, setError] = useState(null)
  const [loading, setLoading] = useState(false)
  const [result, setResult] = useState(null)
  const task = useTask()
  const srcMap = useRef({})
  const firstSize = useRef({ width: 595.28, height: 841.89 })

  const addFiles = async (files) => {
    setLoading(true)
    setError(null)
    setResult(null)
    for (const file of files) {
      try {
        const bytes = await readBytes(file)
        const pdf = await openPdf(bytes)
        const src = { id: uid(), file, bytes, pdf }
        srcMap.current[src.id] = src
        if (Object.keys(srcMap.current).length === 1) firstSize.current = await getPageSize(pdf, 1)
        setSources((s) => [...s, src])
        setItems((it) => [...it, ...pagesOf(src)])
      } catch (e) {
        setError(`${file.name}: ${friendlyError(e)}`)
      }
    }
    setLoading(false)
  }

  const reset = () => {
    Object.values(srcMap.current).forEach((s) => destroyPdf(s.pdf))
    srcMap.current = {}
    setSources([])
    setItems([])
    setResult(null)
    setError(null)
  }

  const update = (id, fn) => setItems((p) => p.map((x) => (x.id === id ? fn(x) : x)))
  const remove = (id) => setItems((p) => p.filter((x) => x.id !== id))
  const dup = (id) =>
    setItems((p) => {
      const i = p.findIndex((x) => x.id === id)
      const copy = { ...p[i], id: uid() }
      return [...p.slice(0, i + 1), copy, ...p.slice(i + 1)]
    })
  const addBlank = (afterId) =>
    setItems((p) => {
      const blank = { id: uid(), blank: true, rot: 0 }
      const i = afterId ? p.findIndex((x) => x.id === afterId) : p.length - 1
      return [...p.slice(0, i + 1), blank, ...p.slice(i + 1)]
    })
  const restore = () => setItems(sources.flatMap(pagesOf))

  const save = () =>
    task.run(async ({ progress }) => {
      if (!items.length) throw new Error('There are no pages left to save.')
      const out = await PDFDocument.create()
      const bySrc = new Map()
      items.forEach((it) => {
        if (!it.blank) {
          if (!bySrc.has(it.srcId)) bySrc.set(it.srcId, [])
          bySrc.get(it.srcId).push(it)
        }
      })
      const copied = new Map()
      let done = 0
      for (const [srcId, its] of bySrc) {
        const lib = await PDFDocument.load(srcMap.current[srcId].bytes)
        const pages = await out.copyPages(lib, its.map((i) => i.page - 1))
        its.forEach((it, k) => copied.set(it.id, pages[k]))
        progress(++done / bySrc.size, 'Collecting pages…')
      }
      for (const it of items) {
        let page
        if (it.blank) {
          page = out.addPage([firstSize.current.width, firstSize.current.height])
        } else {
          page = copied.get(it.id)
          out.addPage(page)
        }
        if (it.rot) page.setRotation(degrees((page.getRotation().angle + it.rot) % 360))
      }
      const bytes = await out.save()
      const name = sources.length === 1 ? `${baseName(sources[0].file.name)}_organized.pdf` : 'organized.pdf'
      setResult({ files: [{ name, blob: pdfBlob(bytes) }], pages: items.length })
    })

  if (!sources.length)
    return (
      <>
        <Dropzone accept=".pdf,application/pdf" multiple onFiles={addFiles} title="Drop the PDF you want to organize" hint="You can add more PDFs afterwards and mix their pages" label="Select PDF file" disabled={loading} />
        {loading && <TaskStatus task={{ busy: true, progress: null, message: 'Opening PDF…' }} />}
        {error && <Notice kind="error">{error}</Notice>}
      </>
    )

  if (result)
    return (
      <Result
        title="Pages organized"
        files={result.files}
        stats={[{ label: 'Pages', value: result.pages }]}
        onReset={() => setResult(null)}
        resetLabel="Keep editing"
      />
    )

  return (
    <>
      <div className="row between">
        <div style={{ flex: 1, minWidth: 260 }}>
          {sources.length === 1 ? <FileBar file={sources[0].file} pages={sources[0].pdf.numPages} onRemove={reset} /> : <p className="muted">{sources.length} files · {items.length} pages in the new document</p>}
        </div>
        <div className="row">
          <Dropzone compact multiple accept=".pdf,application/pdf" label="Add PDF" onFiles={addFiles} disabled={loading} />
          <Button variant="secondary" icon={FilePlus} onClick={() => addBlank(null)}>
            Add blank page
          </Button>
          <Button variant="ghost" icon={ArrowLeftRight} onClick={() => setItems((p) => p.slice().reverse())}>
            Reverse
          </Button>
          <Button variant="ghost" icon={RotateCcw} onClick={restore}>
            Restore
          </Button>
          {sources.length > 1 && (
            <Button variant="danger" icon={Trash2} onClick={reset}>
              Clear
            </Button>
          )}
        </div>
      </div>
      {error && <Notice kind="error">{error}</Notice>}
      <Panel title={`${items.length} page${items.length === 1 ? '' : 's'} — drag to reorder`}>
        {items.length === 0 && <Notice>All pages were removed. Use “Restore” to get them back.</Notice>}
        <SortableGrid
          items={items}
          getKey={(x) => x.id}
          onReorder={setItems}
          className="organize-grid"
          renderItem={(it, i) => (
            <div className="page-card">
              <span className="badge">{it.blank ? 'blank' : srcMap.current[it.srcId] && sources.length > 1 ? `file ${sources.findIndex((s) => s.id === it.srcId) + 1}` : `p.${it.page}`}</span>
              {it.blank ? (
                <div className="pdf-thumb ready" style={{ width: 130, height: 170, display: 'grid', placeItems: 'center' }}>
                  <div style={{ width: 100, height: 140, background: '#fff', borderRadius: 2, transform: `rotate(${it.rot}deg)`, transition: 'transform .25s' }} />
                </div>
              ) : (
                <PdfThumb pdf={srcMap.current[it.srcId].pdf} pageNumber={it.page} boxW={130} boxH={170} rotation={it.rot} />
              )}
              <span className="pnum">Position {i + 1}</span>
              <div className="page-tools">
                <button className="icon-btn" onClick={() => update(it.id, (x) => ({ ...x, rot: (x.rot + 270) % 360 }))} aria-label="Rotate left" title="Rotate left">
                  <RotateCcw size={16} />
                </button>
                <button className="icon-btn" onClick={() => update(it.id, (x) => ({ ...x, rot: (x.rot + 90) % 360 }))} aria-label="Rotate right" title="Rotate right">
                  <RotateCw size={16} />
                </button>
                <button className="icon-btn" onClick={() => dup(it.id)} aria-label="Duplicate page" title="Duplicate">
                  <Copy size={16} />
                </button>
                <button className="icon-btn" onClick={() => addBlank(it.id)} aria-label="Insert blank page after" title="Insert blank page after">
                  <FilePlus size={16} />
                </button>
                <button className="icon-btn danger" onClick={() => remove(it.id)} aria-label="Delete page" title="Delete">
                  <Trash2 size={16} />
                </button>
              </div>
            </div>
          )}
        />
        <TaskStatus task={task} />
        <div>
          <Button size="lg" icon={LayoutGrid} onClick={save} loading={task.busy} disabled={!items.length}>
            Save organized PDF
          </Button>
        </div>
      </Panel>
    </>
  )
}
