<script setup lang="ts">
const props = defineProps<{ message?: string }>()
const emit = defineEmits<{ pass: []; close: [] }>()

const sounds = useSounds()
const a = ref(0)
const b = ref(0)
const answer = ref('')
const wrong = ref(false)
const input = ref<HTMLInputElement>()

function newQuestion() {
  a.value = 3 + Math.floor(Math.random() * 7)
  b.value = 3 + Math.floor(Math.random() * 7)
  answer.value = ''
}
newQuestion()

function check() {
  if (Number(answer.value) === a.value * b.value) {
    emit('pass')
  } else {
    sounds.uhoh()
    wrong.value = true
    setTimeout(() => (wrong.value = false), 500)
    newQuestion()
    input.value?.focus()
  }
}

onMounted(() => input.value?.focus())
</script>

<template>
  <div class="modal-backdrop" @click.self="emit('close')">
    <div class="modal-card gate" :class="{ wrong }">
      <h2 class="modal-title">🧑‍🦱 Ask a grown-up!</h2>
      <p class="hint">{{ props.message || 'A grown-up needs to answer this one:' }}</p>
      <p class="question">What is {{ a }} × {{ b }}?</p>
      <form @submit.prevent="check">
        <input
          ref="input"
          v-model="answer"
          class="answer"
          type="number"
          inputmode="numeric"
          placeholder="?"
        />
        <div class="modal-actions">
          <button type="button" class="big-btn secondary" @click="emit('close')">Never mind</button>
          <button type="submit" class="big-btn">OK</button>
        </div>
      </form>
    </div>
  </div>
</template>

<style scoped>
.gate {
  text-align: center;
  min-width: min(380px, 90vw);
}

.gate.wrong {
  animation: wiggle 0.4s;
}

@keyframes wiggle {
  0%,
  100% {
    transform: translateX(0);
  }
  25% {
    transform: translateX(-10px);
  }
  75% {
    transform: translateX(10px);
  }
}

.hint {
  color: var(--ink-soft);
  margin: 0 0 0.4rem;
}

.question {
  font-size: 1.8rem;
  font-weight: 700;
  margin: 0.4rem 0 1rem;
}

.answer {
  font-size: 2rem;
  width: 140px;
  text-align: center;
  padding: 0.4rem;
  border: 3px solid var(--line);
  border-radius: 16px;
  outline-color: var(--purple);
}
</style>
