# pdf

A small set of PDF tools that run entirely in the browser. No upload, no server, no account: your files are read and rewritten in the tab and never leave the device.

Live: https://pdf.saiff.cyou

## Tools

- **Merge** several PDFs into one, in the order you arrange.
- **Split**: pull out page ranges (`1-3, 5, 8-10`) into a new PDF, or split every page into its own file.
- **Organize**: rotate, delete and reorder pages on a thumbnail grid, then save.
- **Images to PDF**: turn PNG, JPEG, WebP, AVIF or HEIC images into a PDF on A4 or at the image's own size, with an adjustable margin.
- **Compress**: rebuild pages as JPEG at three quality levels. Best for scans and image-heavy files, which is where the size actually is.

Everything else you would expect is there too: English by default with a full Arabic RTL interface, light and dark themes, and an installable PWA that works offline.

## Screenshots

| Desktop | Mobile |
| --- | --- |
| ![English, light](docs/pdf-desktop-en.png) | ![English, dark](docs/pdf-mobile-en.png) |
| ![Arabic, dark](docs/pdf-desktop-ar.png) | ![Arabic, light](docs/pdf-mobile-ar.png) |

## How it works

- [pdf-lib](https://pdf-lib.js.org) writes PDFs: merging, copying pages, rotation, embedding images.
- [pdf.js](https://mozilla.github.io/pdf.js/) renders page thumbnails and rasterises pages for compression.
- Vite, React, TypeScript and Tailwind CSS. Static output on Cloudflare Pages.

Because the work happens in the browser, very large files are limited by the memory of the device rather than by an upload limit.

Type: Instrument Serif, Inter Tight and IBM Plex Sans Arabic, all self-hosted, all under the SIL Open Font License.

## Run it

```bash
npm install
npm run dev
```

```bash
npm run build
npm run preview
```

Deploy (Cloudflare Pages project `pdf`):

```bash
npx wrangler pages deploy dist --project-name=pdf
```
