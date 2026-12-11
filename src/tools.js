import { lazy } from 'react'
import {
  Code2,
  FileImage,
  FilePenLine,
  FileSpreadsheet,
  FileText,
  FileType,
  Images,
  LayoutGrid,
  Lock,
  LockOpen,
  Merge,
  Minimize2,
  Presentation,
  RotateCw,
  ScanLine,
  Signature,
  Split,
  Stamp,
} from 'lucide-react'

export const CATEGORIES = [
  { id: 'all', label: 'All tools' },
  { id: 'organize', label: 'Organize' },
  { id: 'optimize', label: 'Optimize' },
  { id: 'to-pdf', label: 'Convert to PDF' },
  { id: 'from-pdf', label: 'Convert from PDF' },
  { id: 'edit', label: 'Edit & Sign' },
  { id: 'security', label: 'Security' },
]

const t = (n, id, name, desc, icon, category, load, keywords = '') => ({
  n,
  id,
  name,
  desc,
  icon,
  category,
  keywords,
  Component: lazy(load),
})

// Order follows the product brief (1–20).
export const TOOLS = [
  t(1, 'merge-pdf', 'Merge PDF', 'Combine several PDFs into one document, in the order you choose.', Merge, 'organize', () => import('./tools/MergePdf.jsx'), 'combine join append'),
  t(2, 'split-pdf', 'Split PDF', 'Separate one page or a whole set for easy conversion into independent PDF files.', Split, 'organize', () => import('./tools/SplitPdf.jsx'), 'extract separate pages range'),
  t(3, 'compress-pdf', 'Compress PDF', 'Reduce the file size of your PDF while keeping it readable.', Minimize2, 'optimize', () => import('./tools/CompressPdf.jsx'), 'reduce size smaller shrink optimize'),
  t(4, 'pdf-to-word', 'PDF to Word', 'Turn your PDF into an editable Word document (.docx).', FileText, 'from-pdf', () => import('./tools/PdfToWord.jsx'), 'docx doc convert'),
  t(5, 'pdf-to-powerpoint', 'PDF to PowerPoint', 'Turn each PDF page into a PowerPoint slide (.pptx).', Presentation, 'from-pdf', () => import('./tools/PdfToPowerpoint.jsx'), 'pptx ppt slides convert'),
  t(6, 'pdf-to-excel', 'PDF to Excel', 'Pull tables and data from a PDF into an Excel spreadsheet (.xlsx).', FileSpreadsheet, 'from-pdf', () => import('./tools/PdfToExcel.jsx'), 'xlsx xls table data convert'),
  t(7, 'word-to-pdf', 'Word to PDF', 'Convert a Word document (.docx) into a PDF.', FileType, 'to-pdf', () => import('./tools/WordToPdf.jsx'), 'docx doc convert'),
  t(8, 'powerpoint-to-pdf', 'PowerPoint to PDF', 'Convert a PowerPoint presentation (.pptx) into a PDF.', Presentation, 'to-pdf', () => import('./tools/PowerpointToPdf.jsx'), 'pptx ppt slides convert'),
  t(9, 'excel-to-pdf', 'Excel to PDF', 'Convert Excel spreadsheets (.xlsx, .xls, .csv) into a PDF.', FileSpreadsheet, 'to-pdf', () => import('./tools/ExcelToPdf.jsx'), 'xlsx xls csv convert sheet'),
  t(10, 'edit-pdf', 'Edit PDF', 'Add text, images, shapes, highlights and freehand drawings to your PDF.', FilePenLine, 'edit', () => import('./tools/EditPdf.jsx'), 'annotate text draw highlight whiteout'),
  t(11, 'pdf-to-jpg', 'PDF to JPG', 'Convert every PDF page into a JPG (or PNG) image.', FileImage, 'from-pdf', () => import('./tools/PdfToJpg.jsx'), 'image picture png convert'),
  t(12, 'jpg-to-pdf', 'JPG to PDF', 'Turn JPG, PNG, WebP and other images into a PDF.', Images, 'to-pdf', () => import('./tools/JpgToPdf.jsx'), 'image picture png convert'),
  t(13, 'sign-pdf', 'Sign PDF', 'Draw, type or upload your signature and place it on the page.', Signature, 'edit', () => import('./tools/SignPdf.jsx'), 'signature initials date'),
  t(14, 'watermark', 'Watermark', 'Stamp text or an image over your PDF pages.', Stamp, 'edit', () => import('./tools/Watermark.jsx'), 'stamp confidential draft logo'),
  t(15, 'scan-to-pdf', 'Scan to PDF', 'Capture documents with your camera and save them as a clean PDF.', ScanLine, 'to-pdf', () => import('./tools/ScanToPdf.jsx'), 'camera scanner photo document'),
  t(16, 'protect-pdf', 'Protect PDF', 'Encrypt your PDF with a password and control what others can do.', Lock, 'security', () => import('./tools/ProtectPdf.jsx'), 'password encrypt lock secure'),
  t(17, 'unlock-pdf', 'Unlock PDF', 'Remove the password and restrictions from a PDF.', LockOpen, 'security', () => import('./tools/UnlockPdf.jsx'), 'password decrypt remove restrictions'),
  t(18, 'html-to-pdf', 'HTML to PDF', 'Convert HTML code or an .html file into a PDF.', Code2, 'to-pdf', () => import('./tools/HtmlToPdf.jsx'), 'web page code convert'),
  t(19, 'organize-pdf', 'Organize PDF', 'Reorder, delete, duplicate and rotate pages, or add blank ones.', LayoutGrid, 'organize', () => import('./tools/OrganizePdf.jsx'), 'reorder delete pages arrange sort'),
  t(20, 'rotate-pdf', 'Rotate PDF', 'Rotate individual pages or the whole document permanently.', RotateCw, 'organize', () => import('./tools/RotatePdf.jsx'), 'turn flip orientation'),
]

export const toolById = Object.fromEntries(TOOLS.map((x) => [x.id, x]))
