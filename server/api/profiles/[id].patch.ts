const COLOR_RE = /^#[0-9a-fA-F]{6}$/

export default defineEventHandler(async (event) => {
  const id = assertId(getRouterParam(event, 'id'), 'profile id')
  const body = await readBody(event)
  return withProfilesLock(async () => {
    const profiles = await readProfiles()
    const profile = profiles.find((p) => p.id === id)
    if (!profile) {
      throw createError({ statusCode: 404, statusMessage: 'Profile not found' })
    }
    if (typeof body?.name === 'string' && body.name.trim()) {
      profile.name = body.name.trim().slice(0, 40)
    }
    if (typeof body?.avatar === 'string' && body.avatar) {
      profile.avatar = body.avatar.slice(0, 8)
    }
    if (typeof body?.color === 'string' && COLOR_RE.test(body.color)) {
      profile.color = body.color
    }
    await writeProfiles(profiles)
    return profile
  })
})
