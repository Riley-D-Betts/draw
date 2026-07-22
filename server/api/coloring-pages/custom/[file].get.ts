import { promises as fsp } from 'node:fs'
import path from 'node:path'

const EXT_TYPE: Record<string, string> = {
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
}

export default defineEventHandler(async (event) => {
  let raw = getRouterParam(event, 'file') ?? ''
  try {
    raw = decodeURIComponent(raw)
  } catch {
    throw createError({ statusCode: 400, statusMessage: 'Invalid file' })
  }
  const name = path.basename(raw)
  const type = EXT_TYPE[path.extname(name).toLowerCase()]
  if (!type || name !== raw || name.startsWith('.')) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid file' })
  }
  try {
    const buf = await fsp.readFile(path.join(EXTRA_PAGES_DIR, name))
    setHeader(event, 'Content-Type', type)
    setHeader(event, 'X-Content-Type-Options', 'nosniff')
    // User-dropped SVGs are only ever used via <img>, but make sure scripts
    // can't run even if one is opened directly.
    setHeader(event, 'Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'")
    return buf
  } catch {
    throw createError({ statusCode: 404, statusMessage: 'Not found' })
  }
})
