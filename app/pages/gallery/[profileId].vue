<script setup lang="ts">
import { prettyDate, printImage } from '~/utils/format'

interface DrawingMeta {
  id: string
  title: string
  created: string
  updated: string
  hasLine: boolean
}

const route = useRoute()
const profileId = route.params.profileId as string
const { load, byId } = useProfiles()
const sounds = useSounds()

const profile = computed(() => byId(profileId))
const drawings = ref<DrawingMeta[]>([])
const ready = ref(false)
const viewing = ref<DrawingMeta | null>(null)
const confirmDelete = ref(false)
const renaming = ref(false)
const newTitle = ref('')

onMounted(async () => {
  await load()
  if (!profile.value) {
    await navigateTo('/', { replace: true })
    return
  }
  await refresh()
  ready.value = true
})

async function refresh() {
  drawings.value = await $fetch<DrawingMeta[]>(`/api/profiles/${profileId}/drawings`)
}

function imgUrl(d: DrawingMeta) {
  return `/api/drawings/${profileId}/${d.id}.png`
}

function openViewer(d: DrawingMeta) {
  sounds.tap()
  viewing.value = d
  renaming.value = false
}

function keepColoring() {
  if (!viewing.value) return
  navigateTo(`/draw/${profileId}?drawing=${viewing.value.id}`)
}

function download() {
  if (!viewing.value) return
  const a = document.createElement('a')
  a.href = imgUrl(viewing.value)
  a.download = `${viewing.value.title.replace(/[^\w\- ]+/g, '') || 'drawing'}.png`
  document.body.appendChild(a)
  a.click()
  a.remove()
}

function print() {
  if (!viewing.value) return
  printImage(imgUrl(viewing.value), viewing.value.title)
}

async function saveTitle() {
  if (!viewing.value) return
  const title = newTitle.value.trim()
  if (title && title !== viewing.value.title) {
    const meta = await $fetch<DrawingMeta>(`/api/drawings/${profileId}/${viewing.value.id}`, {
      method: 'PATCH',
      body: { title },
    })
    viewing.value.title = meta.title
    await refresh()
  }
  renaming.value = false
}

async function doDelete() {
  if (!viewing.value) return
  await $fetch(`/api/drawings/${profileId}/${viewing.value.id}`, { method: 'DELETE' })
  confirmDelete.value = false
  viewing.value = null
  await refresh()
}
</script>

<template>
  <div class="gallery">
    <header class="bar">
      <NuxtLink class="icon-btn" to="/" title="All artists">⬅️</NuxtLink>
      <span v-if="profile" class="who" :style="{ background: profile.color }">
        {{ profile.avatar }}
      </span>
      <h1>{{ profile?.name }}'s Gallery</h1>
      <span class="spacer" />
      <NuxtLink class="big-btn" :to="`/draw/${profileId}`">🖍️ Draw!</NuxtLink>
    </header>

    <main v-if="ready">
      <div v-if="drawings.length" class="grid">
        <button v-for="d in drawings" :key="d.id" class="piece" @click="openViewer(d)">
          <img :src="imgUrl(d)" :alt="d.title" loading="lazy" />
          <span class="piece-title">{{ d.title }}</span>
          <span class="piece-date">{{ prettyDate(d.created) }}</span>
        </button>
      </div>
      <div v-else class="empty">
        <p class="empty-icon">🖼️</p>
        <p>No masterpieces here yet!</p>
        <NuxtLink class="big-btn" :to="`/draw/${profileId}`">🖍️ Make the first one</NuxtLink>
      </div>
    </main>

    <div v-if="viewing" class="modal-backdrop" @click.self="viewing = null">
      <div class="modal-card viewer">
        <div class="viewer-head">
          <template v-if="renaming">
            <input
              v-model="newTitle"
              class="rename"
              maxlength="80"
              @keyup.enter="saveTitle"
            />
            <button class="icon-btn" title="Save name" @click="saveTitle">✅</button>
          </template>
          <template v-else>
            <h2>{{ viewing.title }}</h2>
            <button
              class="icon-btn"
              title="Rename"
              @click="renaming = true; newTitle = viewing!.title"
            >
              ✏️
            </button>
          </template>
        </div>
        <p class="viewer-date">{{ prettyDate(viewing.created) }}</p>
        <img class="viewer-img" :src="imgUrl(viewing)" :alt="viewing.title" />
        <div class="modal-actions">
          <button class="big-btn" @click="keepColoring">🖍️ Keep coloring</button>
          <button class="big-btn secondary" @click="download">⬇️ Download</button>
          <button class="big-btn secondary" @click="print">🖨️ Print</button>
          <button class="big-btn danger" @click="confirmDelete = true">🗑️</button>
          <button class="big-btn secondary" @click="viewing = null">Close</button>
        </div>
      </div>
    </div>

    <GrownUpGate
      v-if="confirmDelete"
      message="Deleting a drawing is forever — that's a grown-up call."
      @pass="doDelete"
      @close="confirmDelete = false"
    />
  </div>
</template>

<style scoped>
.gallery {
  min-height: 100dvh;
}

.bar {
  display: flex;
  align-items: center;
  gap: 0.7rem;
  padding: 0.8rem 1rem;
}

.bar h1 {
  font-size: clamp(1.2rem, 4vw, 1.8rem);
  margin: 0;
}

.who {
  width: 48px;
  height: 48px;
  border-radius: 50%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 1.5rem;
}

.spacer {
  flex: 1;
}

.big-btn {
  text-decoration: none;
}

main {
  padding: 0.5rem 1rem 2rem;
}

.grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(210px, 1fr));
  gap: 1rem;
}

.piece {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  background: #fff;
  border-radius: 18px;
  padding: 0.6rem;
  box-shadow: var(--shadow);
  transition: transform 0.1s ease;
  text-align: left;
}

.piece:active {
  transform: scale(0.97);
}

.piece img {
  width: 100%;
  aspect-ratio: 4 / 3;
  object-fit: contain;
  background: #fff;
  border-radius: 12px;
  border: 2px solid var(--line);
}

.piece-title {
  font-weight: 700;
  font-size: 1.05rem;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.piece-date {
  color: var(--ink-soft);
  font-size: 0.85rem;
}

.empty {
  text-align: center;
  padding: 3rem 1rem;
  color: var(--ink-soft);
  font-size: 1.3rem;
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
  align-items: center;
}

.empty-icon {
  font-size: 4rem;
  margin: 0;
}

.viewer {
  width: min(880px, 96vw);
  text-align: center;
}

.viewer-head {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.6rem;
}

.viewer-head h2 {
  margin: 0;
}

.rename {
  font-size: 1.3rem;
  padding: 0.3rem 0.7rem;
  border: 3px solid var(--line);
  border-radius: 14px;
  outline-color: var(--purple);
  max-width: 60%;
}

.viewer-date {
  color: var(--ink-soft);
  margin: 0.2rem 0 0.7rem;
}

.viewer-img {
  max-height: 58dvh;
  object-fit: contain;
  border-radius: 14px;
  border: 3px solid var(--line);
  background: #fff;
}
</style>
