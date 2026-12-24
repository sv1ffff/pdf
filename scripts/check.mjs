import { chromium } from 'playwright'

const base = process.argv[2] ?? 'https://pdf-4q4.pages.dev/'
const browser = await chromium.launch()

// ---------- functional check ----------
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  await page.goto(base, { waitUntil: 'networkidle' })
  await page.setInputFiles('input[type=file]', ['/tmp/brief.pdf', '/tmp/report.pdf', '/tmp/scan.pdf'])
  await page.waitForSelector('img[alt=""]', { timeout: 20000 })
  await page.waitForTimeout(1500)
  const cards = await page.locator('button:has-text("Remove")').count()
  console.log('files added:', cards)

  await page.getByRole('button', { name: 'Merge files' }).click()
  await page.waitForSelector('a[download]', { timeout: 20000 })
  const merged = await page.locator('a[download]').first().getAttribute('download')
  const mergedHref = await page.locator('a[download]').first().getAttribute('href')
  console.log('merge ->', merged, mergedHref?.slice(0, 12))

  await page.getByRole('button', { name: /Split/ }).click()
  await page.locator('input[placeholder="1-3, 5, 8-10"]').fill('1-2, 4')
  await page.getByRole('button', { name: 'Extract pages' }).click()
  await page.waitForTimeout(2500)
  console.log('split results:', await page.locator('a[download]').count())

  await page.getByRole('button', { name: /Compress/ }).click()
  await page.getByRole('button', { name: 'Compress PDF' }).click()
  await page.waitForTimeout(9000)
  const labels = await page.locator('a[download]').evaluateAll((els) => els.map((e) => e.getAttribute('download')))
  console.log('all results:', labels)
  console.log('page errors:', errors)
  await ctx.close()
}

// ---------- screenshots ----------
const variants = [
  { name: 'desktop-en', w: 1440, h: 900, scale: 2, lang: 'en', theme: 'light' },
  { name: 'desktop-ar', w: 1440, h: 900, scale: 2, lang: 'ar', theme: 'dark' },
  { name: 'mobile-en', w: 390, h: 844, scale: 3, lang: 'en', theme: 'dark' },
  { name: 'mobile-ar', w: 390, h: 844, scale: 3, lang: 'ar', theme: 'light' }
]

for (const v of variants) {
  const ctx = await browser.newContext({
    viewport: { width: v.w, height: v.h },
    deviceScaleFactor: v.scale,
    isMobile: v.w < 500,
    hasTouch: v.w < 500,
    locale: v.lang === 'ar' ? 'ar-EG' : 'en-US'
  })
  const page = await ctx.newPage()
  await page.goto(base, { waitUntil: 'networkidle' })
  if (v.theme === 'dark') await page.getByRole('button', { name: 'Dark' }).click().catch(() => {})
  if (v.lang === 'ar') await page.getByRole('button', { name: 'التبديل للعربية' }).click().catch(() => {})
  await page.setInputFiles('input[type=file]', ['/tmp/brief.pdf', '/tmp/report.pdf', '/tmp/scan.pdf'])
  await page.waitForTimeout(2500)
  const mergeLabel = v.lang === 'ar' ? 'ادمج الملفات' : 'Merge files'
  await page.getByRole('button', { name: mergeLabel }).click().catch(() => {})
  await page.waitForTimeout(2500)
  const path = `/downloads/pdf-${v.name}.png`
  await page.screenshot({ path, fullPage: v.w < 500 })
  console.log('saved', path)
  await ctx.close()
}

await browser.close()
