import { useRef, useState } from 'react'
import { FilePlus2, Plus, UploadCloud } from 'lucide-react'
import { matchesAccept } from '../lib/util'

export default function Dropzone({
  accept,
  multiple = false,
  onFiles,
  title,
  hint,
  icon: Icon = UploadCloud,
  disabled = false,
  compact = false,
  capture,
  label,
}) {
  const inputRef = useRef(null)
  const [over, setOver] = useState(false)
  const [rejected, setRejected] = useState(0)

  const handle = (list) => {
    const all = [...list]
    const ok = all.filter((f) => matchesAccept(f, accept))
    setRejected(all.length - ok.length)
    if (ok.length) onFiles(multiple ? ok : ok.slice(0, 1))
  }

  const onDrop = (e) => {
    e.preventDefault()
    setOver(false)
    if (disabled) return
    handle(e.dataTransfer.files)
  }

  const input = (
    <input
      ref={inputRef}
      type="file"
      hidden
      accept={accept}
      multiple={multiple}
      capture={capture}
      onChange={(e) => {
        handle(e.target.files)
        e.target.value = ''
      }}
    />
  )

  if (compact) {
    return (
      <div className="dz-compact">
        <button type="button" className="btn btn-secondary btn-md" disabled={disabled} onClick={() => inputRef.current?.click()}>
          <Plus size={18} />
          <span>{label || (multiple ? 'Add more files' : 'Choose file')}</span>
        </button>
        {input}
        {rejected > 0 && <span className="dz-warn">{rejected} file(s) skipped — unsupported type</span>}
      </div>
    )
  }

  return (
    <div
      className={`dropzone ${over ? 'over' : ''} ${disabled ? 'disabled' : ''}`}
      onDragOver={(e) => {
        e.preventDefault()
        setOver(true)
      }}
      onDragLeave={() => setOver(false)}
      onDrop={onDrop}
      onClick={() => !disabled && inputRef.current?.click()}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && !disabled && inputRef.current?.click()}
    >
      <div className="dz-icon">
        <Icon size={34} />
      </div>
      <h2>{title || (multiple ? 'Drop your files here' : 'Drop your file here')}</h2>
      <p>{hint || 'or click to browse your device'}</p>
      <span className="btn btn-primary btn-lg">
        <FilePlus2 size={20} />
        <span>{label || (multiple ? 'Select files' : 'Select file')}</span>
      </span>
      {input}
      {rejected > 0 && <p className="dz-warn">{rejected} file(s) skipped — unsupported type. Accepted: {accept}</p>}
    </div>
  )
}
