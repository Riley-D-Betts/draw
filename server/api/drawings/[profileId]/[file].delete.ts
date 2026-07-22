export default defineEventHandler(async (event) => {
  const profileId = assertId(getRouterParam(event, 'profileId'), 'profile id')
  const drawingId = assertId(getRouterParam(event, 'file'), 'drawing id')
  await deleteDrawing(profileId, drawingId)
  return { ok: true }
})
