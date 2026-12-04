// Checks that a built app carries the theater icon (and not Electron's default atom).
// Run by the installer builds on GitHub after packaging:
//
//   node scripts/check-icon.mjs <file> [<file> ...]
//
//   .icns (from inside the built Mac .app)  -> must be the same bytes as build/icon.icns
//   .exe  (Windows app or setup program)    -> every icon image inside it must be one
//                                              of the images in build/icon.ico
//
// It also fails if build/icon.icns, .ico or .png is still the old Electron atom.
// Exit code 0 = everything passed, 1 = something failed.
import { createHash } from 'crypto'
import { existsSync, readFileSync } from 'fs'
import { dirname, extname, join, resolve } from 'path'
import { fileURLToPath } from 'url'
import { readIco } from './icon-formats.mjs'

const here = dirname(fileURLToPath(import.meta.url))
export const PROJECT_DIR = join(here, '..')

// SHA-256 of Electron's default atom icons (what the project had before the theater icon)
export const OLD_ATOM_HASHES = {
  'build/icon.icns': '90d550a64c9636806837f8ecbab2c6af3e428a28aaae50e1672ac18c7d040bc1',
  'build/icon.ico': '4dda94d0a2a07b15628c3c82564de0ea8f4ff57d366a3a7fc8a73594af095c66',
  'build/icon.png': '4363016ccf3541c84ae6a1eee83f507fb2b775aa89b9d6c8163875640267f9e9'
}

const sha256 = (buf) => createHash('sha256').update(buf).digest('hex')

// Returns a list of problems with the project's own icon files (empty = fine).
export function checkProjectIcons(projectDir = PROJECT_DIR, oldHashes = OLD_ATOM_HASHES) {
  const problems = []
  for (const [file, oldHash] of Object.entries(oldHashes)) {
    const path = join(projectDir, file)
    if (!existsSync(path)) problems.push(`${file} is missing`)
    else if (sha256(readFileSync(path)) === oldHash) {
      problems.push(`${file} is still the default Electron icon`)
    }
  }
  return problems
}

// ---- Reading icons out of a Windows .exe ----
// A Windows program keeps its icons in a "resources" section (.rsrc). Inside it,
// RT_GROUP_ICON lists which images make up an icon, and RT_ICON holds each image.
const RT_ICON = 3
const RT_GROUP_ICON = 14

function findResourceSection(buf) {
  if (buf.length < 64 || buf.toString('ascii', 0, 2) !== 'MZ')
    throw new Error('is not a Windows program')
  const pe = buf.readUInt32LE(0x3c)
  if (buf.toString('ascii', pe, pe + 4) !== 'PE\0\0') throw new Error('is not a Windows program')
  const sectionCount = buf.readUInt16LE(pe + 6)
  const optionalHeaderSize = buf.readUInt16LE(pe + 20)
  const table = pe + 24 + optionalHeaderSize
  for (let i = 0; i < sectionCount; i++) {
    const s = table + i * 40
    const name = buf.toString('ascii', s, s + 8).replace(/\0+$/, '')
    if (name === '.rsrc') {
      return { virtualAddress: buf.readUInt32LE(s + 12), fileOffset: buf.readUInt32LE(s + 20) }
    }
  }
  return null
}

// Returns [{ id, entries: [{ id, sub }] }] for one resource directory level.
function readDirectory(buf, base, offset) {
  const at = base + offset
  const count = buf.readUInt16LE(at + 12) + buf.readUInt16LE(at + 14)
  const entries = []
  for (let i = 0; i < count; i++) {
    const e = at + 16 + i * 8
    const id = buf.readUInt32LE(e)
    const target = buf.readUInt32LE(e + 4)
    const isDir = (target & 0x80000000) !== 0
    entries.push({ id, isDir, offset: target & 0x7fffffff })
  }
  return entries
}

// Returns Map id -> Buffer for every resource of one type (first language of each).
function readResources(buf, rsrc, type) {
  const base = rsrc.fileOffset
  const result = new Map()
  const typeEntry = readDirectory(buf, base, 0).find((e) => e.id === type && e.isDir)
  if (!typeEntry) return result
  for (const nameEntry of readDirectory(buf, base, typeEntry.offset)) {
    if (!nameEntry.isDir) continue
    const lang = readDirectory(buf, base, nameEntry.offset).find((e) => !e.isDir)
    if (!lang) continue
    const dataEntry = base + lang.offset
    const rva = buf.readUInt32LE(dataEntry)
    const size = buf.readUInt32LE(dataEntry + 4)
    const start = rva - rsrc.virtualAddress + rsrc.fileOffset
    result.set(nameEntry.id, buf.subarray(start, start + size))
  }
  return result
}

// -> [[{ width, height, data }]]: one list of images per icon in the program
export function readExeIcons(buf) {
  const rsrc = findResourceSection(buf)
  if (!rsrc) return []
  const images = readResources(buf, rsrc, RT_ICON)
  const groups = []
  for (const group of readResources(buf, rsrc, RT_GROUP_ICON).values()) {
    const count = group.readUInt16LE(4)
    const list = []
    for (let i = 0; i < count; i++) {
      const e = 6 + i * 14
      list.push({
        width: group.readUInt8(e) || 256,
        height: group.readUInt8(e + 1) || 256,
        data: images.get(group.readUInt16LE(e + 12)) ?? Buffer.alloc(0)
      })
    }
    groups.push(list)
  }
  return groups
}

// ---- The check for one built file ----
export function checkIconFile(
  file,
  { projectDir = PROJECT_DIR, oldHashes = OLD_ATOM_HASHES } = {}
) {
  const fail = (reason) => ({ ok: false, message: `Icon check failed: ${file}: ${reason}` })

  const projectProblems = checkProjectIcons(projectDir, oldHashes)
  if (projectProblems.length) return fail(projectProblems.join('; '))
  if (!existsSync(file)) return fail('file not found')

  const built = readFileSync(file)
  const ext = extname(file).toLowerCase()

  if (ext === '.icns') {
    const expected = readFileSync(join(projectDir, 'build/icon.icns'))
    return built.equals(expected)
      ? { ok: true, message: `Icon check passed: ${file}` }
      : fail('does not match build/icon.icns')
  }

  if (ext === '.exe') {
    let groups
    try {
      groups = readExeIcons(built)
    } catch (err) {
      return fail(err.message)
    }
    const images = groups.flat()
    if (images.length === 0) return fail('has no icon')
    const ours = readIco(readFileSync(join(projectDir, 'build/icon.ico')))
    for (const [i, img] of images.entries()) {
      if (!ours.some((o) => o.data.equals(img.data))) {
        return fail(`icon image ${i + 1} (${img.width}x${img.height}) not found in build/icon.ico`)
      }
    }
    return { ok: true, message: `Icon check passed: ${file}` }
  }

  return fail('expected a .icns or .exe file')
}

// ---- Command line ----
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const files = process.argv.slice(2)
  if (files.length === 0) {
    console.error('Usage: node scripts/check-icon.mjs <file.icns|file.exe> [...]')
    process.exit(1)
  }
  let failed = false
  for (const file of files) {
    const { ok, message } = checkIconFile(file)
    ;(ok ? console.log : console.error)(message)
    if (!ok) failed = true
  }
  process.exit(failed ? 1 : 0)
}
