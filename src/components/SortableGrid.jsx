import { useState } from 'react'

/** Drag-and-drop reorderable grid (HTML5 DnD). renderItem(item, index) returns the card contents. */
export default function SortableGrid({ items, getKey, onReorder, renderItem, className = '', disabled = false }) {
  const [drag, setDrag] = useState(null)
  const [over, setOver] = useState(null)

  const move = (from, to) => {
    if (from == null || to == null || from === to) return
    const next = items.slice()
    const [it] = next.splice(from, 1)
    next.splice(to, 0, it)
    onReorder(next)
  }

  return (
    <div className={`sortable-grid ${className}`}>
      {items.map((item, i) => (
        <div
          key={getKey(item)}
          className={`sortable ${drag === i ? 'dragging' : ''} ${over === i && drag !== i ? 'over' : ''}`}
          draggable={!disabled}
          onDragStart={(e) => {
            setDrag(i)
            e.dataTransfer.effectAllowed = 'move'
            e.dataTransfer.setData('text/plain', String(i))
          }}
          onDragOver={(e) => {
            if (drag == null) return
            e.preventDefault()
            e.dataTransfer.dropEffect = 'move'
            if (over !== i) setOver(i)
          }}
          onDrop={(e) => {
            e.preventDefault()
            move(drag, i)
            setDrag(null)
            setOver(null)
          }}
          onDragEnd={() => {
            setDrag(null)
            setOver(null)
          }}
        >
          {renderItem(item, i)}
        </div>
      ))}
    </div>
  )
}
