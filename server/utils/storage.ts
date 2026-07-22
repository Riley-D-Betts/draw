import { promises as fsp, mkdirSync } from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'

export const DATA_DIR = path.resolve(process.env.DATA_DIR || './data')
export const DRAWINGS_DIR = path.join(DATA_DIR, 'drawings')
export const EXTRA_PAGES_DIR = path.join(DATA_DIR, 'coloring-pages')
const PROFILES_FILE = path.join(DATA_DIR, 'profiles.json')

for (const dir of [DATA_DIR, DRAWINGS_DIR, EXTRA_PAGES_DIR]) {
  mkdirSync(dir, { recursive: true })
}

export interface Profile {
  id: string
  name: string
  avatar: string
  color: string
  created: string
}

export interface LineartRef {
  type: 'builtin' | 'custom' | 'photo'
  src?: string
}

export interface DrawingMeta {
  id: string
  title: string
  created: string
  updated: string
  hasLine: boolean
  lineart: LineartRef | null
}

export const newId = () => randomUUID()

const ID_RE = /^[a-zA-Z0-9-]{1,64}$/

export function assertId(id: unknown, what = 'id'): string {
  if (typeof id !== 'string' || !ID_RE.test(id)) {
    throw createError({ statusCode: 400, statusMessage: `Invalid ${what}` })
  }
  return id
}

const PNG_PREFIX = 'data:image/png;base64,'
// ~10 MB decoded — far above any real 1600×1200 drawing, low enough that a
// runaway client can't fill the disk one request at a time.
const MAX_DATAURL_CHARS = 14_000_000
const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47])

export function dataUrlToPng(dataUrl: unknown, what = 'image'): Buffer {
  if (typeof dataUrl !== 'string' || !dataUrl.startsWith(PNG_PREFIX)) {
    throw createError({ statusCode: 400, statusMessage: `${what} must be a PNG data URL` })
  }
  if (dataUrl.length > MAX_DATAURL_CHARS) {
    throw createError({ statusCode: 413, statusMessage: `${what} is too large` })
  }
  const buf = Buffer.from(dataUrl.slice(PNG_PREFIX.length), 'base64')
  if (!buf.length || !buf.subarray(0, 4).equals(PNG_MAGIC)) {
    throw createError({ statusCode: 400, statusMessage: `${what} is not a valid PNG` })
  }
  return buf
}

/* ---------- profiles ---------- */

// Serialize read-modify-write cycles on profiles.json.
let profilesLock: Promise<unknown> = Promise.resolve()

export function withProfilesLock<T>(fn: () => Promise<T>): Promise<T> {
  const next = profilesLock.then(fn, fn)
  profilesLock = next.catch(() => {})
  return next
}

export async function readProfiles(): Promise<Profile[]> {
  try {
    const parsed = JSON.parse(await fsp.readFile(PROFILES_FILE, 'utf8'))
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

export async function writeProfiles(profiles: Profile[]): Promise<void> {
  const tmp = `${PROFILES_FILE}.tmp`
  await fsp.writeFile(tmp, JSON.stringify(profiles, null, 2))
  await fsp.rename(tmp, PROFILES_FILE)
}

/* ---------- drawings ---------- */

export function profileDir(profileId: string): string {
  return path.join(DRAWINGS_DIR, assertId(profileId, 'profile id'))
}

// <id>.png (flattened), <id>.paint.png (paint layer), <id>.line.png (line-art layer)
const DRAWING_FILE_RE = /^[a-zA-Z0-9-]{1,64}(\.paint|\.line)?\.png$/

export function drawingFilePath(profileId: string, file: string): string {
  if (!DRAWING_FILE_RE.test(file)) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid file name' })
  }
  return path.join(profileDir(profileId), file)
}

export async function readDrawingMeta(
  profileId: string,
  drawingId: string,
): Promise<DrawingMeta | null> {
  try {
    const file = path.join(profileDir(profileId), `${assertId(drawingId, 'drawing id')}.json`)
    return JSON.parse(await fsp.readFile(file, 'utf8'))
  } catch {
    return null
  }
}

export async function listDrawings(profileId: string): Promise<DrawingMeta[]> {
  const dir = profileDir(profileId)
  let files: string[]
  try {
    files = await fsp.readdir(dir)
  } catch {
    return []
  }
  const metas: DrawingMeta[] = []
  for (const f of files) {
    if (!f.endsWith('.json')) continue
    try {
      metas.push(JSON.parse(await fsp.readFile(path.join(dir, f), 'utf8')))
    } catch {
      // skip unreadable meta, don't break the gallery
    }
  }
  metas.sort((a, b) => (a.updated < b.updated ? 1 : -1))
  return metas
}

export interface SaveDrawingInput {
  id?: string
  title: string
  composite: Buffer
  paint: Buffer
  line: Buffer | null
  lineart: LineartRef | null
}

export async function saveDrawing(
  profileId: string,
  input: SaveDrawingInput,
): Promise<DrawingMeta> {
  const dir = profileDir(profileId)
  await fsp.mkdir(dir, { recursive: true })

  const now = new Date().toISOString()
  let id: string
  let created = now
  if (input.id) {
    id = assertId(input.id, 'drawing id')
    const existing = await readDrawingMeta(profileId, id)
    if (existing) created = existing.created
  } else {
    id = newId()
  }

  const meta: DrawingMeta = {
    id,
    title: input.title,
    created,
    updated: now,
    hasLine: !!input.line,
    lineart: input.lineart,
  }

  // tmp + rename per file, meta written last: a crash mid-save can leave
  // orphan pixels but never a gallery entry pointing at torn files.
  await writeAtomic(path.join(dir, `${id}.png`), input.composite)
  await writeAtomic(path.join(dir, `${id}.paint.png`), input.paint)
  if (input.line) {
    await writeAtomic(path.join(dir, `${id}.line.png`), input.line)
  } else {
    await fsp.rm(path.join(dir, `${id}.line.png`), { force: true })
  }
  await writeAtomic(path.join(dir, `${id}.json`), JSON.stringify(meta, null, 2))
  return meta
}

async function writeAtomic(file: string, data: Buffer | string): Promise<void> {
  const tmp = `${file}.tmp`
  await fsp.writeFile(tmp, data)
  await fsp.rename(tmp, file)
}

export async function deleteDrawing(profileId: string, drawingId: string): Promise<void> {
  const dir = profileDir(profileId)
  const id = assertId(drawingId, 'drawing id')
  for (const suffix of ['.png', '.paint.png', '.line.png', '.json']) {
    await fsp.rm(path.join(dir, id + suffix), { force: true })
  }
}
