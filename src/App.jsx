import { Suspense, useEffect } from 'react'
import { Link, Route, Routes, useLocation } from 'react-router-dom'
import { Home as HomeIcon, ShieldCheck } from 'lucide-react'
import Home from './components/Home.jsx'
import ToolPage from './components/ToolPage.jsx'
import { Spinner } from './components/ui.jsx'
import ThemeToggle from './components/ThemeToggle.jsx'
import { TOOLS } from './tools.js'

function ScrollTop() {
  const { pathname } = useLocation()
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [pathname])
  return null
}

function Logo() {
  return (
    <Link to="/" className="logo" aria-label="PDF Studio home">
      <svg viewBox="0 0 64 64" width="34" height="34" aria-hidden>
        <rect width="64" height="64" rx="14" fill="#22333b" />
        <path d="M18 10h20l10 10v34a2 2 0 0 1-2 2H18a2 2 0 0 1-2-2V12a2 2 0 0 1 2-2z" fill="#eae0d5" />
        <path d="M38 10v10h10z" fill="#c6ac8f" />
        <rect x="22" y="30" width="20" height="4" rx="2" fill="#5e503f" />
        <rect x="22" y="38" width="20" height="4" rx="2" fill="#c6ac8f" />
        <rect x="22" y="46" width="12" height="4" rx="2" fill="#5e503f" />
      </svg>
      <span>
        PDF <em>Studio</em>
      </span>
    </Link>
  )
}

export default function App() {
  return (
    <div className="app">
      <ScrollTop />
      <header className="topbar">
        <div className="container topbar-inner">
          <Logo />
          <nav className="topnav" aria-label="Quick tools">
            {['merge-pdf', 'split-pdf', 'compress-pdf', 'edit-pdf'].map((id) => {
              const tool = TOOLS.find((x) => x.id === id)
              return (
                <Link key={id} to={`/${id}`}>
                  {tool.name}
                </Link>
              )
            })}
            <Link to="/" className="topnav-all" aria-label="All tools">
              <HomeIcon size={15} /> <span className="topnav-label">All tools</span>
            </Link>
          </nav>
          <span className="privacy-chip" title="Files are processed locally in your browser and never uploaded">
            <ShieldCheck size={15} /> 100% private
          </span>
          <ThemeToggle />
        </div>
      </header>

      <main>
        <Suspense fallback={<Spinner label="Loading tool…" />}>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/:toolId" element={<ToolPage />} />
            <Route path="*" element={<Home />} />
          </Routes>
        </Suspense>
      </main>

      <footer className="footer">
        <div className="container footer-inner">
          <Logo />
          <p>
            Every tool runs entirely in your browser using WebAssembly and JavaScript. Your documents are never sent to a server.
          </p>
          <div className="footer-links">
            {TOOLS.slice(0, 20).map((x) => (
              <Link key={x.id} to={`/${x.id}`}>
                {x.name}
              </Link>
            ))}
          </div>
        </div>
      </footer>
    </div>
  )
}
