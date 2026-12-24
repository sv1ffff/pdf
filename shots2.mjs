import { chromium } from 'playwright'
const b = await chromium.launch()
const variants = [
  { name: 'desktop-ar', w: 1440, h: 900, scale: 2, lang: 'ar', theme: 'dark' },
  { name: 'mobile-ar', w: 390, h: 844, scale: 3, lang: 'ar', theme: 'light' },
  { name: 'desktop-en', w: 1440, h: 900, scale: 2, lang: 'en', theme: 'light' }
]
for (const v of variants) {
  const ctx = await b.newContext({ viewport: { width: v.w, height: v.h }, deviceScaleFactor: v.scale, isMobile: v.w < 500, hasTouch: v.w < 500 })
  const p = await ctx.newPage()
  await p.goto('https://pdf-4q4.pages.dev/', { waitUntil: 'networkidle' })
  if (v.theme === 'dark') await p.getByRole('button', { name: 'Dark' }).click().catch(() => {})
  if (v.lang === 'ar') await p.getByRole('button', { name: 'التبديل للعربية' }).click().catch(() => {})
  await p.setInputFiles('input[type=file]', ['/tmp/brief.pdf', '/tmp/report.pdf', '/tmp/scan.pdf'])
  await p.waitForTimeout(2500)
  await p.getByRole('button', { name: v.lang === 'ar' ? 'ادمج الملفات' : 'Merge files' }).click().catch(() => {})
  await p.waitForTimeout(2000)
  await p.screenshot({ path: `/downloads/pdf2-${v.name}.png`, fullPage: v.w < 500 })
  console.log('saved', v.name)
  await ctx.close()
}
await b.close()
