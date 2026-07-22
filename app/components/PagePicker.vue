<script setup lang="ts">
import { BUILTIN_PAGES, type ColoringPage } from '~/utils/coloringPages'

const emit = defineEmits<{
  blank: []
  photo: []
  pick: [page: ColoringPage & { type: 'builtin' | 'custom' }]
  close: []
}>()

const sounds = useSounds()
const { data: custom } = useFetch<ColoringPage[]>('/api/coloring-pages', { default: () => [] })
</script>

<template>
  <div class="modal-backdrop" @click.self="emit('close')">
    <div class="modal-card picker">
      <h2 class="modal-title">What shall we color?</h2>

      <div class="pages">
        <button class="page special" @click="sounds.tap(); emit('blank')">
          <span class="thumb">⬜</span>
          <span>Blank page</span>
        </button>
        <button class="page special" @click="sounds.tap(); emit('photo')">
          <span class="thumb">📷</span>
          <span>From a photo</span>
        </button>
        <button
          v-for="p in BUILTIN_PAGES"
          :key="p.id"
          class="page"
          @click="sounds.tap(); emit('pick', { ...p, type: 'builtin' })"
        >
          <img :src="p.src" :alt="p.title" loading="lazy" />
          <span>{{ p.title }}</span>
        </button>
        <button
          v-for="p in custom ?? []"
          :key="p.id"
          class="page"
          @click="sounds.tap(); emit('pick', { ...p, type: 'custom' })"
        >
          <img :src="p.src" :alt="p.title" loading="lazy" />
          <span>{{ p.title }}</span>
        </button>
      </div>

      <p class="tip">
        Grown-ups: drop extra pages (SVG or PNG) into <code>data/coloring-pages/</code> and they
        show up here.
      </p>
    </div>
  </div>
</template>

<style scoped>
.picker {
  width: min(760px, 96vw);
}

.pages {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(140px, 1fr));
  gap: 0.7rem;
}

.page {
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
  align-items: center;
  background: var(--bg);
  border-radius: 18px;
  padding: 0.6rem;
  font-size: 1.05rem;
  font-weight: 700;
  border: 3px solid transparent;
  transition: transform 0.08s ease;
}

.page:active {
  transform: scale(0.96);
}

.page:hover {
  border-color: var(--purple);
}

.page img,
.thumb {
  width: 100%;
  aspect-ratio: 4 / 3;
  object-fit: contain;
  background: #fff;
  border-radius: 12px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 3rem;
}

.tip {
  margin: 1rem 0 0;
  color: var(--ink-soft);
  font-size: 0.9rem;
  text-align: center;
}

.tip code {
  background: var(--bg);
  padding: 0.1rem 0.4rem;
  border-radius: 8px;
}
</style>
