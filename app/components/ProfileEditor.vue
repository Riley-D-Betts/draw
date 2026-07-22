<script setup lang="ts">
import type { Profile } from '~/composables/useProfiles'
import { PROFILE_AVATARS, PROFILE_COLORS } from '~/utils/palette'

const props = defineProps<{ profile?: Profile | null }>()
const emit = defineEmits<{
  save: [data: { name: string; avatar: string; color: string }]
  remove: []
  close: []
}>()

const sounds = useSounds()
const name = ref(props.profile?.name ?? '')
const avatar = ref(props.profile?.avatar ?? PROFILE_AVATARS[0]!)
const color = ref(props.profile?.color ?? PROFILE_COLORS[0]!)
const showGate = ref(false)

function save() {
  if (!name.value.trim()) return
  emit('save', { name: name.value.trim(), avatar: avatar.value, color: color.value })
}
</script>

<template>
  <div class="modal-backdrop" @click.self="emit('close')">
    <div class="modal-card editor">
      <h2 class="modal-title">{{ props.profile ? '✏️ Edit artist' : '🎨 New artist' }}</h2>

      <div class="preview" :style="{ background: color }">{{ avatar }}</div>

      <input
        v-model="name"
        class="name-input"
        type="text"
        maxlength="40"
        placeholder="What's your name?"
        @keyup.enter="save"
      />

      <p class="label">Pick your animal</p>
      <div class="grid avatars">
        <button
          v-for="a in PROFILE_AVATARS"
          :key="a"
          class="cell"
          :class="{ active: a === avatar }"
          @click="avatar = a; sounds.tap()"
        >
          {{ a }}
        </button>
      </div>

      <p class="label">Pick your color</p>
      <div class="grid colors">
        <button
          v-for="c in PROFILE_COLORS"
          :key="c"
          class="cell color"
          :class="{ active: c === color }"
          :style="{ background: c }"
          :aria-label="`color ${c}`"
          @click="color = c; sounds.tap()"
        />
      </div>

      <div class="modal-actions">
        <button v-if="props.profile" class="big-btn danger" @click="showGate = true">
          🗑️ Remove
        </button>
        <button class="big-btn secondary" @click="emit('close')">Cancel</button>
        <button class="big-btn" :disabled="!name.trim()" @click="save">Save</button>
      </div>
    </div>

    <GrownUpGate
      v-if="showGate"
      message="Removing an artist needs a grown-up. Saved drawings stay safe on disk."
      @pass="emit('remove')"
      @close="showGate = false"
    />
  </div>
</template>

<style scoped>
.editor {
  width: min(560px, 94vw);
  text-align: center;
}

.preview {
  width: 96px;
  height: 96px;
  margin: 0 auto 0.8rem;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 3rem;
  box-shadow: var(--shadow);
}

.name-input {
  font-size: 1.5rem;
  padding: 0.5rem 1rem;
  border: 3px solid var(--line);
  border-radius: 16px;
  width: 100%;
  text-align: center;
  outline-color: var(--purple);
}

.label {
  margin: 1rem 0 0.4rem;
  color: var(--ink-soft);
}

.grid {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
  justify-content: center;
}

.cell {
  width: 52px;
  height: 52px;
  font-size: 1.7rem;
  border-radius: 14px;
  border: 3px solid transparent;
  background: var(--bg);
  display: flex;
  align-items: center;
  justify-content: center;
}

.cell.active {
  border-color: var(--purple);
  background: #fff;
  box-shadow: var(--shadow);
}

.cell.color {
  border: 3px solid rgba(0, 0, 0, 0.08);
}

.cell.color.active {
  border-color: var(--ink);
  transform: scale(1.12);
}
</style>
