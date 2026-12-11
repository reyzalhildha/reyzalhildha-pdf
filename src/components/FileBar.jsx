import { FileText, X } from 'lucide-react'
import { formatBytes } from '../lib/util'

/** Header strip describing the currently loaded file. */
export default function FileBar({ file, pages, onRemove, extra, icon: Icon = FileText }) {
  if (!file) return null
  return (
    <div className="filebar">
      <div className="filebar-icon">
        <Icon size={22} />
      </div>
      <div className="filebar-info">
        <b title={file.name}>{file.name}</b>
        <span>
          {formatBytes(file.size)}
          {pages != null ? ` · ${pages} page${pages === 1 ? '' : 's'}` : ''}
          {extra ? ` · ${extra}` : ''}
        </span>
      </div>
      {onRemove && (
        <button className="icon-btn" onClick={onRemove} title="Remove file" aria-label="Remove file">
          <X size={18} />
        </button>
      )}
    </div>
  )
}
