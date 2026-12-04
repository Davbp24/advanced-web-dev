// Regenerates every app icon file from the SVG source: `npm run icons`.
//
//   build/icon-source/icon.svg  (edit this)
//     -> build/icon.icns    Mac app + .dmg
//     -> build/icon.ico     Windows app, setup and uninstaller
//     -> build/icon.png     Linux (1024 px)
//     -> resources/icon.png window icon + Mac Dock in dev (512 px)
//
// If build/icon-source/icon-small.svg exists, it's used for sizes 32 px and below
// (a simpler drawing that stays readable when tiny).
//
// Runs inside Electron so the SVG is drawn exactly like a browser draws it, on
// Mac or Windows, with no extra packages. Each size is drawn onto a canvas in a
// hidden window, which keeps the transparent corners.
import { app, BrowserWindow } from 'electron'
import { existsSync, readFileSync, writeFileSync } from 'fs'
import { dirname, join } from 'path'
import { fileURLToPath } from 'url'
import { writeIco, writeIcns } from './icon-formats.mjs'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const SOURCE = join(root, 'build/icon-source/icon.svg')
const SMALL_SOURCE = join(root, 'build/icon-source/icon-small.svg')
const SIZES = [16, 24, 32, 48, 64, 128, 256, 512, 1024]
const SMALL_MAX = 32

function svgDataUrl(file) {
  return 'data:image/svg+xml;base64,' + readFileSync(file).toString('base64')
}

// Draws the SVG at size x size in the page and returns the PNG bytes.
async function render(win, svgUrl, size) {
  const dataUrl = await win.webContents.executeJavaScript(`
    new Promise((resolve, reject) => {
      const img = new Image()
      img.onload = () => {
        const canvas = document.createElement('canvas')
        canvas.width = ${size}
        canvas.height = ${size}
        const ctx = canvas.getContext('2d')
        ctx.imageSmoothingQuality = 'high'
        ctx.drawImage(img, 0, 0, ${size}, ${size})
        resolve(canvas.toDataURL('image/png'))
      }
      img.onerror = () => reject(new Error('The SVG could not be drawn'))
      img.src = ${JSON.stringify(svgUrl)}
    })
  `)
  return Buffer.from(dataUrl.split(',')[1], 'base64')
}

async function main() {
  if (!existsSync(SOURCE)) throw new Error(`Missing ${SOURCE}`)
  const big = svgDataUrl(SOURCE)
  const small = existsSync(SMALL_SOURCE) ? svgDataUrl(SMALL_SOURCE) : big

  const win = new BrowserWindow({ show: false, webPreferences: { sandbox: true } })
  await win.loadURL('data:text/html,<!DOCTYPE html><html><body></body></html>')

  const pngs = []
  for (const size of SIZES) {
    pngs.push({ size, png: await render(win, size <= SMALL_MAX ? small : big, size) })
  }
  win.destroy()

  const png = (size) => pngs.find((p) => p.size === size).png
  const outputs = [
    ['build/icon.icns', writeIcns(pngs), '16–1024 px'],
    ['build/icon.ico', writeIco(pngs), '16–256 px'],
    ['build/icon.png', png(1024), '1024 px'],
    ['resources/icon.png', png(512), '512 px']
  ]
  for (const [file, data, sizes] of outputs) {
    writeFileSync(join(root, file), data)
    console.log(`wrote ${file} (${sizes})`)
  }
  if (small !== big) console.log('used icon-small.svg for sizes 32 px and below')
}

app.dock?.hide()
app
  .whenReady()
  .then(main)
  .then(() => app.exit(0))
  .catch((err) => {
    console.error(`Could not build the icons: ${err.message}`)
    app.exit(1)
  })
