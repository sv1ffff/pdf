import { PDFDocument, StandardFonts, rgb } from 'pdf-lib'
import { writeFileSync } from 'node:fs'
for (const [name, n, title] of [['brief.pdf', 3, 'Client brief'], ['report.pdf', 5, 'Quarterly report'], ['scan.pdf', 2, 'Scanned notes']]) {
  const doc = await PDFDocument.create()
  const font = await doc.embedFont(StandardFonts.Helvetica)
  for (let i = 1; i <= n; i++) {
    const page = doc.addPage([595.28, 841.89])
    page.drawText(`${title}`, { x: 60, y: 740, size: 26, font, color: rgb(0.1, 0.1, 0.1) })
    page.drawText(`Page ${i} of ${n}`, { x: 60, y: 700, size: 14, font, color: rgb(0.4, 0.4, 0.4) })
    for (let l = 0; l < 18; l++) {
      page.drawRectangle({ x: 60, y: 640 - l * 22, width: 200 + ((l * 37) % 260), height: 8, color: rgb(0.85, 0.85, 0.82) })
    }
  }
  writeFileSync(`/tmp/${name}`, await doc.save())
  console.log('made', name)
}
