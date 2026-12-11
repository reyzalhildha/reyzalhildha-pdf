import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowUpRight, Cpu, Search, ShieldCheck, UserX, Zap } from 'lucide-react'
import { CATEGORIES, TOOLS } from '../tools.js'

export default function Home() {
  const [cat, setCat] = useState('all')
  const [q, setQ] = useState('')
  const searchRef = useRef(null)

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === '/' && document.activeElement?.tagName !== 'INPUT') {
        e.preventDefault()
        searchRef.current?.focus()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const list = useMemo(() => {
    const s = q.trim().toLowerCase()
    return TOOLS.filter((t) => (cat === 'all' || t.category === cat) && (!s || `${t.name} ${t.desc} ${t.keywords}`.toLowerCase().includes(s)))
  }, [cat, q])

  return (
    <>
      <section className="hero">
        <div className="container">
          <span className="eyebrow">20 tools · free · no sign-up</span>
          <h1>
            Every PDF tool you need,
            <br />
            <em>kept private on your device.</em>
          </h1>
          <p className="hero-sub">
            Merge, split, compress, convert, edit, sign and protect PDFs. Files are processed right in your browser — they are never uploaded anywhere.
          </p>
          <div className="search">
            <Search size={20} />
            <input
              ref={searchRef}
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search tools — try “compress”, “word” or “sign”"
              aria-label="Search tools"
            />
            <kbd>/</kbd>
          </div>
        </div>
      </section>

      <section className="container tools-section">
        <div className="cat-tabs" role="tablist">
          {CATEGORIES.map((c) => (
            <button key={c.id} role="tab" aria-selected={cat === c.id} className={cat === c.id ? 'on' : ''} onClick={() => setCat(c.id)}>
              {c.label}
            </button>
          ))}
        </div>

        {list.length === 0 ? (
          <p className="empty">No tool matches “{q}”. Try another word.</p>
        ) : (
          <div className="tool-grid">
            {list.map((t) => (
              <Link key={t.id} to={`/${t.id}`} className="tool-card">
                <span className="tool-num">{String(t.n).padStart(2, '0')}</span>
                <div className="tool-card-icon">
                  <t.icon size={26} />
                </div>
                <h2>{t.name}</h2>
                <p>{t.desc}</p>
                <ArrowUpRight className="tool-card-arrow" size={20} />
              </Link>
            ))}
          </div>
        )}
      </section>

      <section className="container features">
        <div>
          <ShieldCheck size={26} />
          <h3>Private by design</h3>
          <p>Your documents stay on your device. There is no upload, no account and no server copy to worry about.</p>
        </div>
        <div>
          <Zap size={26} />
          <h3>Instant &amp; unlimited</h3>
          <p>No queues and no file-size limits beyond your device’s memory. Process as many files as you like.</p>
        </div>
        <div>
          <UserX size={26} />
          <h3>No account needed</h3>
          <p>Open a tool, drop in a file, download the result. No sign-up, no watermarks added to your documents.</p>
        </div>
        <div>
          <Cpu size={26} />
          <h3>Powered by open tech</h3>
          <p>Built on pdf-lib, PDF.js, qpdf (WebAssembly) and other proven open-source libraries.</p>
        </div>
      </section>
    </>
  )
}
