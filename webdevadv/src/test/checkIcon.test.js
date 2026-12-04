import { afterEach, beforeEach, describe, expect, test } from 'vitest'
import { createHash } from 'crypto'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { writeIco, writeIcns } from '../../scripts/icon-formats.mjs'
import {
  checkIconFile,
  checkProjectIcons,
  readExeIcons,
  PROJECT_DIR
} from '../../scripts/check-icon.mjs'

const fakePng = (size, tag = '') =>
  Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47]), Buffer.from(`png-${size}${tag}`)])
const sizes = [16, 24, 32, 48, 64, 128, 256, 512, 1024]
const pngs = sizes.map((size) => ({ size, png: fakePng(size) }))
const sha256 = (buf) => createHash('sha256').update(buf).digest('hex')

// Builds a tiny Windows program with just a resources section holding the given
// icon images (RT_ICON) and one icon group (RT_GROUP_ICON) that lists them.
function makeExe(images) {
  const RVA = 0x1000
  const group = Buffer.alloc(6 + 14 * images.length)
  group.writeUInt16LE(1, 2)
  group.writeUInt16LE(images.length, 4)
  images.forEach(({ size, data }, i) => {
    const e = 6 + i * 14
    group.writeUInt8(size >= 256 ? 0 : size, e)
    group.writeUInt8(size >= 256 ? 0 : size, e + 1)
    group.writeUInt16LE(1, e + 4)
    group.writeUInt16LE(32, e + 6)
    group.writeUInt32LE(data.length, e + 8)
    group.writeUInt16LE(i + 1, e + 12)
  })
  const types = new Map()
  if (images.length) {
    types.set(
      3,
      images.map(({ data }, i) => [i + 1, data])
    )
    types.set(14, [[1, group]])
  }

  const parts = []
  let size = 0
  const alloc = (n) => {
    const off = size
    const b = Buffer.alloc(n)
    parts.push(b)
    size += n
    return [off, b]
  }
  const dataEntries = []
  const [, root] = alloc(16 + 8 * types.size)
  root.writeUInt16LE(types.size, 14)
  ;[...types.keys()].forEach((type, i) => {
    const items = types.get(type)
    const [nameOff, nameDir] = alloc(16 + 8 * items.length)
    nameDir.writeUInt16LE(items.length, 14)
    root.writeUInt32LE(type, 16 + i * 8)
    root.writeUInt32LE((0x80000000 | nameOff) >>> 0, 20 + i * 8)
    items.forEach(([id, data], j) => {
      const [langOff, langDir] = alloc(24)
      langDir.writeUInt16LE(1, 14)
      nameDir.writeUInt32LE(id, 16 + j * 8)
      nameDir.writeUInt32LE((0x80000000 | langOff) >>> 0, 20 + j * 8)
      langDir.writeUInt32LE(1033, 16)
      const [entryOff, entry] = alloc(16)
      langDir.writeUInt32LE(entryOff, 20)
      dataEntries.push([entry, data])
    })
  })
  for (const [entry, data] of dataEntries) {
    const [off, b] = alloc(data.length)
    data.copy(b)
    entry.writeUInt32LE(RVA + off, 0)
    entry.writeUInt32LE(data.length, 4)
  }
  const rsrc = Buffer.concat(parts)

  const header = Buffer.alloc(0x200)
  header.write('MZ', 0, 'ascii')
  header.writeUInt32LE(64, 0x3c)
  header.write('PE\0\0', 64, 'ascii')
  header.writeUInt16LE(1, 64 + 6) // one section
  header.writeUInt16LE(0, 64 + 20) // no optional header
  const s = 64 + 24
  header.write('.rsrc', s, 'ascii')
  header.writeUInt32LE(rsrc.length, s + 8)
  header.writeUInt32LE(RVA, s + 12)
  header.writeUInt32LE(rsrc.length, s + 16)
  header.writeUInt32LE(0x200, s + 20)
  return Buffer.concat([header, rsrc])
}

let dir
let project
let ico
const noOldHashes = {
  'build/icon.icns': 'x',
  'build/icon.ico': 'x',
  'build/icon.png': 'x'
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'icon-check-'))
  project = join(dir, 'project')
  mkdirSync(join(project, 'build'), { recursive: true })
  ico = writeIco(pngs)
  writeFileSync(join(project, 'build/icon.icns'), writeIcns(pngs))
  writeFileSync(join(project, 'build/icon.ico'), ico)
  writeFileSync(join(project, 'build/icon.png'), fakePng(1024))
})

afterEach(() => rmSync(dir, { recursive: true, force: true }))

const check = (file, oldHashes = noOldHashes) =>
  checkIconFile(file, { projectDir: project, oldHashes })

describe('Mac (.icns)', () => {
  test('passes when the built icon is the project icon', () => {
    const file = join(dir, 'icon.icns')
    writeFileSync(file, readFileSync(join(project, 'build/icon.icns')))
    expect(check(file)).toEqual({ ok: true, message: `Icon check passed: ${file}` })
  })

  test('fails when the built icon is different', () => {
    const file = join(dir, 'icon.icns')
    writeFileSync(file, writeIcns(sizes.map((size) => ({ size, png: fakePng(size, 'old') }))))
    const result = check(file)
    expect(result.ok).toBe(false)
    expect(result.message).toBe(`Icon check failed: ${file}: does not match build/icon.icns`)
  })
})

describe('Windows (.exe)', () => {
  const ourImages = () => [16, 32, 48, 256].map((size) => ({ size, data: fakePng(size) }))

  test('reads the icon images out of a program', () => {
    const groups = readExeIcons(makeExe(ourImages()))
    expect(groups).toHaveLength(1)
    expect(groups[0].map((i) => i.width)).toEqual([16, 32, 48, 256])
    expect(groups[0][3].data.equals(fakePng(256))).toBe(true)
  })

  test('passes when every image is from build/icon.ico', () => {
    const file = join(dir, 'app.exe')
    writeFileSync(file, makeExe(ourImages()))
    expect(check(file).ok).toBe(true)
  })

  test('fails and names the image that is not ours', () => {
    const file = join(dir, 'app.exe')
    writeFileSync(file, makeExe([...ourImages(), { size: 64, data: fakePng(64, 'atom') }]))
    expect(check(file).message).toBe(
      `Icon check failed: ${file}: icon image 5 (64x64) not found in build/icon.ico`
    )
  })

  test('fails when the program has no icon', () => {
    const file = join(dir, 'app.exe')
    writeFileSync(file, makeExe([]))
    expect(check(file).message).toBe(`Icon check failed: ${file}: has no icon`)
  })

  test('fails on a file that is not a program', () => {
    const file = join(dir, 'app.exe')
    writeFileSync(file, 'hello')
    expect(check(file).message).toBe(`Icon check failed: ${file}: is not a Windows program`)
  })
})

describe('old Electron atom', () => {
  test('fails if a project icon file is still the atom', () => {
    const file = join(dir, 'icon.icns')
    const icns = readFileSync(join(project, 'build/icon.icns'))
    writeFileSync(file, icns)
    const result = check(file, { ...noOldHashes, 'build/icon.icns': sha256(icns) })
    expect(result.ok).toBe(false)
    expect(result.message).toBe(
      `Icon check failed: ${file}: build/icon.icns is still the default Electron icon`
    )
  })

  test("the real project's icon files are not the atom", () => {
    expect(checkProjectIcons(PROJECT_DIR)).toEqual([])
  })
})

test('a missing built file is reported', () => {
  const file = join(dir, 'nope.icns')
  expect(check(file).message).toBe(`Icon check failed: ${file}: file not found`)
})
