import { useEffect, useMemo, useRef, useState } from 'react'
import { CheckCircle2, Download, ExternalLink, FileArchive, RotateCcw } from 'lucide-react'
import { Button } from './ui'
import { downloadBlob, formatBytes, zipBlobs } from '../lib/util'

/**
 * files: [{ name, blob, note? }]
 * stats: optional [{label, value}] shown above the files
 */
export default function Result({ files, title = 'Your file is ready', stats, onReset, resetLabel = 'Start over', zipName = 'pdf-studio.zip', children }) {
  const ref = useRef(null)
  const [zipping, setZipping] = useState(false)
  useEffect(() => {
    ref.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }, [files])

  const urls = useMemo(() => files.map((f) => URL.createObjectURL(f.blob)), [files])
  useEffect(() => () => urls.forEach((u) => URL.revokeObjectURL(u)), [urls])

  const downloadZip = async () => {
    setZipping(true)
    try {
      downloadBlob(await zipBlobs(files), zipName)
    } finally {
      setZipping(false)
    }
  }
  const canOpen = (f) => /pdf|image\//.test(f.blob.type)

  return (
    <section className="result" ref={ref}>
      <div className="result-head">
        <CheckCircle2 size={28} />
        <div>
          <h2>{title}</h2>
          <p>Processed on your device — nothing was uploaded.</p>
        </div>
      </div>
      {stats && (
        <dl className="stats">
          {stats.map((s) => (
            <div key={s.label}>
              <dt>{s.label}</dt>
              <dd>{s.value}</dd>
            </div>
          ))}
        </dl>
      )}
      {children}
      <ul className="result-files">
        {files.map((f, i) => (
          <li key={f.name + i}>
            <div className="rf-name">
              <b title={f.name}>{f.name}</b>
              <span>
                {formatBytes(f.blob.size)}
                {f.note ? ` · ${f.note}` : ''}
              </span>
            </div>
            {canOpen(f) && (
              <a className="btn btn-ghost btn-sm" href={urls[i]} target="_blank" rel="noreferrer">
                <ExternalLink size={15} />
                <span>Open</span>
              </a>
            )}
            <Button size="sm" variant={files.length === 1 ? 'primary' : 'secondary'} icon={Download} onClick={() => downloadBlob(f.blob, f.name)}>
              Download
            </Button>
          </li>
        ))}
      </ul>
      <div className="result-actions">
        {files.length > 1 && (
          <Button size="lg" icon={FileArchive} loading={zipping} onClick={downloadZip}>
            Download all (.zip)
          </Button>
        )}
        {files.length === 1 && (
          <Button size="lg" icon={Download} onClick={() => downloadBlob(files[0].blob, files[0].name)}>
            Download {files[0].name.split('.').pop().toUpperCase()}
          </Button>
        )}
        {onReset && (
          <Button size="lg" variant="ghost" icon={RotateCcw} onClick={onReset}>
            {resetLabel}
          </Button>
        )}
      </div>
    </section>
  )
}
