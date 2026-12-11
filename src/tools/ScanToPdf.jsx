import { useEffect, useRef, useState } from 'react'
import { Camera, CameraOff, ImagePlus, RotateCw, ScanLine, Trash2, X } from 'lucide-react'
import Dropzone from '../components/Dropzone'
import Result from '../components/Result'
import SortableGrid from '../components/SortableGrid'
import { Button, Field, Notice, Panel, Segmented, TaskStatus } from '../components/ui'
import { useTask } from '../lib/hooks'
import { applyScanFilter, canvasesToPdf } from '../lib/imaging'
import { fileToCanvas, pdfBlob, rotateCanvas, uid } from '../lib/util'

const FILTERS = [
  { value: 'enhance', label: 'Enhanced' },
  { value: 'bw', label: 'Black & white' },
  { value: 'gray', label: 'Grayscale' },
  { value: 'original', label: 'Original' },
]

function small(src, max = 360) {
  const k = Math.min(1, max / Math.max(src.width, src.height))
  const c = document.createElement('canvas')
  c.width = Math.round(src.width * k)
  c.height = Math.round(src.height * k)
  c.getContext('2d').drawImage(src, 0, 0, c.width, c.height)
  return c
}

function ScanThumb({ scan, filter }) {
  const ref = useRef(null)
  useEffect(() => {
    const t = ref.current
    if (!t) return
    const c = applyScanFilter(small(rotateCanvas(scan.src, scan.rot)), filter)
    t.width = c.width
    t.height = c.height
    t.getContext('2d').drawImage(c, 0, 0)
  }, [scan, filter])
  return (
    <div className="img-thumb" style={{ width: 150, height: 190 }}>
      <canvas ref={ref} />
    </div>
  )
}

export default function ScanToPdf() {
  const task = useTask()
  const [scans, setScans] = useState([])
  const [filter, setFilter] = useState('enhance')
  const [cam, setCam] = useState(false)
  const [camError, setCamError] = useState(null)
  const [pageSize, setPageSize] = useState('a4')
  const [result, setResult] = useState(null)
  const videoRef = useRef(null)
  const streamRef = useRef(null)

  const stopCamera = () => {
    streamRef.current?.getTracks().forEach((t) => t.stop())
    streamRef.current = null
    setCam(false)
  }
  useEffect(() => () => streamRef.current?.getTracks().forEach((t) => t.stop()), [])

  const startCamera = async () => {
    setCamError(null)
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('Camera access is not available in this browser (it needs HTTPS or localhost).')
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1440 } }, audio: false })
      streamRef.current = stream
      setCam(true)
      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream
          videoRef.current.play().catch(() => {})
        }
      })
    } catch (e) {
      setCamError(e?.name === 'NotAllowedError' ? 'Camera permission was denied. Allow camera access in your browser, or upload photos instead.' : e?.name === 'NotFoundError' ? 'No camera was found on this device. You can upload photos instead.' : e.message)
    }
  }

  const snap = () => {
    const v = videoRef.current
    if (!v?.videoWidth) return
    const c = document.createElement('canvas')
    c.width = v.videoWidth
    c.height = v.videoHeight
    c.getContext('2d').drawImage(v, 0, 0)
    setResult(null)
    setScans((s) => [...s, { id: uid(), src: c, rot: 0 }])
  }

  const addFiles = async (files) => {
    setResult(null)
    const added = []
    for (const f of files) added.push({ id: uid(), src: await fileToCanvas(f, { maxSize: 3000 }), rot: 0 })
    setScans((s) => [...s, ...added])
  }

  const build = () =>
    task.run(async ({ progress }) => {
      const canvases = scans.map((s, i) => {
        progress(i / scans.length / 2, `Enhancing page ${i + 1}`)
        return applyScanFilter(rotateCanvas(s.src, s.rot), filter)
      })
      const bytes = await canvasesToPdf(canvases, { pageSize, orientation: 'auto', margin: pageSize === 'fit' ? 0 : 12, quality: filter === 'bw' ? 0.8 : 0.85 }, (p) => progress(0.5 + p / 2, 'Building PDF…'))
      stopCamera()
      setResult([{ name: 'scan.pdf', blob: pdfBlob(bytes), note: `${scans.length} page${scans.length > 1 ? 's' : ''}` }])
    })

  if (result)
    return (
      <Result
        title="Scan saved as PDF"
        files={result}
        onReset={() => {
          setResult(null)
        }}
        resetLabel="Edit pages"
      />
    )

  return (
    <div className="workspace">
      <div className="stack">
        {cam ? (
          <div className="camera">
            <video ref={videoRef} playsInline muted />
            <button className="shutter" onClick={snap} aria-label="Take photo" />
          </div>
        ) : scans.length === 0 ? (
          <Dropzone accept="image/*" multiple onFiles={addFiles} title="Scan or upload document photos" hint="Use your camera below, or drop photos of your documents here" label="Upload photos" icon={ScanLine} />
        ) : null}

        <div className="row">
          {cam ? (
            <Button variant="secondary" icon={CameraOff} onClick={stopCamera}>
              Close camera
            </Button>
          ) : (
            <Button icon={Camera} onClick={startCamera}>
              Open camera
            </Button>
          )}
          {scans.length > 0 && <Dropzone compact multiple accept="image/*" onFiles={addFiles} label="Upload photos" />}
        </div>
        {camError && <Notice kind="error">{camError}</Notice>}

        {scans.length > 0 && (
          <Panel
            title={`${scans.length} page${scans.length > 1 ? 's' : ''}`}
            actions={
              <Button variant="danger" size="sm" icon={Trash2} onClick={() => setScans([])}>
                Clear
              </Button>
            }
          >
            <p className="muted small">Drag to reorder. Corners are not auto-cropped — frame the page closely when you shoot.</p>
            <SortableGrid
              items={scans}
              getKey={(s) => s.id}
              onReorder={setScans}
              renderItem={(s, i) => (
                <div className="file-card">
                  <span className="fc-index">{i + 1}</span>
                  <button className="icon-btn fc-remove" onClick={() => setScans((p) => p.filter((x) => x.id !== s.id))} aria-label="Delete page">
                    <X size={16} />
                  </button>
                  <ScanThumb scan={s} filter={filter} />
                  <button className="icon-btn" onClick={() => setScans((p) => p.map((x) => (x.id === s.id ? { ...x, rot: (x.rot + 90) % 360 } : x)))} aria-label="Rotate" title="Rotate 90°">
                    <RotateCw size={16} />
                  </button>
                </div>
              )}
            />
          </Panel>
        )}
      </div>

      <aside>
        <Panel title="Scan settings">
          <Field label="Look">
            <Segmented value={filter} onChange={setFilter} options={FILTERS} />
          </Field>
          <Field label="Page size">
            <select value={pageSize} onChange={(e) => setPageSize(e.target.value)}>
              <option value="a4">A4</option>
              <option value="letter">US Letter</option>
              <option value="fit">Same as photo</option>
            </select>
          </Field>
          <TaskStatus task={task} />
          <Button size="lg" icon={ImagePlus} onClick={build} loading={task.busy} disabled={!scans.length}>
            Save as PDF
          </Button>
          <p className="muted small">“Black &amp; white” gives the crispest text and the smallest files.</p>
        </Panel>
      </aside>
    </div>
  )
}
