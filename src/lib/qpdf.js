import createModule from '@neslinesli93/qpdf-wasm'
import qpdfWasmUrl from '@neslinesli93/qpdf-wasm/dist/qpdf.wasm?url'

/**
 * Run qpdf (compiled to WebAssembly) on a PDF.
 * `args` may reference /input.pdf and /output.pdf. Returns the output bytes.
 * A fresh instance is created for every run so a failing run never poisons the next one.
 */
export async function runQpdf(inputBytes, args) {
  let stderr = ''
  let stdout = ''
  const qpdf = await createModule({
    locateFile: () => qpdfWasmUrl,
    noInitialRun: true,
    print: (t) => (stdout += t + '\n'),
    printErr: (t) => (stderr += t + '\n'),
  })
  qpdf.FS.writeFile('/input.pdf', inputBytes)
  let code = 0
  try {
    code = qpdf.callMain(args)
  } catch (e) {
    // Emscripten signals exit() with an ExitStatus exception
    if (typeof e?.status === 'number') code = e.status
    else throw e
  }
  let out = null
  try {
    out = qpdf.FS.readFile('/output.pdf')
  } catch {
    /* no output produced */
  }
  // qpdf exit code 3 = warnings only; output is still valid
  if (!out || out.length === 0 || (code !== 0 && code !== 3)) {
    const err = new Error(stderr.trim() || stdout.trim() || `qpdf failed (exit ${code})`)
    err.qpdfCode = code
    err.wrongPassword = /invalid password/i.test(stderr)
    throw err
  }
  return out
}

export async function decryptPdf(bytes, password = '') {
  const args = ['--decrypt']
  if (password) args.push(`--password=${password}`)
  args.push('/input.pdf', '/output.pdf')
  try {
    return await runQpdf(bytes, args)
  } catch (e) {
    // qpdf exits with 2 on an error; for a decrypt run that is (almost always) a bad password
    if (e.wrongPassword || e.qpdfCode === 2) {
      const err = new Error(password ? 'Incorrect password. Please try again.' : 'This PDF needs a password to be opened.')
      err.wrongPassword = true
      throw err
    }
    throw e
  }
}

/** Lossless optimisation: recompress streams, pack objects, drop unused resources. */
export function optimizePdf(bytes) {
  return runQpdf(bytes, [
    '--recompress-flate',
    '--compression-level=9',
    '--object-streams=generate',
    '--remove-unreferenced-resources=yes',
    '--coalesce-contents',
    '/input.pdf',
    '/output.pdf',
  ])
}
