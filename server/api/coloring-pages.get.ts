import { promises as fsp } from 'node:fs'

const EXT_RE = /\.(svg|png|jpe?g|webp|gif)$/i

// Lists parent-added pages dropped into data/coloring-pages/.
// Built-in pages ship with the app and are listed client-side.
export default defineEventHandler(async () => {
  let files: string[] = []
  try {
    files = await fsp.readdir(EXTRA_PAGES_DIR)
  } catch {
    // drop folder missing — nothing extra to list
  }
  return files
    .filter((f) => EXT_RE.test(f) && !f.startsWith('.'))
    .sort()
    .map((f) => ({
      id: `custom:${f}`,
      title: f.replace(EXT_RE, '').replace(/[-_]+/g, ' ').trim(),
      src: `/api/coloring-pages/custom/${encodeURIComponent(f)}`,
    }))
})
