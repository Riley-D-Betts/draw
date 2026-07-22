function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16)
  return [(n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff]
}

/**
 * Tap-to-fill bucket. The fillable region is computed on the *composite*
 * (white page + paint layer + line-art layer) so fills stop at coloring-page
 * outlines, but the color is written into the paint layer only — the black
 * lines above are never touched.
 *
 * Returns false when nothing was filled (e.g. the tap landed on a line).
 */
export function floodFill(
  paintCtx: CanvasRenderingContext2D,
  lineCanvas: HTMLCanvasElement | null,
  px: number,
  py: number,
  hexColor: string,
  tolerance = 48,
): boolean {
  const w = paintCtx.canvas.width
  const h = paintCtx.canvas.height
  const sx = Math.round(px)
  const sy = Math.round(py)
  if (sx < 0 || sy < 0 || sx >= w || sy >= h) return false

  // Build the composite the child actually sees.
  const compCanvas = document.createElement('canvas')
  compCanvas.width = w
  compCanvas.height = h
  const cctx = compCanvas.getContext('2d', { willReadFrequently: true })!
  cctx.fillStyle = '#ffffff'
  cctx.fillRect(0, 0, w, h)
  cctx.drawImage(paintCtx.canvas, 0, 0)
  if (lineCanvas) {
    cctx.globalCompositeOperation = 'multiply'
    cctx.drawImage(lineCanvas, 0, 0)
  }
  const comp = cctx.getImageData(0, 0, w, h).data

  // The line-art layer is the hard barrier: fills must stop at outlines no
  // matter what color the paint is (a dark-painted region must stay fillable,
  // and a fill seeded next to a black line must not tunnel through it).
  let lineData: Uint8ClampedArray | null = null
  if (lineCanvas) {
    lineData = lineCanvas.getContext('2d')!.getImageData(0, 0, w, h).data
  }
  const lineBlocked = (p: number): boolean => {
    if (!lineData) return false
    const i = p * 4
    return 0.299 * lineData[i]! + 0.587 * lineData[i + 1]! + 0.114 * lineData[i + 2]! < 100
  }

  // Tapping directly on an outline shouldn't repaint the lines.
  if (lineBlocked(sy * w + sx)) return false

  const si = (sy * w + sx) * 4
  const r0 = comp[si]!
  const g0 = comp[si + 1]!
  const b0 = comp[si + 2]!

  const [fr, fg, fb] = hexToRgb(hexColor)
  if (Math.abs(fr - r0) + Math.abs(fg - g0) + Math.abs(fb - b0) < 12) return false

  const maxDiff = tolerance * 3
  const mask = new Uint8Array(w * h)
  const matches = (x: number, y: number): boolean => {
    const p = y * w + x
    if (mask[p] || lineBlocked(p)) return false
    const i = p * 4
    return (
      Math.abs(comp[i]! - r0) + Math.abs(comp[i + 1]! - g0) + Math.abs(comp[i + 2]! - b0) <=
      maxDiff
    )
  }

  // Scanline flood fill.
  const stack: number[] = [sx, sy]
  while (stack.length) {
    const y = stack.pop()!
    let x = stack.pop()!
    while (x > 0 && matches(x - 1, y)) x--
    let spanAbove = false
    let spanBelow = false
    while (x < w && matches(x, y)) {
      mask[y * w + x] = 1
      if (y > 0) {
        const m = matches(x, y - 1)
        if (m && !spanAbove) {
          stack.push(x, y - 1)
          spanAbove = true
        } else if (!m) {
          spanAbove = false
        }
      }
      if (y < h - 1) {
        const m = matches(x, y + 1)
        if (m && !spanBelow) {
          stack.push(x, y + 1)
          spanBelow = true
        } else if (!m) {
          spanBelow = false
        }
      }
      x++
    }
  }

  // Grow the filled area ~2px under the outlines so no white fringe is left
  // along antialiased line edges. Lines are far thicker than 2px, so the fill
  // can never leak through to the other side.
  let grown = mask
  for (let pass = 0; pass < 2; pass++) {
    const next = grown.slice()
    for (let y = 0; y < h; y++) {
      const row = y * w
      for (let x = 0; x < w; x++) {
        if (grown[row + x]) continue
        const left = x > 0 && grown[row + x - 1]
        const right = x < w - 1 && grown[row + x + 1]
        const up = y > 0 && grown[row - w + x]
        const down = y < h - 1 && grown[row + w + x]
        if (left || right || up || down) next[row + x] = 1
      }
    }
    grown = next
  }

  const paintData = paintCtx.getImageData(0, 0, w, h)
  const pd = paintData.data
  for (let p = 0; p < grown.length; p++) {
    if (!grown[p]) continue
    const i = p * 4
    pd[i] = fr
    pd[i + 1] = fg
    pd[i + 2] = fb
    pd[i + 3] = 255
  }
  paintCtx.putImageData(paintData, 0, 0)
  return true
}
