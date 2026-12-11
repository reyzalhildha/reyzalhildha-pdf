import { useCallback, useEffect, useRef, useState } from 'react'
import { destroyPdf, openPdf } from './pdfjs'
import { friendlyError, readBytes } from './util'

/** Run an async job with busy / progress / error state. */
export function useTask() {
  const [state, setState] = useState({ busy: false, progress: null, message: '', error: null })
  const alive = useRef(true)
  useEffect(() => {
    alive.current = true // (re)armed on mount so React StrictMode's simulated unmount can't leave it false
    return () => {
      alive.current = false
    }
  }, [])

  const run = useCallback(async (fn) => {
    setState({ busy: true, progress: null, message: '', error: null })
    try {
      const res = await fn({
        progress: (p, message) => alive.current && setState((s) => ({ ...s, progress: p, message: message ?? s.message })),
      })
      alive.current && setState({ busy: false, progress: null, message: '', error: null })
      return res
    } catch (e) {
      console.error(e)
      alive.current && setState({ busy: false, progress: null, message: '', error: friendlyError(e) })
      return undefined
    }
  }, [])
  const setError = useCallback((error) => setState((s) => ({ ...s, error })), [])
  return { ...state, run, setError }
}

/** Load a single PDF chosen by the user and open it in pdf.js. */
export function usePdfDoc() {
  const [state, setState] = useState({ file: null, bytes: null, pdf: null, numPages: 0, loading: false, error: null })
  const pdfRef = useRef(null)

  const clear = useCallback(() => {
    destroyPdf(pdfRef.current)
    pdfRef.current = null
    setState({ file: null, bytes: null, pdf: null, numPages: 0, loading: false, error: null })
  }, [])

  const load = useCallback(async (file) => {
    destroyPdf(pdfRef.current)
    pdfRef.current = null
    setState({ file, bytes: null, pdf: null, numPages: 0, loading: true, error: null })
    try {
      const bytes = await readBytes(file)
      const pdf = await openPdf(bytes)
      pdfRef.current = pdf
      setState({ file, bytes, pdf, numPages: pdf.numPages, loading: false, error: null })
    } catch (e) {
      console.error(e)
      setState({ file: null, bytes: null, pdf: null, numPages: 0, loading: false, error: friendlyError(e) })
    }
  }, [])

  useEffect(() => () => destroyPdf(pdfRef.current), [])
  return { ...state, load, clear }
}

export function useObjectUrl(blob) {
  const [url, setUrl] = useState(null)
  useEffect(() => {
    if (!blob) return setUrl(null)
    const u = URL.createObjectURL(blob)
    setUrl(u)
    return () => URL.revokeObjectURL(u)
  }, [blob])
  return url
}

/** Visible-once observer, used for lazy thumbnails. */
export function useInView(ref, rootMargin = '300px') {
  const [seen, setSeen] = useState(false)
  useEffect(() => {
    if (seen || !ref.current) return
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) {
          setSeen(true)
          io.disconnect()
        }
      },
      { rootMargin },
    )
    io.observe(ref.current)
    return () => io.disconnect()
  }, [ref, rootMargin, seen])
  return seen
}
