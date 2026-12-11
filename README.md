# PDF Studio

20 PDF tools in one React site. Everything runs **in the browser** — files are never uploaded.

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # static site in dist/ (works on any static host, uses HashRouter)
npm run preview
```

## Tools

Merge · Split · Compress · PDF→Word · PDF→PowerPoint · PDF→Excel · Word→PDF · PowerPoint→PDF · Excel→PDF · Edit · PDF→JPG · JPG→PDF · Sign · Watermark · Scan→PDF · Protect · Unlock · HTML→PDF · Organize · Rotate

## Stack

Vite + React 19 + react-router (HashRouter). `pdf-lib`, `pdfjs-dist`, `qpdf-wasm`, `mammoth`, `docx`, `pptxgenjs`, `xlsx`, `jszip`, `html2canvas`.
Theme colours live in `src/styles.css` (`--bg #0a0908`, `--slate #22333b`, `--cream #eae0d5`, `--tan #c6ac8f`, `--umber #5e503f`).

## Known limitations

- Protect uses RC4-128 encryption. Unlock needs the password.
- Sign adds a visible signature, not a certificate-based digital signature.
- Word/Excel/HTML → PDF produce image-based pages (text is not selectable).
- PowerPoint → PDF is best-effort (no charts, SmartArt or effects).
- PDF → Word/Excel/PowerPoint (editable) are layout heuristics; scanned PDFs get no OCR.
- Legacy `.doc` / `.ppt` are not supported (use `.docx` / `.pptx`).
