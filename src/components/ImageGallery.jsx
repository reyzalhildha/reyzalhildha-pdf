import { useEffect, useMemo } from 'react'

/** Small preview grid for image blobs: files = [{name, blob}] */
export default function ImageGallery({ files, limit = 24 }) {
  const shown = files.slice(0, limit)
  const urls = useMemo(() => shown.map((f) => URL.createObjectURL(f.blob)), [files, limit])
  useEffect(() => () => urls.forEach((u) => URL.revokeObjectURL(u)), [urls])
  return (
    <div className="gallery">
      {shown.map((f, i) => (
        <figure key={f.name}>
          <img src={urls[i]} alt={f.name} loading="lazy" />
          <figcaption>{f.name}</figcaption>
        </figure>
      ))}
      {files.length > limit && <p className="muted small">…and {files.length - limit} more</p>}
    </div>
  )
}
