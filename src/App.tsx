import { useEffect, useMemo, useRef, useState } from 'react'
import type { Lang, Theme } from './store-types'
import { fmtInt, strings, type T } from './i18n'
import * as P from './lib/pdf'

type Tool = 'merge' | 'split' | 'organize' | 'images' | 'compress'
type Result = { id: string; name: string; url: string; size: number; base?: number }

const TOOLS: { id: Tool; index: string; needs: 'pdf' | 'image' | 'any' }[] = [
  { id: 'merge', index: '01', needs: 'pdf' },
  { id: 'split', index: '02', needs: 'pdf' },
  { id: 'organize', index: '03', needs: 'pdf' },
  { id: 'images', index: '04', needs: 'image' },
  { id: 'compress', index: '05', needs: 'pdf' }
]

export default function App() {
  const [lang, setLang] = useState<Lang>('en')
  const [theme, setTheme] = useState<Theme>(() =>
    window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
  )
  const [docs, setDocs] = useState<P.Doc[]>([])
  const [tool, setTool] = useState<Tool>('merge')
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [results, setResults] = useState<Result[]>([])
  const [activeId, setActiveId] = useState<string | null>(null)

  const [ranges, setRanges] = useState('')
  const [each, setEach] = useState(false)
  const [placed, setPlaced] = useState<P.PlacedPage[] | null>(null)
  const [thumbs, setThumbs] = useState<Record<number, string>>({})
  const [pageSize, setPageSize] = useState<'a4' | 'fit'>('a4')
  const [margin, setMargin] = useState(24)
  const [quality, setQuality] = useState<'low' | 'medium' | 'high'>('medium')
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)

  const inputRef = useRef<HTMLInputElement>(null)
  const t: T = (k) => strings[lang][k] ?? k

  const pdfDocs = useMemo(() => docs.filter((d) => d.kind === 'pdf'), [docs])
  const imgDocs = useMemo(() => docs.filter((d) => d.kind === 'image'), [docs])
  const active = useMemo(() => pdfDocs.find((d) => d.id === activeId) ?? pdfDocs[0] ?? null, [pdfDocs, activeId])

  useEffect(() => {
    const el = document.documentElement
    el.dataset.theme = theme
    el.lang = lang
    el.dir = lang === 'ar' ? 'rtl' : 'ltr'
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute('content', theme === 'dark' ? '#121110' : '#F4F0E8')
  }, [theme, lang])

  useEffect(() => {
    setResults((old) => {
      old.forEach((r) => URL.revokeObjectURL(r.url))
      return []
    })
    setError(null)
  }, [docs.length, tool])

  useEffect(() => {
    if (tool !== 'organize' || !active) return
    setPlaced(active ? Array.from({ length: active.pages }, (_, i) => ({ index: i, rotate: 0 })) : null)
    setThumbs({})
  }, [tool, active])

  useEffect(() => {
    if (tool !== 'organize' || !active) return
    let cancelled = false
    ;(async () => {
      for (let i = 0; i < active.pages; i++) {
        if (cancelled) return
        const url = await P.pageThumb(active.bytes, i + 1, 200)
        if (cancelled) return
        setThumbs((m) => ({ ...m, [i]: url }))
      }
    })()
    return () => {
      cancelled = true
    }
  }, [tool, active])

  async function addFiles(list: FileList | File[]) {
    setError(null)
    const incoming: P.Doc[] = []
    for (const file of Array.from(list)) {
      try {
        const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')
        if (isPdf) incoming.push(await P.readPdf(file))
        else if (file.type.startsWith('image/')) incoming.push(await P.readImage(file))
      } catch {
        setError(t('password'))
      }
    }
    if (!incoming.length) return
    setDocs((d) => [...d, ...incoming])
    setActiveId((id) => id ?? incoming.find((x) => x.kind === 'pdf')?.id ?? null)
    if (incoming.some((d) => d.kind === 'image') && !pdfDocs.length) setTool('images')
  }

  function removeDoc(id: string) {
    setDocs((d) => d.filter((x) => x.id !== id))
    setActiveId((cur) => (cur === id ? null : cur))
  }

  function moveDoc(id: string, delta: number) {
    setDocs((d) => {
      const i = d.findIndex((x) => x.id === id)
      const j = i + delta
      if (i < 0 || j < 0 || j >= d.length) return d
      const next = [...d]
      ;[next[i], next[j]] = [next[j], next[i]]
      return next
    })
  }

  function pushResult(name: string, bytes: Uint8Array, base?: number) {
    const blob = new Blob([bytes as unknown as BlobPart], { type: 'application/pdf' })
    setResults((r) => [...r, { id: P.uid(), name, url: URL.createObjectURL(blob), size: blob.size, base }])
  }

  async function run(label: string, fn: () => Promise<void>) {
    setBusy(label)
    setError(null)
    try {
      await fn()
    } catch {
      setError(t('error'))
    } finally {
      setBusy(null)
      setProgress(null)
    }
  }

  const doMerge = () =>
    run(t('merge_btn'), async () => {
      if (pdfDocs.length < 2) throw new Error('need two')
      pushResult('merged.pdf', await P.merge(pdfDocs))
    })

  const doSplit = () =>
    run(t('split_btn'), async () => {
      if (!active) throw new Error('no pdf')
      if (each) {
        for (let i = 0; i < active.pages; i++) {
          pushResult(`${active.name.replace(/\.pdf$/i, '')}-p${i + 1}.pdf`, await P.extract(active.bytes, [i]))
        }
        return
      }
      const indices = P.parseRanges(ranges, active.pages)
      if (!indices.length) throw new Error('no pages')
      pushResult(`${active.name.replace(/\.pdf$/i, '')}-pages.pdf`, await P.extract(active.bytes, indices))
    })

  const doOrganize = () =>
    run(t('save_btn'), async () => {
      if (!active || !placed || !placed.length) throw new Error('empty')
      pushResult(`${active.name.replace(/\.pdf$/i, '')}-arranged.pdf`, await P.rebuild(active.bytes, placed))
    })

  const doImages = () =>
    run(t('images_btn'), async () => {
      if (!imgDocs.length) throw new Error('no images')
      pushResult('images.pdf', await P.imagesToPdf(imgDocs, { size: pageSize, margin }))
    })

  const doCompress = () =>
    run(t('compress_btn'), async () => {
      if (!active) throw new Error('no pdf')
      const preset = {
        low: { dpi: 72, quality: 0.55 },
        medium: { dpi: 110, quality: 0.72 },
        high: { dpi: 150, quality: 0.85 }
      }[quality]
      setProgress({ done: 0, total: active.pages })
      const bytes = await P.compress(active.bytes, {
        ...preset,
        onProgress: (done, total) => setProgress({ done, total })
      })
      pushResult(`${active.name.replace(/\.pdf$/i, '')}-compressed.pdf`, bytes, active.size)
    })

  const toolEnabled = (need: 'pdf' | 'image' | 'any') =>
    need === 'pdf' ? pdfDocs.length > 0 : need === 'image' ? imgDocs.length > 0 : docs.length > 0

  const primary =
    tool === 'merge' ? doMerge : tool === 'split' ? doSplit : tool === 'organize' ? doOrganize : tool === 'images' ? doImages : doCompress

  return (
    <div className="relative z-10 flex min-h-full flex-col">
      <div className="mx-auto w-full max-w-[1080px] flex-1 px-6 pb-14 pt-7 md:px-10 md:pt-10">
        <header className="flex items-center justify-between">
          <div className="flex items-baseline gap-2">
            <span className="display text-[30px] leading-none md:text-[34px]">pdf</span>
            <span className="inline-block h-[6px] w-[6px] rounded-full" style={{ background: 'var(--accent)' }} aria-hidden="true" />
            <span className="hidden text-[10px] uppercase tracking-[0.16em] text-[var(--muted)] sm:block">{t('tagline')}</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setLang(lang === 'en' ? 'ar' : 'en')}
              className="tap rounded-full border border-[var(--line)] px-3 py-1.5 text-[11px] tracking-[0.1em] hover:bg-[var(--paper-2)]"
              aria-label={lang === 'en' ? 'التبديل للعربية' : 'Switch to English'}
            >
              {lang === 'en' ? 'ع' : 'EN'}
            </button>
            <button
              onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
              className="tap rounded-full border border-[var(--line)] px-3 py-1.5 text-[11px] tracking-[0.1em] hover:bg-[var(--paper-2)]"
              aria-label={theme === 'dark' ? t('light') : t('dark')}
            >
              {theme === 'dark' ? t('light') : t('dark')}
            </button>
          </div>
        </header>

        {docs.length === 0 ? (
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault()
              void addFiles(e.dataTransfer.files)
            }}
            className="rise mt-14 flex min-h-[320px] flex-col items-center justify-center border border-dashed px-6 py-16 text-center md:mt-20"
            style={{ borderColor: 'var(--line)' }}
          >
            <p className="display text-[34px] leading-tight md:text-[44px]">{t('drop_title')}</p>
            <p className="mt-3 max-w-[420px] text-[13px] leading-relaxed text-[var(--muted)]">{t('drop_sub')}</p>
            <button
              onClick={() => inputRef.current?.click()}
              className="tap mt-8 rounded-full px-8 py-3.5 text-[11.5px] uppercase tracking-[0.18em]"
              style={{ background: 'var(--ink)', color: 'var(--paper)' }}
            >
              {t('add')}
            </button>
          </div>
        ) : (
          <>
            <div className="mt-9 flex items-stretch gap-3 overflow-x-auto pb-2">
              {docs.map((d) => (
                <div
                  key={d.id}
                  className="relative w-[150px] shrink-0 border p-2"
                  style={{ borderColor: 'var(--line)', background: 'var(--paper-2)' }}
                >
                  <div className="relative h-[120px] overflow-hidden" style={{ background: 'var(--paper)' }}>
                    {d.thumb ? (
                      <img src={d.thumb} alt="" className="h-full w-full object-contain" />
                    ) : (
                      <div className="grid h-full place-items-center text-[10px] uppercase tracking-[0.14em] text-[var(--muted)]">
                        {d.kind}
                      </div>
                    )}
                  </div>
                  <p className="mt-2 truncate text-[11.5px]" title={d.name}>
                    {d.name}
                  </p>
                  <p className="flex items-center gap-1 text-[10px] text-[var(--muted)]">
                    <span>{d.kind === 'pdf' ? `${fmtInt(lang, d.pages)} ${t('pages')}` : t('page')}</span>
                    <span aria-hidden="true">·</span>
                    <span dir="ltr">{P.formatSize(d.size)}</span>
                  </p>
                  <div className="mt-1 flex items-center justify-between">
                    <button onClick={() => removeDoc(d.id)} className="tap text-[10px] text-[var(--muted)] hover:text-[var(--accent)]">
                      {t('remove')}
                    </button>
                    {tool === 'merge' && (
                      <span className="flex gap-1">
                        <button onClick={() => moveDoc(d.id, -1)} aria-label={t('move_left')} className="tap text-[11px] text-[var(--muted)] hover:text-[var(--ink)]">
                          {lang === 'ar' ? '→' : '←'}
                        </button>
                        <button onClick={() => moveDoc(d.id, 1)} aria-label={t('move_right')} className="tap text-[11px] text-[var(--muted)] hover:text-[var(--ink)]">
                          {lang === 'ar' ? '←' : '→'}
                        </button>
                      </span>
                    )}
                  </div>
                </div>
              ))}
              <button
                onClick={() => inputRef.current?.click()}
                className="tap grid w-[150px] shrink-0 place-items-center border border-dashed text-[11px] uppercase tracking-[0.16em] text-[var(--muted)] hover:text-[var(--ink)]"
                style={{ borderColor: 'var(--line)' }}
              >
                + {t('add')}
              </button>
            </div>

            <div className="mt-9 flex flex-nowrap items-center gap-x-6 overflow-x-auto border-b border-[var(--line)] pb-3">
              {TOOLS.map((item) => {
                const on = tool === item.id
                const enabled = toolEnabled(item.needs)
                return (
                  <button
                    key={item.id}
                    onClick={() => enabled && setTool(item.id)}
                    disabled={!enabled}
                    aria-pressed={on}
                    className="tap flex items-baseline gap-1.5 whitespace-nowrap text-[11px] uppercase tracking-[0.16em] disabled:opacity-35"
                    style={{ color: on ? 'var(--ink)' : 'var(--muted)' }}
                  >
                    <span className="text-[9px] tabular-nums">{item.index}</span>
                    {t(item.id)}
                    <span className="h-px w-full" />
                  </button>
                )
              })}
            </div>

            <section className="mt-7 grid gap-8 md:grid-cols-[minmax(0,1fr)_300px]">
              <div>
                {tool === 'merge' && (
                  <p className="text-[13px] leading-relaxed text-[var(--muted)]">{t('merge_hint')}</p>
                )}

                {tool === 'split' && (
                  <div className="max-w-[420px]">
                    <p className="text-[13px] leading-relaxed text-[var(--muted)]">{t('split_hint')}</p>
                    <input
                      value={ranges}
                      onChange={(e) => setRanges(e.target.value)}
                      placeholder="1-3, 5, 8-10"
                      disabled={each}
                      className="mt-4 w-full border-b bg-transparent py-2 text-[14px] outline-none disabled:opacity-40"
                      style={{ borderColor: 'var(--line)' }}
                    />
                    <label className="mt-4 flex items-center gap-2 text-[12.5px]">
                      <input type="checkbox" checked={each} onChange={(e) => setEach(e.target.checked)} />
                      {t('split_each')}
                    </label>
                  </div>
                )}

                {tool === 'organize' && active && (
                  <div>
                    <p className="text-[13px] leading-relaxed text-[var(--muted)]">{t('organize_hint')}</p>
                    <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
                      {(placed ?? []).map((p, i) => (
                        <div key={`${p.index}-${i}`} className="border p-1.5" style={{ borderColor: 'var(--line)' }}>
                          <div className="grid h-[110px] place-items-center overflow-hidden" style={{ background: 'var(--paper-2)' }}>
                            {thumbs[p.index] ? (
                              <img
                                src={thumbs[p.index]}
                                alt=""
                                className="max-h-full max-w-full object-contain"
                                style={{ transform: `rotate(${p.rotate}deg)` }}
                              />
                            ) : (
                              <span className="text-[10px] text-[var(--muted)]">{fmtInt(lang, p.index + 1)}</span>
                            )}
                          </div>
                          <div className="mt-1 flex items-center justify-between text-[10px] text-[var(--muted)]">
                            <span className="tabular-nums">{fmtInt(lang, p.index + 1)}</span>
                            <span className="flex gap-1.5">
                              <button
                                aria-label={t('move_left')}
                                className="tap hover:text-[var(--ink)]"
                                onClick={() =>
                                  setPlaced((cur) => {
                                    if (!cur || i === 0) return cur
                                    const n = [...cur]
                                    ;[n[i - 1], n[i]] = [n[i], n[i - 1]]
                                    return n
                                  })
                                }
                              >
                                {lang === 'ar' ? '→' : '←'}
                              </button>
                              <button
                                aria-label={t('move_right')}
                                className="tap hover:text-[var(--ink)]"
                                onClick={() =>
                                  setPlaced((cur) => {
                                    if (!cur || i === cur.length - 1) return cur
                                    const n = [...cur]
                                    ;[n[i + 1], n[i]] = [n[i], n[i + 1]]
                                    return n
                                  })
                                }
                              >
                                {lang === 'ar' ? '←' : '→'}
                              </button>
                              <button
                                aria-label={t('rotate')}
                                className="tap hover:text-[var(--ink)]"
                                onClick={() =>
                                  setPlaced((cur) =>
                                    cur ? cur.map((x, j) => (j === i ? { ...x, rotate: (x.rotate + 90) % 360 } : x)) : cur
                                  )
                                }
                              >
                                ↻
                              </button>
                              <button
                                aria-label={t('delete_page')}
                                className="tap hover:text-[var(--accent)]"
                                onClick={() => setPlaced((cur) => (cur ? cur.filter((_, j) => j !== i) : cur))}
                              >
                                ×
                              </button>
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {tool === 'images' && (
                  <div className="max-w-[420px]">
                    <p className="text-[13px] leading-relaxed text-[var(--muted)]">{t('images_hint')}</p>
                    <div className="mt-4 flex items-center justify-between">
                      <span className="text-[12.5px]">{t('page_size')}</span>
                      <span className="flex gap-1">
                        {(['a4', 'fit'] as const).map((v) => (
                          <button
                            key={v}
                            onClick={() => setPageSize(v)}
                            aria-pressed={pageSize === v}
                            className="tap rounded-full border px-3 py-1 text-[11.5px]"
                            style={{
                              borderColor: pageSize === v ? 'var(--ink)' : 'var(--line)',
                              background: pageSize === v ? 'var(--ink)' : 'transparent',
                              color: pageSize === v ? 'var(--paper)' : 'var(--muted)'
                            }}
                          >
                            {v === 'a4' ? 'A4' : t('fit')}
                          </button>
                        ))}
                      </span>
                    </div>
                    <div className="mt-3 flex items-center justify-between">
                      <span className="text-[12.5px]">{t('margin')}</span>
                      <input
                        type="range"
                        min={0}
                        max={72}
                        value={margin}
                        onChange={(e) => setMargin(Number(e.target.value))}
                        className="w-[160px]"
                      />
                    </div>
                  </div>
                )}

                {tool === 'compress' && (
                  <div className="max-w-[420px]">
                    <p className="text-[13px] leading-relaxed text-[var(--muted)]">{t('compress_hint')}</p>
                    <div className="mt-4 flex items-center justify-between">
                      <span className="text-[12.5px]">{t('quality')}</span>
                      <span className="flex gap-1">
                        {(['low', 'medium', 'high'] as const).map((v) => (
                          <button
                            key={v}
                            onClick={() => setQuality(v)}
                            aria-pressed={quality === v}
                            className="tap rounded-full border px-3 py-1 text-[11.5px]"
                            style={{
                              borderColor: quality === v ? 'var(--ink)' : 'var(--line)',
                              background: quality === v ? 'var(--ink)' : 'transparent',
                              color: quality === v ? 'var(--paper)' : 'var(--muted)'
                            }}
                          >
                            {t(v)}
                          </button>
                        ))}
                      </span>
                    </div>
                    {progress && (
                      <p className="mt-4 text-[12px] tabular-nums text-[var(--muted)]">
                        {t('working')} {fmtInt(lang, progress.done)}/{fmtInt(lang, progress.total)}
                      </p>
                    )}
                  </div>
                )}

                <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-3">
                  <button
                    onClick={() => void primary()}
                    disabled={!!busy}
                    className="tap rounded-full px-8 py-3.5 text-[11.5px] uppercase tracking-[0.18em] disabled:opacity-50"
                    style={{ background: 'var(--ink)', color: 'var(--paper)' }}
                  >
                    {busy ?? t(tool === 'merge' ? 'merge_btn' : tool === 'split' ? 'split_btn' : tool === 'organize' ? 'save_btn' : tool === 'images' ? 'images_btn' : 'compress_btn')}
                  </button>
                  <button
                    onClick={() => {
                      setDocs([])
                      setActiveId(null)
                    }}
                    className="tap text-[11.5px] uppercase tracking-[0.18em] text-[var(--muted)] hover:text-[var(--ink)]"
                  >
                    {t('clear')}
                  </button>
                </div>

                {error && <p className="mt-4 text-[12px] text-[var(--accent)]">{error}</p>}
              </div>

              <aside className="md:border-s md:border-[var(--line)] md:ps-8">
                <h2 className="text-[10px] uppercase tracking-[0.18em] text-[var(--muted)]">{t('result')}</h2>
                {results.length === 0 ? (
                  <p className="mt-3 text-[12.5px] leading-relaxed text-[var(--muted)]">{t('local_note')}</p>
                ) : (
                  <ul className="mt-3 space-y-3">
                    {results.map((r) => {
                      const delta = r.base ? Math.round((1 - r.size / r.base) * 100) : null
                      return (
                        <li key={r.id} className="border-b pb-3" style={{ borderColor: 'var(--line)' }}>
                          <p className="truncate text-[12.5px]" title={r.name}>
                            {r.name}
                          </p>
                          <p className="mt-0.5 flex items-center gap-1 text-[10.5px] text-[var(--muted)]">
                            <span dir="ltr">{P.formatSize(r.size)}</span>
                            {delta !== null && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>{`${Math.abs(delta)}% ${delta >= 0 ? t('smaller') : t('bigger')}`}</span>
                              </>
                            )}
                          </p>
                          <a
                            href={r.url}
                            download={r.name}
                            className="tap mt-2 inline-block rounded-full px-4 py-1.5 text-[11px] uppercase tracking-[0.16em]"
                            style={{ background: 'var(--accent)', color: 'var(--paper)' }}
                          >
                            {t('download')}
                          </a>
                        </li>
                      )
                    })}
                  </ul>
                )}
              </aside>
            </section>
          </>
        )}

        <footer className="mt-16 flex items-center justify-between gap-4 border-t border-[var(--line)] pt-5 text-[9.5px] uppercase tracking-[0.16em] text-[var(--muted)]">
          <span>{t('local_note')}</span>
          <span className="hidden sm:block">pdf · saiff.cyou</span>
        </footer>
        <div
          dir="ltr"
          className="mt-3 flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-[9.5px] uppercase tracking-[0.16em] text-[var(--muted)]"
        >
          <a href="https://saiff.cyou" target="_blank" rel="noopener noreferrer" className="hover:opacity-80">
            Developed by Saif Fikry
          </a>
          <span aria-hidden="true">·</span>
          <a
            href="https://instagram.com/ostrevon"
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Powered by Ostrevon"
            className="inline-flex items-center gap-1.5 hover:opacity-80"
          >
            <span>Powered by</span>
            <span
              aria-hidden="true"
              className="inline-block h-[11px] w-[70px]"
              style={{
                backgroundColor: 'currentColor',
                WebkitMaskImage: 'url(/ostrevon-wordmark.svg)',
                maskImage: 'url(/ostrevon-wordmark.svg)',
                WebkitMaskRepeat: 'no-repeat',
                maskRepeat: 'no-repeat',
                WebkitMaskPosition: 'center',
                maskPosition: 'center',
                WebkitMaskSize: 'contain',
                maskSize: 'contain'
              }}
            />
          </a>
        </div>
      </div>

      <input
        ref={inputRef}
        type="file"
        accept="application/pdf,image/*"
        multiple
        hidden
        onChange={(e) => {
          if (e.target.files) void addFiles(e.target.files)
          e.target.value = ''
        }}
      />
    </div>
  )
}
