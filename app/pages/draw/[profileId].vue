<script setup lang="ts">
import {
  PaintEngine,
  CANVAS_W,
  CANVAS_H,
  type ToolId,
  type ShapeId,
  type Point,
} from '~/utils/paintEngine'
import type { ColoringPage } from '~/utils/coloringPages'
import { PALETTE, SIZES } from '~/utils/palette'

interface LineartRef {
  type: 'builtin' | 'custom' | 'photo'
  src?: string
}

const route = useRoute()
const router = useRouter()
const profileId = route.params.profileId as string
const { load, byId } = useProfiles()
const sounds = useSounds()

const profile = computed(() => byId(profileId))

const wrapEl = ref<HTMLDivElement>()
const areaEl = ref<HTMLDivElement>()
const paintEl = ref<HTMLCanvasElement>()
const lineEl = ref<HTMLCanvasElement>()
const previewEl = ref<HTMLCanvasElement>()
const engine = shallowRef<PaintEngine>()

const tool = ref<ToolId>('brush')
const color = ref('#e53935')
const size = ref(SIZES[1]!)
const shape = ref<ShapeId>('circle')
const stamp = ref('⭐')
const canUndo = ref(false)
const canRedo = ref(false)
const dirty = ref(false)
const saving = ref(false)
const loading = ref(true)

const drawingId = ref<string | null>(null)
const pageTitle = ref<string | null>(null)
const lineartRef = ref<LineartRef | null>(null)

const showStamps = ref(false)
const showPages = ref(false)
const showPhoto = ref(false)
const toast = ref('')
let toastTimer: ReturnType<typeof setTimeout> | undefined

type PendingAction = { kind: 'blank' | 'page' | 'photo'; page?: ColoringPage & { type: 'builtin' | 'custom' } } | { kind: 'leave'; to: string }
const pending = ref<PendingAction | null>(null)
let leaveApproved = false
// Guards against async races: strokes drawn while a save uploads must stay
// "unsaved", and a save that finishes after the kid switched pages must not
// re-attach its old drawing id to the new page.
let strokeEpoch = 0
let pageGen = 0

// Auto-save: debounce after the last change, wait out active strokes, and
// serialize saves so a manual tap can never race the background one.
const AUTOSAVE_DELAY = 4000
let autosaveTimer: ReturnType<typeof setTimeout> | undefined
let saveChain: Promise<boolean> = Promise.resolve(true)

const saveState = computed(() =>
  saving.value ? 'saving' : dirty.value ? 'dirty' : drawingId.value ? 'saved' : 'blank',
)
const SAVE_FACES: Record<string, [string, string]> = {
  saving: ['💫', 'Saving…'],
  dirty: ['⭐', 'Save'],
  saved: ['✅', 'Saved'],
  blank: ['⭐', 'Save'],
}

function scheduleAutosave(delay = AUTOSAVE_DELAY) {
  clearTimeout(autosaveTimer)
  autosaveTimer = setTimeout(() => {
    if (engine.value?.isDrawing) {
      scheduleAutosave(1500) // finish the stroke first
    } else if (dirty.value) {
      void save(false)
    }
  }, delay)
}

function onVisibilityChange() {
  if (document.visibilityState === 'hidden' && dirty.value && !engine.value?.isDrawing) {
    void save(false) // best-effort flush when the tab goes away
  }
}

const TOOLS: { id: ToolId; icon: string; label: string }[] = [
  { id: 'brush', icon: '🖌️', label: 'Brush' },
  { id: 'marker', icon: '🖊️', label: 'Marker' },
  { id: 'crayon', icon: '🖍️', label: 'Crayon' },
  { id: 'rainbow', icon: '🌈', label: 'Rainbow' },
  { id: 'sparkle', icon: '✨', label: 'Sparkles' },
  { id: 'eraser', icon: '🧽', label: 'Eraser' },
  { id: 'fill', icon: '🪣', label: 'Fill' },
  { id: 'shape', icon: '🔷', label: 'Shapes' },
  { id: 'stamp', icon: '😀', label: 'Stamps' },
]

const SHAPES: { id: ShapeId; icon: string }[] = [
  { id: 'line', icon: '➖' },
  { id: 'circle', icon: '⚪' },
  { id: 'square', icon: '⬜' },
  { id: 'star', icon: '⭐' },
  { id: 'heart', icon: '❤️' },
]

/* ---------------- setup ---------------- */

onMounted(async () => {
  await load()
  if (!profile.value) {
    await navigateTo('/', { replace: true })
    return
  }

  const eng = new PaintEngine(paintEl.value!, lineEl.value!, previewEl.value!)
  eng.tool = tool.value
  eng.color = color.value
  eng.size = size.value
  eng.shape = shape.value
  eng.stamp = stamp.value
  eng.onHistory = (u, r) => {
    canUndo.value = u
    canRedo.value = r
  }
  eng.onDirty = () => {
    strokeEpoch++
    dirty.value = true
    scheduleAutosave()
  }
  engine.value = eng
  window.addEventListener('beforeunload', onBeforeUnload)
  document.addEventListener('visibilitychange', onVisibilityChange)

  fitCanvas()
  resizeObserver = new ResizeObserver(fitCanvas)
  resizeObserver.observe(areaEl.value!)
  window.addEventListener('resize', fitCanvas)

  const wanted = route.query.drawing
  if (typeof wanted === 'string' && wanted) {
    try {
      await openExisting(wanted)
    } catch {
      showToast("Couldn't open that drawing 😕")
    }
  }
  loading.value = false
})

let resizeObserver: ResizeObserver | undefined
onBeforeUnmount(() => {
  resizeObserver?.disconnect()
  window.removeEventListener('resize', fitCanvas)
  window.removeEventListener('beforeunload', onBeforeUnload)
  document.removeEventListener('visibilitychange', onVisibilityChange)
  clearTimeout(toastTimer)
  clearTimeout(autosaveTimer)
})

function onBeforeUnload(e: BeforeUnloadEvent) {
  if (dirty.value) {
    e.preventDefault()
    e.returnValue = ''
  }
}

function fitCanvas() {
  const area = areaEl.value
  const wrap = wrapEl.value
  if (!area || !wrap) return
  // Clamp to the real viewport: a transiently wide measurement (e.g. during
  // mobile viewport setup) must never size the canvas past the screen.
  const availW = Math.min(area.clientWidth, document.documentElement.clientWidth) - 12
  const availH = Math.min(area.clientHeight, document.documentElement.clientHeight) - 12
  const scale = Math.min(availW / CANVAS_W, availH / CANVAS_H)
  wrap.style.width = `${Math.max(100, CANVAS_W * scale)}px`
  wrap.style.height = `${Math.max(75, CANVAS_H * scale)}px`
}

async function openExisting(id: string) {
  const list = await $fetch<
    { id: string; title: string; hasLine: boolean; lineart: LineartRef | null }[]
  >(`/api/profiles/${profileId}/drawings`)
  const meta = list.find((m) => m.id === id)
  if (!meta || !engine.value) return
  await engine.value.loadPaintImage(`/api/drawings/${profileId}/${meta.id}.paint.png`)
  if (meta.hasLine) {
    await engine.value.loadLineImage(`/api/drawings/${profileId}/${meta.id}.line.png`)
  }
  drawingId.value = meta.id
  pageTitle.value = meta.title
  lineartRef.value = meta.lineart
  pageGen++
}

/* ---------------- pointer wiring ---------------- */

function toPoint(e: { clientX: number; clientY: number }): Point {
  const rect = paintEl.value!.getBoundingClientRect()
  return {
    x: ((e.clientX - rect.left) * CANVAS_W) / rect.width,
    y: ((e.clientY - rect.top) * CANVAS_H) / rect.height,
  }
}

function onPointerDown(e: PointerEvent) {
  // Primary pointer + main button only: palms, extra fingers and right-clicks
  // must not paint. Also ignore input while an existing drawing is loading.
  if (!e.isPrimary || e.button !== 0 || loading.value || !engine.value) return
  e.preventDefault()
  wrapEl.value?.setPointerCapture(e.pointerId)
  if (tool.value === 'fill' || tool.value === 'stamp') sounds.pop()
  engine.value.pointerDown(toPoint(e), e.pointerId)
}

function onPointerMove(e: PointerEvent) {
  if (!engine.value) return
  const events = e.getCoalescedEvents?.() ?? []
  const pts = (events.length ? events : [e]).map(toPoint)
  engine.value.pointerMoveMany(pts, e.pointerId)
}

function onPointerUp(e: PointerEvent) {
  engine.value?.pointerUp(toPoint(e), e.pointerId)
}

function onPointerCancel(e: PointerEvent) {
  engine.value?.pointerCancel(e.pointerId)
}

/* ---------------- tool state ---------------- */

function setTool(id: ToolId) {
  tool.value = id
  engine.value && (engine.value.tool = id)
  sounds.tap()
  if (id === 'stamp') showStamps.value = true
}

function setColor(c: string) {
  color.value = c
  engine.value && (engine.value.color = c)
  sounds.tap()
  // Picking a color while erasing should switch back to painting.
  if (tool.value === 'eraser') setTool('brush')
}

function setSize(s: number) {
  size.value = s
  engine.value && (engine.value.size = s)
  sounds.tap()
}

function setShape(s: ShapeId) {
  shape.value = s
  engine.value && (engine.value.shape = s)
  sounds.tap()
}

function pickStamp(s: string) {
  stamp.value = s
  engine.value && (engine.value.stamp = s)
  showStamps.value = false
}

/* ---------------- page / save flow ---------------- */

function showToast(msg: string) {
  toast.value = msg
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => (toast.value = ''), 2200)
}

function save(manual = false): Promise<boolean> {
  const run = saveChain.then(() => doSave(manual))
  saveChain = run.catch(() => false)
  return run
}

async function doSave(manual: boolean): Promise<boolean> {
  const eng = engine.value
  if (!eng) return false
  // Background saves only run when there's something new; a manual tap always
  // saves (kids like the ding).
  if (!manual && !dirty.value) return true
  saving.value = true
  const epoch = strokeEpoch
  const gen = pageGen
  try {
    const meta = await $fetch<{ id: string; title: string }>(
      `/api/profiles/${profileId}/drawings`,
      {
        method: 'POST',
        body: {
          id: drawingId.value ?? undefined,
          title: pageTitle.value ?? 'My drawing',
          composite: eng.getComposite().toDataURL('image/png'),
          paint: eng.paint.toDataURL('image/png'),
          line: eng.hasLine ? eng.line.toDataURL('image/png') : null,
          lineart: lineartRef.value,
        },
      },
    )
    if (gen === pageGen) {
      drawingId.value = meta.id
      if (epoch === strokeEpoch) dirty.value = false
    }
    if (manual) {
      sounds.success()
      showToast('Saved to your gallery! ⭐')
    }
    return true
  } catch {
    if (manual) {
      sounds.uhoh()
      showToast("Uh oh — couldn't save. Try again?")
    } else if (gen === pageGen) {
      scheduleAutosave(10_000) // server hiccup — quietly retry
    }
    return false
  } finally {
    saving.value = false
  }
}

function requestAction(action: PendingAction) {
  if (dirty.value) {
    // Auto-save flushes silently; the kid only sees a modal if saving FAILS.
    void saveThen(action, false)
  } else {
    void performAction(action)
  }
}

async function performAction(action: PendingAction) {
  pending.value = null
  const eng = engine.value
  switch (action.kind) {
    case 'leave':
      leaveApproved = true
      await navigateTo(action.to)
      return
    case 'blank':
      eng?.reset()
      startFresh(null, null)
      return
    case 'photo':
      showPhoto.value = true
      return
    case 'page': {
      const page = action.page!
      try {
        const img = new Image()
        await new Promise<void>((resolve, reject) => {
          img.onload = () => resolve()
          img.onerror = () => reject(new Error('load failed'))
          img.src = page.src
        })
        eng?.reset()
        eng?.setLine(img)
        startFresh({ type: page.type, src: page.src }, page.title)
      } catch {
        showToast("Couldn't load that page 😕")
      }
    }
  }
}

function startFresh(art: LineartRef | null, title: string | null) {
  pageGen++
  drawingId.value = null
  lineartRef.value = art
  pageTitle.value = title
  dirty.value = false
}

function onPhotoDone(canvas: HTMLCanvasElement) {
  const eng = engine.value
  showPhoto.value = false
  eng?.reset()
  eng?.setLine(canvas, canvas.width, canvas.height)
  startFresh({ type: 'photo' }, 'My photo page')
}

async function saveThen(action: PendingAction, manual = true) {
  if (await save(manual)) {
    void performAction(action)
  } else {
    pending.value = action // couldn't save — let a human decide
  }
}

function pickPage(page: ColoringPage & { type: 'builtin' | 'custom' }) {
  showPages.value = false
  requestAction({ kind: 'page', page })
}

onBeforeRouteLeave((to) => {
  if (dirty.value && !leaveApproved) {
    void saveThen({ kind: 'leave', to: to.fullPath }, false)
    return false
  }
})
</script>

<template>
  <div class="studio">
    <header class="bar">
      <button class="icon-btn" title="All artists" @click="requestAction({ kind: 'leave', to: '/' })">
        ⬅️
      </button>
      <span v-if="profile" class="who" :style="{ background: profile.color }">
        {{ profile.avatar }}
      </span>
      <span class="who-name">{{ profile?.name }}</span>

      <span class="spacer" />

      <button
        class="icon-btn hide-sm"
        title="New blank page"
        @click="requestAction({ kind: 'blank' })"
      >
        📄
      </button>
      <button class="icon-btn" title="Coloring pages" @click="showPages = true">📖</button>
      <button
        class="icon-btn"
        title="Gallery"
        @click="requestAction({ kind: 'leave', to: `/gallery/${profileId}` })"
      >
        🖼️
      </button>

      <span class="spacer" />

      <button class="icon-btn" title="Undo" :disabled="!canUndo" @click="engine?.undo()">↩️</button>
      <button class="icon-btn" title="Redo" :disabled="!canRedo" @click="engine?.redo()">↪️</button>
      <button class="icon-btn hide-sm" title="Sounds on/off" @click="sounds.toggle()">
        {{ sounds.muted.value ? '🔇' : '🔊' }}
      </button>
      <button class="big-btn save" :data-state="saveState" @click="save(true)">
        <span>{{ SAVE_FACES[saveState]![0] }}</span>
        <span class="save-word">{{ SAVE_FACES[saveState]![1] }}</span>
      </button>
    </header>

    <div class="mid">
      <aside class="tools">
        <button
          v-for="t in TOOLS"
          :key="t.id"
          class="tool"
          :class="{ active: tool === t.id }"
          :title="t.label"
          @click="setTool(t.id)"
        >
          <span class="tool-icon">{{ t.id === 'stamp' ? stamp : t.icon }}</span>
          <span class="tool-label">{{ t.label }}</span>
        </button>
      </aside>

      <div ref="areaEl" class="canvas-area">
        <div
          ref="wrapEl"
          class="canvas-wrap"
          @contextmenu.prevent
          @pointerdown="onPointerDown"
          @pointermove="onPointerMove"
          @pointerup="onPointerUp"
          @pointercancel="onPointerCancel"
        >
          <canvas ref="paintEl" class="layer paint" />
          <canvas ref="lineEl" class="layer line" />
          <canvas ref="previewEl" class="layer preview" />
        </div>
      </div>
    </div>

    <footer class="bottom">
      <div v-if="tool === 'shape'" class="sub-row">
        <button
          v-for="s in SHAPES"
          :key="s.id"
          class="shape-btn"
          :class="{ active: shape === s.id }"
          @click="setShape(s.id)"
        >
          {{ s.icon }}
        </button>
        <span class="sub-hint">Drag on the page to stretch your shape!</span>
      </div>
      <div v-if="tool === 'stamp'" class="sub-row">
        <button class="shape-btn active" @click="showStamps = true">{{ stamp }}</button>
        <button class="big-btn secondary small" @click="showStamps = true">Change stamp</button>
        <span class="sub-hint">Tap the page to stamp!</span>
      </div>

      <div class="main-row">
        <div class="sizes">
          <button
            v-for="s in SIZES"
            :key="s"
            class="size-btn"
            :class="{ active: size === s }"
            :title="`Size ${s}`"
            @click="setSize(s)"
          >
            <span
              class="dot"
              :style="{
                width: `${8 + s * 0.45}px`,
                height: `${8 + s * 0.45}px`,
                background: tool === 'eraser' ? '#ccc' : color,
              }"
            />
          </button>
        </div>

        <div class="colors">
          <button
            v-for="c in PALETTE"
            :key="c"
            class="swatch"
            :class="{ active: color === c }"
            :style="{ background: c }"
            :aria-label="`color ${c}`"
            @click="setColor(c)"
          />
          <label class="swatch custom" title="Any color!">
            🎨
            <input type="color" :value="color" @input="setColor(($event.target as HTMLInputElement).value)" />
          </label>
        </div>
      </div>
    </footer>

    <StampPicker v-if="showStamps" @pick="pickStamp" @close="showStamps = false" />
    <PagePicker
      v-if="showPages"
      @blank="showPages = false; requestAction({ kind: 'blank' })"
      @photo="showPages = false; requestAction({ kind: 'photo' })"
      @pick="pickPage"
      @close="showPages = false"
    />
    <PhotoConverter v-if="showPhoto" @done="onPhotoDone" @close="showPhoto = false" />

    <div v-if="pending" class="modal-backdrop">
      <div class="modal-card confirm">
        <h2 class="modal-title">😮 Uh oh — couldn't save!</h2>
        <p class="confirm-hint">Is the server sleeping? Your latest scribbles aren't saved yet.</p>
        <div class="modal-actions">
          <button class="big-btn" @click="saveThen(pending!)">🔁 Try again</button>
          <button class="big-btn danger" @click="performAction(pending!)">Leave anyway</button>
          <button class="big-btn secondary" @click="pending = null">Keep drawing</button>
        </div>
      </div>
    </div>

    <div v-if="toast" class="toast">{{ toast }}</div>
  </div>
</template>

<style scoped>
.studio {
  height: 100dvh;
  display: grid;
  grid-template-rows: auto 1fr auto;
  /* minmax(0, …) pins the track to the viewport — otherwise the wide color
     row's min-content blows the whole layout out past a phone screen. */
  grid-template-columns: minmax(0, 1fr);
  overflow: hidden;
}

.bar {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  padding: 0.5rem 0.7rem;
  flex-wrap: wrap;
}

.who {
  width: 44px;
  height: 44px;
  border-radius: 50%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 1.4rem;
}

.who-name {
  font-weight: 700;
  font-size: 1.15rem;
  max-width: 130px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.spacer {
  flex: 1;
}

.save {
  min-height: 54px;
  background: var(--teal);
}

.mid {
  display: flex;
  /* Grid items default to min-size:auto — without these the oversized canvas
     would lock the row wide and the ResizeObserver would never see a shrink. */
  min-width: 0;
  min-height: 0;
}

.tools {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
  padding: 0.3rem 0.5rem;
  overflow-y: auto;
  scrollbar-width: thin;
}

.tool {
  display: flex;
  flex-direction: column;
  align-items: center;
  width: 74px;
  padding: 0.35rem 0.2rem;
  border-radius: 16px;
  background: rgba(255, 255, 255, 0.65);
  border: 3px solid transparent;
  flex-shrink: 0;
}

.tool.active {
  background: #fff;
  border-color: var(--purple);
  box-shadow: var(--shadow);
}

.tool-icon {
  font-size: 1.7rem;
  line-height: 1.2;
}

.tool-label {
  font-size: 0.78rem;
  font-weight: 700;
}

.canvas-area {
  flex: 1;
  min-width: 0;
  min-height: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0.3rem;
}

.canvas-wrap {
  position: relative;
  background: #fff;
  border-radius: 14px;
  box-shadow: 0 4px 20px rgba(74, 59, 107, 0.18);
  touch-action: none;
  cursor: crosshair;
  overflow: hidden;
}

.layer {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}

.layer.line,
.layer.preview {
  pointer-events: none;
}

.layer.line {
  mix-blend-mode: multiply;
}

.bottom {
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
  padding: 0.35rem 0.6rem 0.6rem;
}

.sub-row {
  display: flex;
  align-items: center;
  gap: 0.45rem;
}

.shape-btn {
  width: 52px;
  height: 52px;
  font-size: 1.6rem;
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.65);
  border: 3px solid transparent;
}

.shape-btn.active {
  background: #fff;
  border-color: var(--purple);
  box-shadow: var(--shadow);
}

.sub-hint {
  color: var(--ink-soft);
  font-size: 0.95rem;
}

.big-btn.small {
  min-height: 44px;
  font-size: 1rem;
  padding: 0.3rem 0.9rem;
}

.main-row {
  display: flex;
  align-items: center;
  gap: 0.7rem;
  min-width: 0;
}

.sizes {
  display: flex;
  gap: 0.3rem;
}

.size-btn {
  width: 50px;
  height: 50px;
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.65);
  border: 3px solid transparent;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.size-btn.active {
  background: #fff;
  border-color: var(--purple);
  box-shadow: var(--shadow);
}

.dot {
  border-radius: 50%;
  border: 1px solid rgba(0, 0, 0, 0.15);
}

.colors {
  display: flex;
  flex: 1;
  min-width: 0;
  gap: 0.35rem;
  overflow-x: auto;
  padding: 0.2rem;
  scrollbar-width: thin;
}

.swatch {
  width: 46px;
  height: 46px;
  min-width: 46px;
  border-radius: 50%;
  border: 3px solid rgba(0, 0, 0, 0.12);
  transition: transform 0.08s ease;
}

.swatch.active {
  border-color: var(--ink);
  transform: scale(1.18);
}

.swatch.custom {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: conic-gradient(red, yellow, lime, cyan, blue, magenta, red);
  font-size: 1.2rem;
  cursor: pointer;
  position: relative;
}

.swatch.custom input {
  position: absolute;
  inset: 0;
  opacity: 0;
  cursor: pointer;
}

.confirm {
  text-align: center;
}

.confirm-hint {
  color: var(--ink-soft);
  text-align: center;
  margin: 0;
}

/* ---------- phones (portrait & narrow): stack tools under the canvas ---------- */
@media (max-width: 700px) {
  .studio {
    padding-left: env(safe-area-inset-left);
    padding-right: env(safe-area-inset-right);
  }

  .bar {
    gap: 0.3rem;
    padding: 0.35rem 0.45rem;
  }

  .bar .icon-btn {
    width: 44px;
    height: 44px;
    font-size: 1.25rem;
    border-radius: 14px;
  }

  .hide-sm {
    display: none;
  }

  .who {
    width: 36px;
    height: 36px;
    font-size: 1.05rem;
  }

  .who-name {
    display: none;
  }

  .save {
    min-height: 44px;
    font-size: 1.15rem;
    padding: 0.4rem 0.8rem;
  }

  .save .save-word {
    display: none;
  }

  .mid {
    flex-direction: column;
  }

  .canvas-area {
    order: 1;
    padding: 0.2rem;
  }

  .tools {
    order: 2;
    flex-direction: row;
    overflow-x: auto;
    overflow-y: hidden;
    padding: 0.2rem 0.4rem;
    gap: 0.3rem;
  }

  .tool {
    width: 56px;
    padding: 0.2rem 0.1rem;
    border-width: 2px;
  }

  .tool-icon {
    font-size: 1.3rem;
  }

  .tool-label {
    font-size: 0.6rem;
  }

  .bottom {
    padding: 0.2rem 0.4rem;
    padding-bottom: calc(0.35rem + env(safe-area-inset-bottom));
  }

  .swatch {
    width: 38px;
    height: 38px;
    min-width: 38px;
  }

  .size-btn,
  .shape-btn {
    width: 42px;
    height: 42px;
  }

  .sub-hint {
    display: none;
  }

  .big-btn.small {
    min-height: 40px;
    font-size: 0.9rem;
  }
}

/* ---------- short landscape phones: keep the side rail but slim ---------- */
@media (max-height: 520px) and (min-width: 701px) {
  .bar {
    padding: 0.25rem 0.5rem;
  }

  .bar .icon-btn {
    width: 42px;
    height: 42px;
    font-size: 1.2rem;
  }

  .who {
    width: 34px;
    height: 34px;
    font-size: 1rem;
  }

  .who-name {
    display: none;
  }

  .save {
    min-height: 42px;
    font-size: 1.05rem;
  }

  .tool {
    width: 52px;
    padding: 0.2rem 0.1rem;
  }

  .tool-icon {
    font-size: 1.2rem;
  }

  .tool-label {
    display: none;
  }

  .bottom {
    padding: 0.15rem 0.4rem 0.3rem;
  }

  .swatch {
    width: 34px;
    height: 34px;
    min-width: 34px;
  }

  .size-btn,
  .shape-btn {
    width: 38px;
    height: 38px;
  }

  .sub-hint {
    display: none;
  }
}
</style>
