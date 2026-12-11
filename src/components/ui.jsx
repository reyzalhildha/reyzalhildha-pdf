import { AlertTriangle, CheckCircle2, Info, Loader2 } from 'lucide-react'

export function Button({ variant = 'primary', size = 'md', icon: Icon, loading, children, className = '', ...rest }) {
  return (
    <button
      type="button"
      {...rest}
      disabled={rest.disabled || loading}
      className={`btn btn-${variant} btn-${size} ${className}`}
    >
      {loading ? <Loader2 size={18} className="spin" /> : Icon ? <Icon size={size === 'sm' ? 15 : 18} /> : null}
      {children && <span>{children}</span>}
    </button>
  )
}

export function Field({ label, hint, children, inline = false, className = '' }) {
  return (
    <label className={`field ${inline ? 'field-inline' : ''} ${className}`}>
      {label && <span className="field-label">{label}</span>}
      {children}
      {hint && <span className="field-hint">{hint}</span>}
    </label>
  )
}

export function Segmented({ value, onChange, options, className = '' }) {
  return (
    <div className={`segmented ${className}`} role="radiogroup">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          className={value === o.value ? 'on' : ''}
          onClick={() => onChange(o.value)}
          title={o.title}
        >
          {o.icon && <o.icon size={16} />}
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function Toggle({ checked, onChange, label, hint }) {
  return (
    <label className="toggle">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span className="toggle-track" aria-hidden />
      <span className="toggle-text">
        {label}
        {hint && <small>{hint}</small>}
      </span>
    </label>
  )
}

export function Range({ label, value, onChange, min = 0, max = 100, step = 1, format = (v) => v }) {
  return (
    <label className="field">
      <span className="field-label range-label">
        {label}
        <b>{format(value)}</b>
      </span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  )
}

export function Notice({ kind = 'info', children, className = '' }) {
  const Icon = kind === 'error' ? AlertTriangle : kind === 'success' ? CheckCircle2 : Info
  return (
    <div className={`notice notice-${kind} ${className}`} role={kind === 'error' ? 'alert' : 'status'}>
      <Icon size={18} />
      <div>{children}</div>
    </div>
  )
}

export function Progress({ value, message }) {
  const indeterminate = value == null
  return (
    <div className="progress-wrap" role="progressbar" aria-valuenow={indeterminate ? undefined : Math.round(value * 100)}>
      <div className="progress">
        <div className={`progress-bar ${indeterminate ? 'indeterminate' : ''}`} style={indeterminate ? undefined : { width: `${Math.round(value * 100)}%` }} />
      </div>
      <span className="progress-msg">{message || (indeterminate ? 'Working…' : `${Math.round(value * 100)}%`)}</span>
    </div>
  )
}

/** Shows progress while busy and an error notice if the last run failed. */
export function TaskStatus({ task }) {
  return (
    <>
      {task.busy && <Progress value={task.progress} message={task.message} />}
      {task.error && <Notice kind="error">{task.error}</Notice>}
    </>
  )
}

export function Panel({ title, children, className = '', actions }) {
  return (
    <section className={`panel ${className}`}>
      {(title || actions) && (
        <header className="panel-head">
          {title && <h3>{title}</h3>}
          {actions}
        </header>
      )}
      {children}
    </section>
  )
}

export function Spinner({ label = 'Loading' }) {
  return (
    <div className="spinner-block">
      <Loader2 className="spin" size={28} />
      <span>{label}</span>
    </div>
  )
}
