import { promises as fsp } from 'node:fs'
import path from 'node:path'

// Rename a drawing (title only — pixels are immutable history).
export default defineEventHandler(async (event) => {
  const profileId = assertId(getRouterParam(event, 'profileId'), 'profile id')
  const drawingId = assertId(getRouterParam(event, 'file'), 'drawing id')
  const meta = await readDrawingMeta(profileId, drawingId)
  if (!meta) {
    throw createError({ statusCode: 404, statusMessage: 'Drawing not found' })
  }
  const body = await readBody(event)
  const title = String(body?.title ?? '')
    .trim()
    .slice(0, 80)
  if (title) meta.title = title
  await fsp.writeFile(
    path.join(profileDir(profileId), `${drawingId}.json`),
    JSON.stringify(meta, null, 2),
  )
  return meta
})
