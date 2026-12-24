import { chromium } from 'playwright'
const b = await chromium.launch({ args: ['--host-resolver-rules=MAP pdf.saiff.cyou 104.21.66.68'] })
const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 })
const p = await ctx.newPage()
await p.goto('https://pdf.saiff.cyou/', { waitUntil: 'networkidle' })
await p.waitForTimeout(900)
await p.screenshot({ path: '/downloads/pdf-empty.png' })
console.log('ok')
await b.close()
