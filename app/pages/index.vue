<script setup lang="ts">
import type { Profile } from '~/composables/useProfiles'

const { profiles, load, create, update, remove } = useProfiles()
const sounds = useSounds()
const ready = ref(false)
const adding = ref(false)
const editing = ref<Profile | null>(null)

onMounted(async () => {
  await load(true)
  ready.value = true
})

function open(p: Profile) {
  sounds.tap()
  navigateTo(`/draw/${p.id}`)
}

async function onSave(data: { name: string; avatar: string; color: string }) {
  if (editing.value) {
    await update(editing.value.id, data)
  } else {
    const p = await create(data)
    sounds.success()
    adding.value = false
    navigateTo(`/draw/${p.id}`)
    return
  }
  editing.value = null
  adding.value = false
}

async function onRemove() {
  if (editing.value) await remove(editing.value.id)
  editing.value = null
}
</script>

<template>
  <div class="home">
    <header>
      <h1>🎨 Little Artists</h1>
      <p class="subtitle">Who's drawing today?</p>
    </header>

    <main v-if="ready">
      <div class="cards">
        <div v-for="p in profiles" :key="p.id" class="card-wrap">
          <button class="profile-card" @click="open(p)">
            <span class="avatar" :style="{ background: p.color }">{{ p.avatar }}</span>
            <span class="name">{{ p.name }}</span>
          </button>
          <div class="card-actions">
            <NuxtLink class="mini" :to="`/gallery/${p.id}`" title="Gallery">🖼️</NuxtLink>
            <button class="mini" title="Edit" @click="editing = p">✏️</button>
          </div>
        </div>

        <button class="profile-card add" @click="adding = true">
          <span class="avatar plus">＋</span>
          <span class="name">New artist</span>
        </button>
      </div>

      <p v-if="!profiles.length" class="empty">
        Welcome! Tap <strong>New artist</strong> to add your first little artist.
      </p>
    </main>

    <ProfileEditor
      v-if="adding || editing"
      :profile="editing"
      @save="onSave"
      @remove="onRemove"
      @close="adding = false; editing = null"
    />
  </div>
</template>

<style scoped>
.home {
  min-height: 100dvh;
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 2.5rem 1rem;
  background:
    radial-gradient(circle at 15% 20%, rgba(255, 209, 102, 0.35), transparent 30%),
    radial-gradient(circle at 85% 15%, rgba(255, 126, 179, 0.25), transparent 32%),
    radial-gradient(circle at 80% 85%, rgba(6, 214, 160, 0.2), transparent 30%),
    var(--bg);
}

header {
  text-align: center;
}

h1 {
  font-size: clamp(2.2rem, 6vw, 3.4rem);
  margin: 0;
  color: var(--purple);
  text-shadow: 3px 3px 0 rgba(255, 209, 102, 0.6);
}

.subtitle {
  font-size: 1.4rem;
  color: var(--ink-soft);
  margin: 0.4rem 0 2rem;
}

.cards {
  display: flex;
  flex-wrap: wrap;
  gap: 1.4rem;
  justify-content: center;
  max-width: 900px;
}

.card-wrap {
  position: relative;
}

.profile-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.7rem;
  background: var(--card);
  border-radius: 26px;
  padding: 1.4rem 1.6rem 1.1rem;
  min-width: 170px;
  box-shadow: var(--shadow);
  transition: transform 0.1s ease;
}

.profile-card:active {
  transform: scale(0.96);
}

.avatar {
  width: 104px;
  height: 104px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 3.2rem;
  box-shadow: inset 0 -6px 0 rgba(0, 0, 0, 0.12);
}

.avatar.plus {
  background: var(--bg);
  color: var(--ink-soft);
  border: 4px dashed var(--line);
}

.name {
  font-size: 1.35rem;
  font-weight: 700;
  max-width: 160px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.card-actions {
  position: absolute;
  top: -10px;
  right: -10px;
  display: flex;
  gap: 0.3rem;
}

.mini {
  width: 40px;
  height: 40px;
  border-radius: 50%;
  background: #fff;
  border: 3px solid var(--line);
  font-size: 1.05rem;
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: var(--shadow);
  text-decoration: none;
}

.empty {
  margin-top: 2rem;
  font-size: 1.2rem;
  color: var(--ink-soft);
}
</style>
