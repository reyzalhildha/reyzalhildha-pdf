import { useState } from 'react'
import { encryptPDF } from '@pdfsmaller/pdf-encrypt-lite'
import { Eye, EyeOff, Lock } from 'lucide-react'
import Dropzone from '../components/Dropzone'
import FileBar from '../components/FileBar'
import Result from '../components/Result'
import { Button, Field, Notice, Panel, TaskStatus, Toggle } from '../components/ui'
import { usePdfDoc, useTask } from '../lib/hooks'
import { destroyPdf, openPdf, isPasswordError } from '../lib/pdfjs'
import { baseName, pdfBlob } from '../lib/util'

const randomPassword = () => {
  const a = new Uint8Array(18)
  crypto.getRandomValues(a)
  return [...a].map((b) => 'abcdefghjkmnpqrstuvwxyz23456789'[b % 31]).join('')
}

export default function ProtectPdf() {
  const doc = usePdfDoc()
  const task = useTask()
  const [pw, setPw] = useState('')
  const [pw2, setPw2] = useState('')
  const [owner, setOwner] = useState('')
  const [show, setShow] = useState(false)
  const [perm, setPerm] = useState({ print: true, copy: true, modify: true, annotate: true })
  const [result, setResult] = useState(null)

  const mismatch = pw2 && pw !== pw2
  const restricted = Object.values(perm).some((v) => !v)

  const protect = () =>
    task.run(async () => {
      const ownerPw = owner || (restricted ? randomPassword() : pw)
      const out = await encryptPDF(doc.bytes, pw, {
        ownerPassword: ownerPw,
        allowPrinting: perm.print,
        allowHighQualityPrint: perm.print,
        allowCopying: perm.copy,
        allowExtraction: perm.copy,
        allowModifying: perm.modify,
        allowAssembly: perm.modify,
        allowAnnotating: perm.annotate,
        allowFillingForms: perm.annotate,
      })
      // Self-check: the result must demand a password, and the password must open it.
      let demands = false
      try {
        const t = await openPdf(out)
        destroyPdf(t)
      } catch (e) {
        demands = isPasswordError(e)
      }
      if (!demands) throw new Error('Encryption could not be verified. Please try again.')
      const t2 = await openPdf(out, pw)
      destroyPdf(t2)
      setResult([{ name: `${baseName(doc.file.name)}_protected.pdf`, blob: pdfBlob(out), note: 'password protected' }])
    })

  if (!doc.file || !doc.pdf)
    return (
      <>
        <Dropzone accept=".pdf,application/pdf" onFiles={(f) => doc.load(f[0])} title="Drop the PDF you want to protect" label="Select PDF file" disabled={doc.loading} />
        {doc.loading && <TaskStatus task={{ busy: true, progress: null, message: 'Opening PDF…' }} />}
        {doc.error && <Notice kind="error">{doc.error}</Notice>}
      </>
    )

  const reset = () => {
    setResult(null)
    setPw('')
    setPw2('')
    doc.clear()
  }

  if (result)
    return (
      <Result title="PDF protected" files={result} onReset={reset} resetLabel="Protect another PDF">
        <Notice kind="info">Remember your password — it cannot be recovered. Keep your original file somewhere safe.</Notice>
      </Result>
    )

  return (
    <>
      <FileBar file={doc.file} pages={doc.numPages} onRemove={reset} />
      <div className="workspace">
        <Panel title="Set a password">
          <Field label="Password to open the PDF">
            <div className="row" style={{ flexWrap: 'nowrap' }}>
              <input type={show ? 'text' : 'password'} value={pw} onChange={(e) => setPw(e.target.value)} placeholder="Enter a password" autoComplete="new-password" />
              <button className="icon-btn" onClick={() => setShow((s) => !s)} aria-label={show ? 'Hide password' : 'Show password'}>
                {show ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </Field>
          <Field label="Repeat password" hint={mismatch ? 'Passwords do not match' : undefined}>
            <input type={show ? 'text' : 'password'} value={pw2} onChange={(e) => setPw2(e.target.value)} placeholder="Repeat the password" autoComplete="new-password" />
          </Field>
          <TaskStatus task={task} />
          <div>
            <Button size="lg" icon={Lock} onClick={protect} loading={task.busy} disabled={!pw || pw !== pw2}>
              Protect PDF
            </Button>
          </div>
        </Panel>

        <aside>
          <Panel title="Permissions">
            <p className="muted small">People who open the PDF with the password can only do what you allow here.</p>
            <div className="stack">
              <Toggle checked={perm.print} onChange={(v) => setPerm({ ...perm, print: v })} label="Allow printing" />
              <Toggle checked={perm.copy} onChange={(v) => setPerm({ ...perm, copy: v })} label="Allow copying text & images" />
              <Toggle checked={perm.modify} onChange={(v) => setPerm({ ...perm, modify: v })} label="Allow editing & page changes" />
              <Toggle checked={perm.annotate} onChange={(v) => setPerm({ ...perm, annotate: v })} label="Allow comments & form filling" />
            </div>
            {restricted && (
              <Field label="Owner password (optional)" hint="Lets you lift the restrictions later. Left empty, a random one is generated and discarded.">
                <input type="text" value={owner} onChange={(e) => setOwner(e.target.value)} placeholder="Optional" autoComplete="off" />
              </Field>
            )}
            <Notice>Uses 128-bit RC4 encryption, which every PDF reader understands. Restrictions are honoured by well-behaved readers only.</Notice>
          </Panel>
        </aside>
      </div>
    </>
  )
}
