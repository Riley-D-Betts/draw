export interface Profile {
  id: string
  name: string
  avatar: string
  color: string
  created: string
}

export function useProfiles() {
  const profiles = useState<Profile[]>('profiles', () => [])
  const loaded = useState('profiles-loaded', () => false)

  async function load(force = false) {
    if (loaded.value && !force) return
    profiles.value = await $fetch<Profile[]>('/api/profiles')
    loaded.value = true
  }

  async function create(data: { name: string; avatar: string; color: string }) {
    const p = await $fetch<Profile>('/api/profiles', { method: 'POST', body: data })
    profiles.value = [...profiles.value, p]
    return p
  }

  async function update(id: string, data: Partial<Pick<Profile, 'name' | 'avatar' | 'color'>>) {
    const p = await $fetch<Profile>(`/api/profiles/${id}`, { method: 'PATCH', body: data })
    profiles.value = profiles.value.map((x) => (x.id === id ? p : x))
    return p
  }

  async function remove(id: string) {
    await $fetch(`/api/profiles/${id}`, { method: 'DELETE' })
    profiles.value = profiles.value.filter((x) => x.id !== id)
  }

  function byId(id: string) {
    return profiles.value.find((p) => p.id === id)
  }

  return { profiles, load, create, update, remove, byId }
}
