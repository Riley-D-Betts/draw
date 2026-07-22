<script setup lang="ts">
import { createLineartConverter, type LineartConverter } from '~/utils/photoToLineart'

const emit = defineEmits<{ done: [canvas: HTMLCanvasElement]; close: [] }>()

const sounds = useSounds()
const converter = shallowRef<LineartConverter | null>(null)
const detail = ref(0.55)
const busy = ref(false)
const error = ref('')
const previewBox = ref<HTMLDivElement>()
let current: HTMLCanvasElement | null = null

async function onFile(e: Event) {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = '' // allow re-picking the same photo
  if (!file) return
  busy.value = true
  error.value = ''
  try {
    converter.value = await createLineartConverter(file)
    await nextTick() // the preview box only exists once `converter` is set
    rerender()
  } catch {
    error.value = "That photo couldn't be read — try another one."
    converter.value = null
  } finally {
    busy.value = false
  }
}

function rerender() {
  if (!converter.value || !previewBox.value) return
  current = converter.value.render(detail.value)
  previewBox.value.replaceChildren(current)
}

watch(detail, rerender)

function finish() {
  if (!current) return
  sounds.success()
  emit('done', current)
}
</script>

<template>
  <div class="modal-backdrop" @click.self="emit('close')">
    <div class="modal-card photo">
      <h2 class="modal-title">📷 Photo → coloring page</h2>

      <label v-if="!converter" class="drop">
        <input type="file" accept="image/*" @change="onFile" />
        <span class="drop-icon">🖼️</span>
        <span>{{ busy ? 'Working my magic…' : 'Tap to choose a photo' }}</span>
        <span class="fine">The photo stays on this device — nothing is uploaded.</span>
      </label>

      <p v-if="error" class="error">{{ error }}</p>

      <template v-if="converter">
        <div ref="previewBox" class="preview" />
        <div class="slider-row">
          <span>🐢 Simple</span>
          <input v-model.number="detail" type="range" min="0" max="1" step="0.05" />
          <span>Detailed 🐇</span>
        </div>
        <div class="modal-actions">
          <button class="big-btn secondary" @click="converter = null">Other photo</button>
          <button class="big-btn" @click="finish">🖍️ Color it!</button>
        </div>
      </template>
      <div v-else class="modal-actions">
        <button class="big-btn secondary" @click="emit('close')">Cancel</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.photo {
  width: min(680px, 96vw);
  text-align: center;
}

.drop {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
  align-items: center;
  justify-content: center;
  border: 4px dashed var(--line);
  border-radius: 22px;
  padding: 2.4rem 1rem;
  cursor: pointer;
  font-size: 1.2rem;
  font-weight: 700;
}

.drop input {
  display: none;
}

.drop-icon {
  font-size: 3rem;
}

.fine {
  font-size: 0.85rem;
  font-weight: 400;
  color: var(--ink-soft);
}

.error {
  color: var(--red);
}

.preview {
  background: #fff;
  border-radius: 16px;
  border: 3px solid var(--line);
  overflow: hidden;
  max-height: 52dvh;
  display: flex;
  align-items: center;
  justify-content: center;
}

.preview :deep(canvas) {
  max-width: 100%;
  max-height: 52dvh;
  object-fit: contain;
}

.slider-row {
  display: flex;
  align-items: center;
  gap: 0.8rem;
  justify-content: center;
  margin-top: 0.9rem;
  font-weight: 700;
}

.slider-row input {
  flex: 1;
  max-width: 300px;
  accent-color: var(--purple);
  height: 34px;
}
</style>
