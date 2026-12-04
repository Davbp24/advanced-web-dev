// Packs PNG images into the icon files each system needs. No packages needed:
// both formats are simple containers that hold PNGs.
//   .ico  (Windows): header, one entry per image, then the PNG bytes
//   .icns (Mac):     'icns' + total length, then one block per image
// Used by scripts/build-icons.mjs (to write them) and scripts/check-icon.mjs (to read them).

// Sizes stored in the Windows .ico
export const ICO_SIZES = [16, 24, 32, 48, 64, 128, 256]

// Mac .icns block types and the pixel size each one holds.
// Some are "@2x" versions (e.g. ic11 is 16 pt at 2x = 32 px).
// These are the PNG types Apple's own iconutil writes. The older icp4/icp5/icp6
// slots are left out: macOS tools show PNGs stored there as noise. macOS shrinks
// the @2x images for the 16 and 32 pt sizes.
export const ICNS_TYPES = [
  ['ic07', 128],
  ['ic08', 256],
  ['ic09', 512],
  ['ic10', 1024],
  ['ic11', 32],
  ['ic12', 64],
  ['ic13', 256],
  ['ic14', 512]
]

// pngs = [{ size, png: Buffer }] -> Map size -> png. Throws if a size is missing.
function bySize(pngs, sizes) {
  const map = new Map(pngs.map((p) => [p.size, p.png]))
  for (const size of sizes) {
    if (!map.has(size)) throw new Error(`Missing a ${size}x${size} PNG for the icon`)
  }
  return map
}

export function writeIco(pngs) {
  const map = bySize(pngs, ICO_SIZES)
  const images = ICO_SIZES.map((size) => ({ size, png: map.get(size) }))

  const header = Buffer.alloc(6)
  header.writeUInt16LE(0, 0) // reserved
  header.writeUInt16LE(1, 2) // type 1 = icon
  header.writeUInt16LE(images.length, 4)

  const entries = Buffer.alloc(16 * images.length)
  let offset = header.length + entries.length
  images.forEach(({ size, png }, i) => {
    const e = i * 16
    entries.writeUInt8(size >= 256 ? 0 : size, e) // width (0 means 256)
    entries.writeUInt8(size >= 256 ? 0 : size, e + 1) // height
    entries.writeUInt8(0, e + 2) // colors in palette (none)
    entries.writeUInt8(0, e + 3) // reserved
    entries.writeUInt16LE(1, e + 4) // color planes
    entries.writeUInt16LE(32, e + 6) // bits per pixel
    entries.writeUInt32LE(png.length, e + 8)
    entries.writeUInt32LE(offset, e + 12)
    offset += png.length
  })

  return Buffer.concat([header, entries, ...images.map((i) => i.png)])
}

// -> [{ width, height, data }]
export function readIco(buf) {
  if (buf.length < 6 || buf.readUInt16LE(0) !== 0 || buf.readUInt16LE(2) !== 1) {
    throw new Error('Not an .ico file')
  }
  const count = buf.readUInt16LE(4)
  const images = []
  for (let i = 0; i < count; i++) {
    const e = 6 + i * 16
    const width = buf.readUInt8(e) || 256
    const height = buf.readUInt8(e + 1) || 256
    const length = buf.readUInt32LE(e + 8)
    const offset = buf.readUInt32LE(e + 12)
    images.push({ width, height, data: buf.subarray(offset, offset + length) })
  }
  return images
}

export function writeIcns(pngs) {
  const map = bySize(
    pngs,
    ICNS_TYPES.map(([, size]) => size)
  )
  const blocks = ICNS_TYPES.map(([type, size]) => {
    const png = map.get(size)
    const head = Buffer.alloc(8)
    head.write(type, 0, 'ascii')
    head.writeUInt32BE(png.length + 8, 4)
    return Buffer.concat([head, png])
  })
  const total = 8 + blocks.reduce((n, b) => n + b.length, 0)
  const head = Buffer.alloc(8)
  head.write('icns', 0, 'ascii')
  head.writeUInt32BE(total, 4)
  return Buffer.concat([head, ...blocks])
}

// -> [{ type, data }]
export function readIcns(buf) {
  if (buf.length < 8 || buf.toString('ascii', 0, 4) !== 'icns') throw new Error('Not an .icns file')
  const total = buf.readUInt32BE(4)
  const blocks = []
  let pos = 8
  while (pos + 8 <= Math.min(total, buf.length)) {
    const type = buf.toString('ascii', pos, pos + 4)
    const length = buf.readUInt32BE(pos + 4)
    if (length < 8) break
    blocks.push({ type, data: buf.subarray(pos + 8, pos + length) })
    pos += length
  }
  return blocks
}
