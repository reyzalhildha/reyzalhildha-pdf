// Copies pdf.js runtime assets (CMaps, standard fonts, wasm decoders) into /public
import { cpSync, mkdirSync, rmSync, existsSync } from 'node:fs'
import { resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..')
const src = resolve(root, 'node_modules/pdfjs-dist')
const dest = resolve(root, 'public/pdfjs')

if (!existsSync(src)) {
  console.warn('[copy-assets] pdfjs-dist not installed yet, skipping')
  process.exit(0)
}
rmSync(dest, { recursive: true, force: true })
mkdirSync(dest, { recursive: true })
for (const dir of ['cmaps', 'standard_fonts', 'wasm', 'iccs']) {
  if (existsSync(resolve(src, dir))) cpSync(resolve(src, dir), resolve(dest, dir), { recursive: true })
}
console.log('[copy-assets] pdf.js assets copied to public/pdfjs')
