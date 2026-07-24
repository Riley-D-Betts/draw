// End-to-end smoke test: boots the built server on a scratch DATA_DIR and
// drives the real UI with Playwright. Run `npm run build` first.
//
//   npm run smoke
//
// Chromium is resolved from PW_CHROMIUM, then Playwright's own download,
// then a system install.
import { spawn } from 'node:child_process'
import { mkdirSync, rmSync, existsSync } from 'node:fs'
import path from 'node:path'
import { chromium } from 'playwright-core'

const PORT = process.env.SMOKE_PORT || '3210'
const BASE = `http://localhost:${PORT}`
const ROOT = path.resolve(import.meta.dirname, '..')
const SMOKE_DIR = path.join(ROOT, '.smoke')
const SHOTS = path.join(SMOKE_DIR, 'shots')

const CHROMIUM_CANDIDATES = [
  process.env.PW_CHROMIUM,
  '/opt/pw-browsers/chromium',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
].filter(Boolean)

function fail(msg) {
  console.error(`\n❌ SMOKE FAIL: ${msg}`)
  process.exitCode = 1
  throw new Error(msg)
}

const ok = (msg) => console.log(`✅ ${msg}`)

async function waitForServer(url, ms = 15000) {
  const end = Date.now() + ms
  while (Date.now() < end) {
    try {
      const res = await fetch(url)
      if (res.ok) return
    } catch {}
    await new Promise((r) => setTimeout(r, 250))
  }
  fail(`server did not come up at ${url}`)
}

rmSync(SMOKE_DIR, { recursive: true, force: true })
mkdirSync(SHOTS, { recursive: true })

const server = spawn('node', ['.output/server/index.mjs'], {
  cwd: ROOT,
  env: {
    ...process.env,
    NITRO_PORT: PORT,
    PORT,
    DATA_DIR: path.join(SMOKE_DIR, 'data'),
  },
  stdio: 'inherit',
})

let browser
try {
  await waitForServer(`${BASE}/api/profiles`)
  ok('server is up')

  const executablePath = CHROMIUM_CANDIDATES.find((p) => existsSync(p))
  browser = await chromium.launch({
    headless: true,
    executablePath,
    args: ['--no-sandbox', '--force-color-profile=srgb'],
  })
  const page = await browser.newPage({ viewport: { width: 1360, height: 850 } })
  page.setDefaultTimeout(15000)

  const shot = (name) => page.screenshot({ path: path.join(SHOTS, `${name}.png`) })

  /* ---------- profile creation ---------- */
  await page.goto(BASE)
  await page.locator('.profile-card.add').click()
  await page.getByPlaceholder("What's your name?").fill('Smoke Kid')
  await page.locator('.cell', { hasText: '🦖' }).click()
  await shot('01-new-artist')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await page.waitForURL('**/draw/**')
  ok('profile created, landed in studio')

  const canvas = page.locator('.canvas-wrap')
  const box = async () => (await canvas.boundingBox()) ?? fail('canvas not visible')

  async function strokeAcross(fromX, fromY, toX, toY, steps = 12) {
    const b = await box()
    const sx = b.x + b.width * fromX
    const sy = b.y + b.height * fromY
    const ex = b.x + b.width * toX
    const ey = b.y + b.height * toY
    await page.mouse.move(sx, sy)
    await page.mouse.down()
    for (let i = 1; i <= steps; i++) {
      await page.mouse.move(sx + ((ex - sx) * i) / steps, sy + ((ey - sy) * i) / steps)
    }
    await page.mouse.up()
  }

  async function paintedPixels() {
    return page.evaluate(() => {
      const c = document.querySelector('.layer.paint')
      const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data
      let n = 0
      for (let i = 3; i < d.length; i += 4) if (d[i] > 0) n++
      return n
    })
  }

  /* ---------- draw with several tools ---------- */
  await strokeAcross(0.15, 0.2, 0.5, 0.35)
  const afterBrush = await paintedPixels()
  if (afterBrush < 500) fail(`brush stroke painted almost nothing (${afterBrush}px)`)
  ok(`brush painted ${afterBrush} px`)

  await page.locator('.tool', { hasText: 'Rainbow' }).click()
  await strokeAcross(0.2, 0.5, 0.75, 0.55)
  await page.locator('.tool', { hasText: 'Crayon' }).click()
  await strokeAcross(0.2, 0.7, 0.7, 0.75)
  await page.locator('.tool', { hasText: 'Sparkles' }).click()
  await strokeAcross(0.6, 0.2, 0.85, 0.4)

  // shapes
  await page.locator('.tool', { hasText: 'Shapes' }).click()
  await page.locator('.shape-btn', { hasText: '⭐' }).click()
  await strokeAcross(0.75, 0.6, 0.95, 0.9, 6)

  // stamps (picker opens automatically when selecting the tool)
  await page.locator('.tool', { hasText: 'Stamps' }).click()
  await page.locator('.stamp', { hasText: '🦖' }).click()
  const b1 = await box()
  await page.mouse.click(b1.x + b1.width * 0.1, b1.y + b1.height * 0.85)

  const afterTools = await paintedPixels()
  if (afterTools <= afterBrush) fail('other tools did not add pixels')
  ok(`tools painted up to ${afterTools} px`)

  // undo / redo
  const undoBtn = page.locator('.icon-btn[title="Undo"]')
  await undoBtn.click()
  await page.waitForTimeout(300)
  const afterUndo = await paintedPixels()
  if (afterUndo >= afterTools) fail('undo did not remove the stamp')
  await page.locator('.icon-btn[title="Redo"]').click()
  await page.waitForTimeout(300)
  const afterRedo = await paintedPixels()
  if (afterRedo <= afterUndo) fail('redo did not restore the stamp')
  ok('undo/redo work')

  // fill an enclosed shape region
  await page.locator('.tool', { hasText: 'Fill' }).click()
  await page.locator('.swatch').nth(10).click() // yellow
  const b2 = await box()
  await page.mouse.click(b2.x + b2.width * 0.85, b2.y + b2.height * 0.75)
  await page.waitForTimeout(400)
  const afterFill = await paintedPixels()
  if (afterFill <= afterRedo) fail('flood fill did not add pixels')
  ok(`flood fill painted (total ${afterFill} px)`)
  await shot('02-studio-drawn')

  /* ---------- auto-save (no button press) ---------- */
  await page.locator('.big-btn.save[data-state="saved"]').waitFor({ timeout: 12000 })
  const profs = await (await fetch(`${BASE}/api/profiles`)).json()
  const autoSaved = await (await fetch(`${BASE}/api/profiles/${profs[0].id}/drawings`)).json()
  if (autoSaved.length !== 1) fail(`auto-save did not create the drawing (${autoSaved.length})`)
  ok('auto-saved without pressing the button')

  /* ---------- manual save & gallery ---------- */
  await page.locator('.big-btn.save').click()
  await page.getByText('Saved to your gallery!').waitFor()
  ok('saved drawing')

  await page.locator('.icon-btn[title="Gallery"]').click()
  await page.waitForURL('**/gallery/**')
  await page.locator('.piece').first().waitFor()
  const count1 = await page.locator('.piece').count()
  if (count1 !== 1) fail(`expected 1 gallery piece, got ${count1}`)
  await shot('03-gallery')
  ok('gallery shows the masterpiece')

  /* ---------- reopen & continue ---------- */
  await page.locator('.piece').first().click()
  await page.getByRole('button', { name: 'Keep coloring' }).click()
  await page.waitForURL('**/draw/**')
  await page.waitForTimeout(800)
  const reopened = await paintedPixels()
  if (reopened < afterFill * 0.8) fail(`reopened drawing lost pixels (${reopened})`)
  ok('reopened saved drawing with paint intact')

  /* ---------- built-in coloring page ---------- */
  await page.locator('.icon-btn[title="Coloring pages"]').click()
  await page.locator('.page', { hasText: 'Cat' }).click()
  await page.waitForTimeout(600)
  const lineIsSet = await page.evaluate(() => {
    const c = document.querySelector('.layer.line')
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data
    let dark = 0
    for (let i = 0; i < d.length; i += 4) if (d[i] < 100) dark++
    return dark
  })
  if (lineIsSet < 1000) fail(`coloring page line art missing (${lineIsSet} dark px)`)
  ok(`cat coloring page loaded (${lineIsSet} line px)`)

  // fill a region of the cat page
  await page.locator('.tool', { hasText: 'Fill' }).click()
  await page.locator('.swatch').nth(8).click()
  const b3 = await box()
  await page.mouse.click(b3.x + b3.width * 0.5, b3.y + b3.height * 0.45)
  await page.waitForTimeout(500)
  const catFill = await paintedPixels()
  if (catFill < 1000) fail('bucket did not fill the coloring page region')
  await shot('04-coloring-cat')
  await page.locator('.big-btn.save').click()
  await page.getByText('Saved to your gallery!').waitFor()
  ok('colored + saved the cat page')

  /* ---------- photo → coloring page ---------- */
  // Generate a "photo" in-page: bold shapes on a canvas → JPEG.
  const photo = await page.evaluate(() => {
    const c = document.createElement('canvas')
    c.width = 800
    c.height = 600
    const x = c.getContext('2d')
    x.fillStyle = '#87ceeb'
    x.fillRect(0, 0, 800, 600)
    x.fillStyle = '#2e7d32'
    x.fillRect(0, 400, 800, 200)
    x.fillStyle = '#ff0000'
    x.fillRect(250, 250, 300, 180)
    x.fillStyle = '#ffd700'
    x.beginPath()
    x.arc(650, 120, 70, 0, Math.PI * 2)
    x.fill()
    x.fillStyle = '#4a2c0b'
    x.fillRect(120, 300, 60, 130)
    x.beginPath()
    x.arc(150, 260, 80, 0, Math.PI * 2)
    x.fillStyle = '#1c7a1c'
    x.fill()
    return c.toDataURL('image/jpeg', 0.9).split(',')[1]
  })
  await page.locator('.icon-btn[title="Coloring pages"]').click()
  await page.locator('.page', { hasText: 'From a photo' }).click()
  await page
    .locator('.drop input[type=file]')
    .setInputFiles({ name: 'photo.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(photo, 'base64') })
  await page.locator('.preview canvas').waitFor()
  await shot('05-photo-converted')
  await page.getByRole('button', { name: 'Color it!' }).click()
  await page.waitForTimeout(500)
  const photoLines = await page.evaluate(() => {
    const c = document.querySelector('.layer.line')
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data
    let dark = 0
    for (let i = 0; i < d.length; i += 4) if (d[i] < 100) dark++
    return dark
  })
  if (photoLines < 1000) fail(`photo conversion produced no line art (${photoLines})`)
  ok(`photo became a coloring page (${photoLines} line px)`)

  // color it a bit and save
  await page.locator('.tool', { hasText: 'Fill' }).click()
  const b4 = await box()
  await page.mouse.click(b4.x + b4.width * 0.45, b4.y + b4.height * 0.55)
  await page.waitForTimeout(400)
  await page.locator('.big-btn.save').click()
  await page.getByText('Saved to your gallery!').waitFor()
  ok('photo coloring page saved')

  /* ---------- leaving auto-flushes silently (no modal) ---------- */
  await page.locator('.tool', { hasText: 'Brush' }).click()
  await strokeAcross(0.3, 0.3, 0.4, 0.4)
  await page.locator('.icon-btn[title="All artists"]').click()
  await page.waitForURL(BASE + '/')
  ok('leaving auto-saves silently')

  /* ---------- delete behind the grown-up gate ---------- */
  await page.locator('.mini[title="Gallery"]').first().click()
  await page.waitForURL('**/gallery/**')
  await page.locator('.piece').first().waitFor()
  const before = await page.locator('.piece').count()
  if (before !== 3) fail(`expected 3 drawings before delete, got ${before}`)
  await page.locator('.piece').first().click()
  await page.locator('.big-btn.danger', { hasText: '🗑️' }).click()
  const q = await page.locator('.question').textContent()
  const m = q.match(/(\d+)\s*×\s*(\d+)/)
  if (!m) fail(`could not parse gate question: ${q}`)
  await page.locator('.answer').fill(String(Number(m[1]) * Number(m[2])))
  await page.getByRole('button', { name: 'OK' }).click()
  await page.waitForTimeout(600)
  const after = await page.locator('.piece').count()
  if (after !== before - 1) fail(`delete failed (${before} -> ${after})`)
  ok('grown-up gate + delete work')

  /* ---------- API-level sanity ---------- */
  const profiles = await (await fetch(`${BASE}/api/profiles`)).json()
  if (profiles.length !== 1) fail(`expected 1 profile, got ${profiles.length}`)
  const drawings = await (await fetch(`${BASE}/api/profiles/${profiles[0].id}/drawings`)).json()
  if (drawings.length !== 2) fail(`expected 2 drawings on disk, got ${drawings.length}`)
  for (const d of drawings) {
    const img = await fetch(`${BASE}/api/drawings/${profiles[0].id}/${d.id}.png`)
    if (!img.ok) fail(`composite missing for ${d.id}`)
  }
  ok('files on disk line up')

  console.log('\n🎉 ALL SMOKE TESTS PASSED')
} finally {
  await browser?.close()
  server.kill()
}
