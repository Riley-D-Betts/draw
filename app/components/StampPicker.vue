<script setup lang="ts">
import { STAMPS } from '~/utils/stamps'

const emit = defineEmits<{ pick: [stamp: string]; close: [] }>()
const sounds = useSounds()
</script>

<template>
  <div class="modal-backdrop" @click.self="emit('close')">
    <div class="modal-card">
      <h2 class="modal-title">Pick a stamp!</h2>
      <div class="stamps">
        <button
          v-for="s in STAMPS"
          :key="s"
          class="stamp"
          @click="sounds.pop(); emit('pick', s)"
        >
          {{ s }}
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.stamps {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(64px, 1fr));
  gap: 0.4rem;
  width: min(600px, 88vw);
}

.stamp {
  font-size: 2.2rem;
  padding: 0.35rem;
  border-radius: 16px;
  background: var(--bg);
  transition: transform 0.08s ease;
}

.stamp:active {
  transform: scale(1.25);
}
</style>
