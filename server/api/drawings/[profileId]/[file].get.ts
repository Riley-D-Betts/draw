import { promises as fsp } from 'node:fs'

export default defineEventHandler(async (event) => {
  const profileId = getRouterParam(event, 'profileId') ?? ''
  const file = getRouterParam(event, 'file') ?? ''
  const filePath = drawingFilePath(profileId, file)
  try {
    const buf = await fsp.readFile(filePath)
    setHeader(event, 'Content-Type', 'image/png')
    // Drawings can be re-saved under the same id — don't let stale copies stick.
    setHeader(event, 'Cache-Control', 'no-store')
    return buf
  } catch {
    throw createError({ statusCode: 404, statusMessage: 'Not found' })
  }
})
