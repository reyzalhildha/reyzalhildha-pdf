import { Suspense, useEffect } from 'react'
import { Link, Navigate, useParams } from 'react-router-dom'
import { ArrowLeft, ArrowRight } from 'lucide-react'
import { TOOLS, toolById } from '../tools.js'
import { Spinner } from './ui.jsx'

export default function ToolPage() {
  const { toolId } = useParams()
  const tool = toolById[toolId]

  useEffect(() => {
    if (tool) document.title = `${tool.name} — PDF Studio`
    return () => {
      document.title = 'PDF Studio — every PDF tool, privately in your browser'
    }
  }, [tool])

  if (!tool) return <Navigate to="/" replace />
  const Icon = tool.icon
  const Tool = tool.Component
  const related = TOOLS.filter((x) => x.category === tool.category && x.id !== tool.id).slice(0, 4)

  return (
    <div className="container tool-page">
      <Link to="/" className="back-link">
        <ArrowLeft size={16} /> All tools
      </Link>
      <header className="tool-head">
        <div className="tool-head-icon">
          <Icon size={30} />
        </div>
        <div>
          <h1>{tool.name}</h1>
          <p>{tool.desc}</p>
        </div>
      </header>

      <div className="tool-body" key={tool.id}>
        <Suspense fallback={<Spinner label="Loading tool…" />}>
          <Tool />
        </Suspense>
      </div>

      {related.length > 0 && (
        <aside className="related">
          <h2>More tools you might need</h2>
          <div className="related-grid">
            {related.map((r) => (
              <Link key={r.id} to={`/${r.id}`} className="related-card">
                <r.icon size={20} />
                <span>{r.name}</span>
                <ArrowRight size={16} />
              </Link>
            ))}
          </div>
        </aside>
      )}
    </div>
  )
}
