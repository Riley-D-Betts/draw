const LINEART_TYPES = new Set(['builtin', 'custom', 'photo'])

export default defineEventHandler(async (event) => {
  const profileId = assertId(getRouterParam(event, 'id'), 'profile id')
  const profiles = await readProfiles()
  if (!profiles.some((p) => p.id === profileId)) {
    throw createError({ statusCode: 404, statusMessage: 'Profile not found' })
  }

  const body = await readBody(event)

  let lineart: LineartRef | null = null
  if (body?.lineart && LINEART_TYPES.has(body.lineart.type)) {
    lineart = {
      type: body.lineart.type,
      src: typeof body.lineart.src === 'string' ? body.lineart.src.slice(0, 500) : undefined,
    }
  }

  return saveDrawing(profileId, {
    id: typeof body?.id === 'string' && body.id ? body.id : undefined,
    title:
      String(body?.title ?? '')
        .trim()
        .slice(0, 80) || 'My drawing',
    composite: dataUrlToPng(body?.composite, 'composite'),
    paint: dataUrlToPng(body?.paint, 'paint'),
    line: body?.line ? dataUrlToPng(body.line, 'line') : null,
    lineart,
  })
})
