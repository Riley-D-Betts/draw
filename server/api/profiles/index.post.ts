const COLOR_RE = /^#[0-9a-fA-F]{6}$/

export default defineEventHandler(async (event) => {
  const body = await readBody(event)
  const name = String(body?.name ?? '')
    .trim()
    .slice(0, 40)
  if (!name) {
    throw createError({ statusCode: 400, statusMessage: 'Name is required' })
  }
  const profile: Profile = {
    id: newId(),
    name,
    avatar: String(body?.avatar || '🦄').slice(0, 8),
    color: COLOR_RE.test(body?.color) ? body.color : '#6c5ce7',
    created: new Date().toISOString(),
  }
  await withProfilesLock(async () => {
    const profiles = await readProfiles()
    profiles.push(profile)
    await writeProfiles(profiles)
  })
  return profile
})
