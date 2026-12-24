import { PDFDocument, degrees } from 'pdf-lib'
import * as pdfjs from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl

export type Doc = {
  id: string
  name: string
  bytes: Uint8Array
  pages: number
  size: number
  kind: 'pdf' | 'image'
  type: string
  thumb?: string
}

export const uid = () => Math.random().toString(36).slice(2, 9)

async function openPdf(bytes: Uint8Array) {
  return PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false })
}

export async function readPdf(file: File): Promise<Doc> {
  const bytes = new Uint8Array(await file.arrayBuffer())
  const doc = await openPdf(bytes)
  const pages = doc.getPageCount()
  const thumb = await pageThumb(bytes, 1, 240)
  return {
    id: uid(),
    name: file.name,
    bytes,
    pages,
    size: bytes.byteLength,
    kind: 'pdf',
    type: 'application/pdf',
    thumb
  }
}

export async function readImage(file: File): Promise<Doc> {
  const bytes = new Uint8Array(await file.arrayBuffer())
  const thumb = await imageThumb(bytes, file.type)
  return {
    id: uid(),
    name: file.name,
    bytes,
    pages: 1,
    size: bytes.byteLength,
    kind: 'image',
    type: file.type,
    thumb
  }
}

async function canvasFrom(bytes: Uint8Array, type: string) {
  const blob = new Blob([bytes as unknown as BlobPart], { type })
  const bitmap = await createImageBitmap(blob)
  const canvas = document.createElement('canvas')
  canvas.width = bitmap.width
  canvas.height = bitmap.height
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0)
  bitmap.close()
  return canvas
}

export async function imageThumb(bytes: Uint8Array, type: string, maxW = 240) {
  const canvas = await canvasFrom(bytes, type)
  const scale = Math.min(1, maxW / canvas.width)
  const out = document.createElement('canvas')
  out.width = Math.round(canvas.width * scale)
  out.height = Math.round(canvas.height * scale)
  out.getContext('2d')!.drawImage(canvas, 0, 0, out.width, out.height)
  return out.toDataURL('image/jpeg', 0.8)
}

export async function pageThumb(bytes: Uint8Array, pageNumber: number, maxW = 240) {
  const doc = await pdfjs.getDocument({ data: bytes.slice() }).promise
  try {
    const page = await doc.getPage(pageNumber)
    const base = page.getViewport({ scale: 1 })
    const viewport = page.getViewport({ scale: Math.min(2, maxW / base.width) })
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(viewport.width)
    canvas.height = Math.round(viewport.height)
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    await page.render({ canvasContext: ctx, viewport, canvas } as never).promise
    return canvas.toDataURL('image/jpeg', 0.8)
  } finally {
    void doc.destroy()
  }
}

export async function merge(docs: Doc[]) {
  const out = await PDFDocument.create()
  for (const d of docs) {
    const src = await openPdf(d.bytes)
    const pages = await out.copyPages(src, src.getPageIndices())
    for (const p of pages) out.addPage(p)
  }
  return out.save()
}

export function parseRanges(input: string, total: number) {
  const out: number[] = []
  for (const chunk of input.split(',')) {
    const part = chunk.trim()
    if (!part) continue
    const range = part.match(/^(\d+)\s*-\s*(\d+)$/)
    if (range) {
      const a = Number(range[1])
      const b = Number(range[2])
      for (let i = Math.min(a, b); i <= Math.max(a, b); i++) {
        if (i >= 1 && i <= total) out.push(i - 1)
      }
    } else if (/^\d+$/.test(part)) {
      const n = Number(part)
      if (n >= 1 && n <= total) out.push(n - 1)
    }
  }
  return Array.from(new Set(out))
}

export async function extract(bytes: Uint8Array, indices: number[]) {
  const src = await openPdf(bytes)
  const out = await PDFDocument.create()
  const pages = await out.copyPages(src, indices)
  for (const p of pages) out.addPage(p)
  return out.save()
}

export type PlacedPage = { index: number; rotate: number }

export async function rebuild(bytes: Uint8Array, placed: PlacedPage[]) {
  const src = await openPdf(bytes)
  const out = await PDFDocument.create()
  const copied = await out.copyPages(
    src,
    placed.map((p) => p.index)
  )
  copied.forEach((page, i) => {
    const extra = placed[i].rotate % 360
    if (extra) page.setRotation(degrees((page.getRotation().angle + extra) % 360))
    out.addPage(page)
  })
  return out.save()
}

export type ImageOptions = { size: 'a4' | 'fit'; margin: number }

const A4 = { w: 595.28, h: 841.89 }

export async function imagesToPdf(docs: Doc[], opts: ImageOptions) {
  const out = await PDFDocument.create()
  for (const doc of docs) {
    let embedded
    if (doc.type === 'image/png') {
      embedded = await out.embedPng(doc.bytes)
    } else if (doc.type === 'image/jpeg') {
      embedded = await out.embedJpg(doc.bytes)
    } else {
      const canvas = await canvasFrom(doc.bytes, doc.type)
      const png = canvas.toDataURL('image/png').split(',')[1]
      embedded = await out.embedPng(Uint8Array.from(atob(png), (c) => c.charCodeAt(0)))
    }

    if (opts.size === 'fit') {
      const page = out.addPage([embedded.width + opts.margin * 2, embedded.height + opts.margin * 2])
      page.drawImage(embedded, {
        x: opts.margin,
        y: opts.margin,
        width: embedded.width,
        height: embedded.height
      })
    } else {
      const page = out.addPage([A4.w, A4.h])
      const maxW = A4.w - opts.margin * 2
      const maxH = A4.h - opts.margin * 2
      const scale = Math.min(maxW / embedded.width, maxH / embedded.height, 1)
      const w = embedded.width * scale
      const h = embedded.height * scale
      page.drawImage(embedded, { x: (A4.w - w) / 2, y: (A4.h - h) / 2, width: w, height: h })
    }
  }
  return out.save()
}

export async function compress(
  bytes: Uint8Array,
  opts: { dpi: number; quality: number; onProgress?: (done: number, total: number) => void }
) {
  const doc = await pdfjs.getDocument({ data: bytes.slice() }).promise
  const out = await PDFDocument.create()
  try {
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i)
      const base = page.getViewport({ scale: 1 })
      const viewport = page.getViewport({ scale: opts.dpi / 72 })
      const canvas = document.createElement('canvas')
      canvas.width = Math.round(viewport.width)
      canvas.height = Math.round(viewport.height)
      const ctx = canvas.getContext('2d')!
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      await page.render({ canvasContext: ctx, viewport, canvas } as never).promise
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', opts.quality))
      if (!blob) continue
      const embedded = await out.embedJpg(new Uint8Array(await blob.arrayBuffer()))
      const target = out.addPage([base.width, base.height])
      target.drawImage(embedded, { x: 0, y: 0, width: base.width, height: base.height })
      opts.onProgress?.(i, doc.numPages)
    }
  } finally {
    void doc.destroy()
  }
  return out.save()
}

export function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}
