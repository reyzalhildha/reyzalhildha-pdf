import { Moon, Sun } from 'lucide-react'
import { useTheme } from '../lib/theme.jsx'

/** Sun / moon switch for the top bar. The sun and moon icons swap with a rotate + scale + fade. */
export default function ThemeToggle() {
  const { theme, toggle } = useTheme()
  const isLight = theme === 'light'
  const label = isLight ? 'Switch to dark mode' : 'Switch to light mode'

  const onClick = (e) => {
    const r = e.currentTarget.getBoundingClientRect()
    toggle({ x: r.left + r.width / 2, y: r.top + r.height / 2 })
  }

  return (
    <button type="button" className="theme-toggle" data-theme-state={theme} onClick={onClick} aria-label={label} title={label} role="switch" aria-checked={isLight}>
      <span className="theme-toggle-thumb" aria-hidden>
        <Sun className="ico ico-sun" size={16} strokeWidth={2.2} />
        <Moon className="ico ico-moon" size={16} strokeWidth={2.2} />
      </span>
      <Sun className="track-ico track-sun" size={13} aria-hidden />
      <Moon className="track-ico track-moon" size={13} aria-hidden />
    </button>
  )
}
