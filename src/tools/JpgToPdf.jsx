import { useState } from 'react'
import { FileImage, RotateCw, Trash2, X } from 'lucide-react'
import Dropzone from '../components/Dropzone'
import Result from '../components/Result'
import SortableGrid from '../components/SortableGrid'
import { Button, Field, Notice, Panel, Segmented, TaskStatus } from '../components/ui'
import { useObjectUrl, useTask } from '../lib/hooks'
import { canvasesToPdf } from '../lib/imaging'
import { fileToCanvas, formatBytes, pdfBlob, uid } from '../lib/util'

function ImgPreview({ file, rot }) {
  const url = useObjectUrl(file)
  const swap = rot % 180 !== 0
  return (
    <div className="img-thumb" style={{ width: 150, height: 170 }}>
      {url && <img src={url} alt={file.name} style={{ transform: `rotate(${rot}deg)${swap ? ' scale(.85)' : ''}`, maxWidth: swap ? 170 : '100%', maxHeight: swap ? 150 : '100%' }} />}
    </div>
  )
}

export default function JpgToPdf() {
  const [items, setItems] = useState([])
  const [result, setResult] = useState(null)
  const [pageSize, setPageSize] = useState('a4')
  const [orientation, setOrientation] = useState('auto')
  const [margin, setMargin] = useState(18)
  const task = useTask()

  const add = (files) => {
    setResult(null)
    setItems((p) => [...p, ...files.map((file) => ({ id: uid(), file, rot: 0 }))])
  }
  const rotate = (id) => setItems((p) => p.map((x) => (x.id === id ? { ...x, rot: (x.rot + 90) % 360 } : x)))
  const remove = (id) => setItems((p) => p.filter((x) => x.id !== id))

  const build = () =>
    task.run(async ({ progress }) => {
      const canvases = []
      for (let i = 0; i < items.length; i++) {
        canvases.push(await fileToCanvas(items[i].file, { maxSize: 4200, rotate: items[i].rot }))
        progress((i + 1) / items.length / 2, `Reading image ${i + 1} of ${items.length}`)
      }
      const bytes = await canvasesToPdf(canvases, { pageSize, orientation, margin: pageSize === 'fit' ? 0 : margin, quality: 0.92 }, (p) => progress(0.5 + p / 2, 'Building PDF…'))
      setResult([{ name: 'images.pdf', blob: pdfBlob(bytes), note: `${items.length} page${items.length > 1 ? 's' : ''}` }])
    })

  if (!items.length)
    return <Dropzone accept="image/jpeg,image/png,image/webp,image/gif,image/bmp,.jpg,.jpeg,.png,.webp,.gif,.bmp" multiple onFiles={add} title="Drop your images here" hint="JPG, PNG, WebP, GIF or BMP — each image becomes a page" label="Select images" icon={FileImage} />

  if (result) return <Result title="PDF created" files={result} onReset={() => setResult(null)} resetLabel="Change settings" />

  return (
    <div className="workspace">
      <Panel
        title={`${items.length} image${items.length > 1 ? 's' : ''}`}
        actions={
          <div className="row">
            <Dropzone compact multiple accept="image/*" onFiles={add} label="Add more" />
            <Button variant="danger" size="sm" icon={Trash2} onClick={() => setItems([])}>
              Clear
            </Button>
          </div>
        }
      >
        <p className="muted small">Drag to reorder. Pages follow this order.</p>
        <SortableGrid
          items={items}
          getKey={(x) => x.id}
          onReorder={setItems}
          renderItem={(it, i) => (
            <div className="file-card">
              <span className="fc-index">{i + 1}</span>
              <button className="icon-btn fc-remove" onClick={() => remove(it.id)} aria-label={`Remove ${it.file.name}`}>
                <X size={16} />
              </button>
              <ImgPreview file={it.file} rot={it.rot} />
              <div className="fc-name" title={it.file.name}>
                {it.file.name}
              </div>
              <div className="fc-meta">{formatBytes(it.file.size)}</div>
              <button className="icon-btn" onClick={() => rotate(it.id)} aria-label="Rotate image" title="Rotate 90°">
                <RotateCw size={16} />
              </button>
            </div>
          )}
        />
      </Panel>
      <aside>
        <Panel title="Page settings">
          <Field label="Page size">
            <select value={pageSize} onChange={(e) => setPageSize(e.target.value)}>
              <option value="a4">A4 (210 × 297 mm)</option>
              <option value="letter">US Letter</option>
              <option value="legal">US Legal</option>
              <option value="a3">A3</option>
              <option value="a5">A5</option>
              <option value="fit">Same as image (no margin)</option>
            </select>
          </Field>
          {pageSize !== 'fit' && (
            <>
              <Field label="Orientation">
                <Segmented value={orientation} onChange={setOrientation} options={[{ value: 'auto', label: 'Auto' }, { value: 'portrait', label: 'Portrait' }, { value: 'landscape', label: 'Landscape' }]} />
              </Field>
              <Field label="Margin">
                <Segmented value={margin} onChange={setMargin} options={[{ value: 0, label: 'None' }, { value: 18, label: 'Small' }, { value: 40, label: 'Large' }]} />
              </Field>
            </>
          )}
          <TaskStatus task={task} />
          <Button size="lg" icon={FileImage} onClick={build} loading={task.busy}>
            Create PDF
          </Button>
        </Panel>
      </aside>
    </div>
  )
}
