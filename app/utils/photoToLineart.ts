const MAX_DIM = 1200

export interface LineartConverter {
  width: number
  height: number
  /** detail: 0 (just the big shapes) .. 1 (lots of lines). */
  render(detail: number): HTMLCanvasElement
}

/**
 * Turns a color photo into black-on-white coloring-page line art, fully in the
 * browser: grayscale → gaussian blur → Sobel edge magnitude → threshold →
 * despeckle → thicken. The expensive part runs once; `render` only re-applies
 * the threshold, so a detail slider can update live.
 */
export async function createLineartConverter(file: Blob): Promise<LineartConverter> {
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, MAX_DIM / Math.max(bitmap.width, bitmap.height))
  const w = Math.max(1, Math.round(bitmap.width * scale))
  const h = Math.max(1, Math.round(bitmap.height * scale))

  const src = document.createElement('canvas')
  src.width = w
  src.height = h
  const sctx = src.getContext('2d', { willReadFrequently: true })!
  // Flatten transparency onto white first — otherwise PNGs with alpha turn
  // into garbage edges (undefined RGB under transparent pixels).
  sctx.fillStyle = '#ffffff'
  sctx.fillRect(0, 0, w, h)
  sctx.drawImage(bitmap, 0, 0, w, h)
  bitmap.close?.()
  const rgba = sctx.getImageData(0, 0, w, h).data

  // Grayscale
  const gray = new Float32Array(w * h)
  for (let p = 0; p < w * h; p++) {
    const i = p * 4
    gray[p] = 0.299 * rgba[i]! + 0.587 * rgba[i + 1]! + 0.114 * rgba[i + 2]!
  }

  // Separable gaussian blur (sigma ≈ 1.3) to knock out sensor noise.
  const kernel = [0.06136, 0.24477, 0.38774, 0.24477, 0.06136]
  const half = 2
  const tmp = new Float32Array(w * h)
  const blur = new Float32Array(w * h)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let acc = 0
      for (let k = -half; k <= half; k++) {
        const xx = Math.min(w - 1, Math.max(0, x + k))
        acc += gray[y * w + xx]! * kernel[k + half]!
      }
      tmp[y * w + x] = acc
    }
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let acc = 0
      for (let k = -half; k <= half; k++) {
        const yy = Math.min(h - 1, Math.max(0, y + k))
        acc += tmp[yy * w + x]! * kernel[k + half]!
      }
      blur[y * w + x] = acc
    }
  }

  // Sobel edge magnitude.
  const mag = new Float32Array(w * h)
  let magMax = 0
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const p = y * w + x
      const a = blur[p - w - 1]!
      const b = blur[p - w]!
      const c = blur[p - w + 1]!
      const d = blur[p - 1]!
      const f = blur[p + 1]!
      const g = blur[p + w - 1]!
      const i2 = blur[p + w]!
      const j = blur[p + w + 1]!
      const gx = -a - 2 * d - g + c + 2 * f + j
      const gy = -a - 2 * b - c + g + 2 * i2 + j
      const m = Math.sqrt(gx * gx + gy * gy)
      mag[p] = m
      if (m > magMax) magMax = m
    }
  }

  // Normalize against the 99th percentile so one hard edge doesn't wash out
  // everything else.
  let norm = magMax || 1
  {
    const bins = new Uint32Array(256)
    for (let p = 0; p < mag.length; p++) {
      bins[Math.min(255, Math.floor((mag[p]! / (magMax || 1)) * 255))]!++
    }
    const target = mag.length * 0.99
    let cum = 0
    for (let b = 0; b < 256; b++) {
      cum += bins[b]!
      if (cum >= target) {
        norm = ((b + 1) / 255) * (magMax || 1)
        break
      }
    }
  }

  function render(detail: number): HTMLCanvasElement {
    const t = 0.5 - 0.38 * Math.min(1, Math.max(0, detail)) // 0.5 .. 0.12
    const threshold = t * norm

    let ink = new Uint8Array(w * h)
    for (let p = 0; p < mag.length; p++) {
      if (mag[p]! >= threshold) ink[p] = 1
    }

    // Despeckle: drop ink pixels with at most one inked neighbour.
    const cleaned = ink.slice()
    for (let y = 1; y < h - 1; y++) {
      const row = y * w
      for (let x = 1; x < w - 1; x++) {
        const p = row + x
        if (!ink[p]) continue
        const n =
          ink[p - 1]! +
          ink[p + 1]! +
          ink[p - w]! +
          ink[p + w]! +
          ink[p - w - 1]! +
          ink[p - w + 1]! +
          ink[p + w - 1]! +
          ink[p + w + 1]!
        if (n <= 1) cleaned[p] = 0
      }
    }
    ink = cleaned

    // Thicken once so the lines feel crayon-proof.
    const fat = ink.slice()
    for (let y = 0; y < h; y++) {
      const row = y * w
      for (let x = 0; x < w; x++) {
        const p = row + x
        if (ink[p]) continue
        const left = x > 0 && ink[p - 1]
        const right = x < w - 1 && ink[p + 1]
        const up = y > 0 && ink[p - w]
        const down = y < h - 1 && ink[p + w]
        if (left || right || up || down) fat[p] = 1
      }
    }

    const out = document.createElement('canvas')
    out.width = w
    out.height = h
    const octx = out.getContext('2d')!
    const img = octx.createImageData(w, h)
    const od = img.data
    for (let p = 0; p < fat.length; p++) {
      const v = fat[p] ? 20 : 255
      const i = p * 4
      od[i] = v
      od[i + 1] = v
      od[i + 2] = v
      od[i + 3] = 255
    }
    octx.putImageData(img, 0, 0)
    return out
  }

  return { width: w, height: h, render }
}
