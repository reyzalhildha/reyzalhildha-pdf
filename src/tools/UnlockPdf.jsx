import { useState } from 'react'
import { KeyRound, LockOpen } from 'lucide-react'
import Dropzone from '../components/Dropzone'
import FileBar from '../components/FileBar'
import Result from '../components/Result'
import { Button, Field, Notice, Panel, TaskStatus } from '../components/ui'
import { useTask } from '../lib/hooks'
import { decryptPdf } from '../lib/qpdf'
import { destroyPdf, isPasswordError, openPdf } from '../lib/pdfjs'
import { baseName, friendlyError, pdfBlob, readBytes } from '../lib/util'

export default function UnlockPdf() {
  const task = useTask()
  const [file, setFile] = useState(null)
  const [bytes, setBytes] = useState(null)
  const [needsPw, setNeedsPw] = useState(false)
  const [pw, setPw] = useState('')
  const [loadError, setLoadError] = useState(null)
  const [result, setResult] = useState(null)

  const load = async (f) => {
    setLoadError(null)
    setResult(null)
    try {
      const b = await readBytes(f)
      setFile(f)
      setBytes(b)
      setPw('')
      try {
        const p = await openPdf(b)
        destroyPdf(p)
        setNeedsPw(false)
      } catch (e) {
        if (isPasswordError(e)) setNeedsPw(true)
        else throw e
      }
    } catch (e) {
      setFile(null)
      setLoadError(friendlyError(e))
    }
  }

  const unlock = () =>
    task.run(async () => {
      const out = await decryptPdf(bytes, pw)
      const p = await openPdf(out) // verify it now opens without a password
      const pages = p.numPages
      destroyPdf(p)
      setResult({ files: [{ name: `${baseName(file.name)}_unlocked.pdf`, blob: pdfBlob(out) }], pages })
    })

  const reset = () => {
    setFile(null)
    setBytes(null)
    setResult(null)
    setPw('')
    setNeedsPw(false)
  }

  if (!file)
    return (
      <>
        <Dropzone accept=".pdf,application/pdf" onFiles={(f) => load(f[0])} title="Drop the protected PDF here" label="Select PDF file" />
        {loadError && <Notice kind="error">{loadError}</Notice>}
      </>
    )

  if (result)
    return (
      <Result title="PDF unlocked" files={result.files} stats={[{ label: 'Pages', value: result.pages }]} onReset={reset} resetLabel="Unlock another PDF">
        <Notice kind="success">The new file opens without a password and has no printing, copying or editing restrictions.</Notice>
      </Result>
    )

  return (
    <>
      <FileBar file={file} onRemove={reset} extra={needsPw ? 'password required to open' : 'opens without a password'} />
      <Panel title={needsPw ? 'Enter the password' : 'Remove restrictions'}>
        {needsPw ? (
          <Field label="Document password" hint="You must know the password — this tool can’t guess or crack it.">
            <input type="password" value={pw} onChange={(e) => setPw(e.target.value)} placeholder="Password" autoFocus onKeyDown={(e) => e.key === 'Enter' && pw && unlock()} />
          </Field>
        ) : (
          <Notice>This PDF opens without a password. Unlocking will strip any editing, printing or copying restrictions it carries.</Notice>
        )}
        <TaskStatus task={task} />
        <div>
          <Button size="lg" icon={needsPw ? KeyRound : LockOpen} onClick={unlock} loading={task.busy} disabled={needsPw && !pw}>
            Unlock PDF
          </Button>
        </div>
        <p className="muted small">Only unlock files you own or have permission to modify.</p>
      </Panel>
    </>
  )
}
