import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { flushSync } from 'react-dom'

const STORAGE_KEY = 'pdf-studio-theme'
const META_COLOR = { dark: '#0a0908', light: '#f6f1e9' }

const ThemeContext = createContext({ theme: 'dark', toggle: () => {}, setTheme: () => {} })

function readInitialTheme() {
  // The inline script in index.html has normally set this already (no flash on load).
  const attr = document.documentElement.dataset.theme
  if (attr === 'light' || attr === 'dark') return attr
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    if (saved === 'light' || saved === 'dark') return saved
  } catch {
    /* storage can be blocked */
  }
  return 'dark'
}

function applyTheme(theme) {
  const root = document.documentElement
  root.dataset.theme = theme
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', META_COLOR[theme])
}

const prefersReducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

export function ThemeProvider({ children }) {
  const [theme, setThemeState] = useState(readInitialTheme)

  useEffect(() => {
    applyTheme(theme)
    try {
      localStorage.setItem(STORAGE_KEY, theme)
    } catch {
      /* ignore */
    }
  }, [theme])

  // follow other tabs
  useEffect(() => {
    const onStorage = (e) => {
      if (e.key === STORAGE_KEY && (e.newValue === 'light' || e.newValue === 'dark')) setThemeState(e.newValue)
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])

  /**
   * Switch theme. When the browser supports the View Transitions API the new theme is revealed as a
   * circle growing out of `origin` (the toggle button). Otherwise a short CSS colour cross-fade is used.
   */
  const setTheme = useCallback((next, origin) => {
    const root = document.documentElement
    if (root.dataset.theme === next) return
    const commit = () => {
      applyTheme(next) // update the DOM synchronously so the "after" snapshot is correct
      flushSync(() => setThemeState(next))
    }

    if (document.startViewTransition && !prefersReducedMotion()) {
      const x = origin?.x ?? window.innerWidth - 40
      const y = origin?.y ?? 32
      const radius = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y))
      root.classList.add('theme-vt')
      const vt = document.startViewTransition(commit)
      vt.ready
        .then(() =>
          root.animate(
            { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
            { duration: 650, easing: 'cubic-bezier(0.4, 0, 0.2, 1)', pseudoElement: '::view-transition-new(root)' },
          ),
        )
        .catch(() => {})
      vt.finished.finally(() => root.classList.remove('theme-vt'))
      return
    }

    if (prefersReducedMotion()) {
      commit()
      return
    }
    root.classList.add('theme-fade')
    commit()
    window.setTimeout(() => root.classList.remove('theme-fade'), 600)
  }, [])

  const toggle = useCallback(
    (origin) => setTheme(document.documentElement.dataset.theme === 'light' ? 'dark' : 'light', origin),
    [setTheme],
  )

  const value = useMemo(() => ({ theme, toggle, setTheme }), [theme, toggle, setTheme])
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
}

export const useTheme = () => useContext(ThemeContext)
