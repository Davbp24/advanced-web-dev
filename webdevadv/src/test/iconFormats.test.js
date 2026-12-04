import { describe, expect, test } from 'vitest'
import {
  writeIco,
  readIco,
  writeIcns,
  readIcns,
  ICO_SIZES,
  ICNS_TYPES
} from '../../scripts/icon-formats.mjs'

// A tiny stand-in PNG of a given size: the PNG signature plus an IHDR chunk
// (enough for these file formats, which just store the bytes).
function fakePng(size) {
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  const ihdr = Buffer.alloc(25)
  ihdr.writeUInt32BE(13, 0)
  ihdr.write('IHDR', 4, 'ascii')
  ihdr.writeUInt32BE(size, 8)
  ihdr.writeUInt32BE(size, 12)
  return Buffer.concat([sig, ihdr, Buffer.from(`size-${size}`)])
}

const allSizes = [16, 24, 32, 48, 64, 128, 256, 512, 1024]
const pngs = allSizes.map((size) => ({ size, png: fakePng(size) }))

describe('.ico (Windows)', () => {
  test('header says icon, with one entry per size', () => {
    const ico = writeIco(pngs)
    expect(ico.readUInt16LE(0)).toBe(0)
    expect(ico.readUInt16LE(2)).toBe(1)
    expect(ico.readUInt16LE(4)).toBe(ICO_SIZES.length)
  })

  test('width/height bytes are the size, with 0 meaning 256', () => {
    const ico = writeIco(pngs)
    ICO_SIZES.forEach((size, i) => {
      expect(ico.readUInt8(6 + i * 16)).toBe(size === 256 ? 0 : size)
      expect(ico.readUInt8(6 + i * 16 + 1)).toBe(size === 256 ? 0 : size)
    })
  })

  test('reading it back gives the same PNGs', () => {
    const images = readIco(writeIco(pngs))
    expect(images.map((i) => i.width)).toEqual(ICO_SIZES)
    for (const img of images) {
      expect(img.data.equals(fakePng(img.width))).toBe(true)
    }
  })

  test('a missing size is a clear error', () => {
    expect(() => writeIco(pngs.filter((p) => p.size !== 48))).toThrow('Missing a 48x48 PNG')
  })

  test('readIco rejects other files', () => {
    expect(() => readIco(Buffer.from('not an icon'))).toThrow('Not an .ico file')
  })
})

describe('.icns (Mac)', () => {
  test('starts with icns and its length matches the file', () => {
    const icns = writeIcns(pngs)
    expect(icns.toString('ascii', 0, 4)).toBe('icns')
    expect(icns.readUInt32BE(4)).toBe(icns.length)
  })

  test('has every block type Mac uses', () => {
    const types = readIcns(writeIcns(pngs)).map((b) => b.type)
    expect(types).toEqual(ICNS_TYPES.map(([t]) => t))
  })

  test('each block holds the PNG of the right size', () => {
    const blocks = readIcns(writeIcns(pngs))
    for (const [type, size] of ICNS_TYPES) {
      const block = blocks.find((b) => b.type === type)
      expect(block.data.equals(fakePng(size))).toBe(true)
    }
  })

  test('a missing size is a clear error', () => {
    expect(() => writeIcns(pngs.filter((p) => p.size !== 1024))).toThrow('Missing a 1024x1024 PNG')
  })

  test('readIcns rejects other files', () => {
    expect(() => readIcns(Buffer.from('nope nope'))).toThrow('Not an .icns file')
  })
})
