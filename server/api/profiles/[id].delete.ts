// Removes the profile from the household list. Saved drawings are deliberately
// left on disk (data/drawings/<id>/) so the archive can never be lost this way.
export default defineEventHandler(async (event) => {
  const id = assertId(getRouterParam(event, 'id'), 'profile id')
  await withProfilesLock(async () => {
    const profiles = await readProfiles()
    await writeProfiles(profiles.filter((p) => p.id !== id))
  })
  return { ok: true }
})
