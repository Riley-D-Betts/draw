import { floodFill } from './floodFill'

export const CANVAS_W = 1600
export const CANVAS_H = 1200

export type ToolId =
  | 'brush'
  | 'marker'
  | 'crayon'
  | 'rainbow'
  | 'sparkle'
  | 'eraser'
  | 'fill'
  | 'shape'
  | 'stamp'

export type ShapeId = 'line' | 'circle' | 'square' | 'star' | 'heart'

export interface Point {
  x: number
  y: number
}

const MAX_HISTORY = 30
const EMOJI_FONT =
  '"Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", "Twemoji Mozilla", sans-serif'

function captureBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    // toBlob copies the bitmap synchronously at call time, so pushing history
    // right before mutating the canvas is race-free even though encoding is async.
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('toBlob failed'))), 'image/png')
  })
}

function mid(a: Point, b: Point): Point {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
}

function dist(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y)
}

export class PaintEngine {
  readonly paint: HTMLCanvasElement
  readonly line: HTMLCanvasElement
  readonly preview: HTMLCanvasElement
  private pctx: CanvasRenderingContext2D
  private lctx: CanvasRenderingContext2D
  private vctx: CanvasRenderingContext2D

  tool: ToolId = 'brush'
  color = '#e53935'
  size = 22
  shape: ShapeId = 'circle'
  stamp = '⭐'
  hasLine = false

  private hue = 0
  private drawing = false
  private pointerId: number | null = null
  private points: Point[] = []
  private anchor: Point | null = null
  private strokeSnapshot: HTMLCanvasElement | null = null
  private undoStack: Promise<Blob>[] = []
  private redoStack: Promise<Blob>[] = []
  private historyBusy = false

  onHistory: (canUndo: boolean, canRedo: boolean) => void = () => {}
  onDirty: () => void = () => {}

  /** True while a stroke/shape drag is in progress (auto-save waits it out). */
  get isDrawing(): boolean {
    return this.drawing
  }

  constructor(paint: HTMLCanvasElement, line: HTMLCanvasElement, preview: HTMLCanvasElement) {
    this.paint = paint
    this.line = line
    this.preview = preview
    for (const c of [paint, line, preview]) {
      c.width = CANVAS_W
      c.height = CANVAS_H
    }
    this.pctx = paint.getContext('2d', { willReadFrequently: true })!
    this.lctx = line.getContext('2d')!
    this.vctx = preview.getContext('2d')!
    this.clearLine()
  }

  /* ---------------- layers ---------------- */

  private clearLine() {
    // The line layer is always an opaque white-backed canvas; it is shown and
    // composited with 'multiply', so plain white means "no line art".
    this.lctx.setTransform(1, 0, 0, 1, 0, 0)
    this.lctx.fillStyle = '#ffffff'
    this.lctx.fillRect(0, 0, CANVAS_W, CANVAS_H)
    this.hasLine = false
  }

  /** Replaces the line-art layer (null clears it). Source is fitted, centered on white. */
  setLine(source: CanvasImageSource | null, srcW?: number, srcH?: number) {
    this.clearLine()
    if (!source) return
    const w = srcW ?? (source as HTMLImageElement).naturalWidth ?? (source as HTMLCanvasElement).width
    const h = srcH ?? (source as HTMLImageElement).naturalHeight ?? (source as HTMLCanvasElement).height
    if (!w || !h) return
    const scale = Math.min(CANVAS_W / w, CANVAS_H / h)
    const dw = w * scale
    const dh = h * scale
    this.lctx.drawImage(source, (CANVAS_W - dw) / 2, (CANVAS_H - dh) / 2, dw, dh)
    this.hasLine = true
  }

  async loadPaintImage(src: string): Promise<void> {
    const img = new Image()
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve()
      img.onerror = () => reject(new Error(`could not load ${src}`))
      img.src = src
    })
    this.pctx.clearRect(0, 0, CANVAS_W, CANVAS_H)
    this.pctx.drawImage(img, 0, 0, CANVAS_W, CANVAS_H)
  }

  async loadLineImage(src: string): Promise<void> {
    const img = new Image()
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve()
      img.onerror = () => reject(new Error(`could not load ${src}`))
      img.src = src
    })
    // Saved line layers are already full-canvas renders.
    this.lctx.drawImage(img, 0, 0, CANVAS_W, CANVAS_H)
    this.hasLine = true
  }

  /** Flattened white + paint + lines, ready to admire. */
  getComposite(): HTMLCanvasElement {
    const out = document.createElement('canvas')
    out.width = CANVAS_W
    out.height = CANVAS_H
    const ctx = out.getContext('2d')!
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H)
    ctx.drawImage(this.paint, 0, 0)
    if (this.hasLine) {
      ctx.globalCompositeOperation = 'multiply'
      ctx.drawImage(this.line, 0, 0)
    }
    return out
  }

  /** Fresh page: clears paint, line art and history. */
  reset() {
    // Kill any in-flight stroke first — a live marker snapshot would
    // resurrect the old drawing onto the fresh page.
    this.endStroke()
    this.vctx.clearRect(0, 0, CANVAS_W, CANVAS_H)
    this.pctx.clearRect(0, 0, CANVAS_W, CANVAS_H)
    this.clearLine()
    this.undoStack = []
    this.redoStack = []
    this.notifyHistory()
  }

  /* ---------------- history ---------------- */

  private notifyHistory() {
    this.onHistory(this.undoStack.length > 0, this.redoStack.length > 0)
  }

  private pushUndo() {
    this.undoStack.push(captureBlob(this.paint))
    if (this.undoStack.length > MAX_HISTORY) this.undoStack.shift()
    this.redoStack = []
    this.notifyHistory()
  }

  private async restore(blob: Blob) {
    const bmp = await createImageBitmap(blob)
    this.pctx.clearRect(0, 0, CANVAS_W, CANVAS_H)
    this.pctx.drawImage(bmp, 0, 0)
    bmp.close?.()
  }

  async undo() {
    if (!this.undoStack.length || this.historyBusy || this.drawing) return
    this.historyBusy = true
    try {
      const prev = this.undoStack.pop()!
      this.redoStack.push(captureBlob(this.paint))
      await this.restore(await prev)
      this.onDirty()
    } finally {
      this.historyBusy = false
      this.notifyHistory()
    }
  }

  async redo() {
    if (!this.redoStack.length || this.historyBusy || this.drawing) return
    this.historyBusy = true
    try {
      const next = this.redoStack.pop()!
      this.undoStack.push(captureBlob(this.paint))
      await this.restore(await next)
      this.onDirty()
    } finally {
      this.historyBusy = false
      this.notifyHistory()
    }
  }

  clearAll() {
    this.pushUndo()
    this.pctx.clearRect(0, 0, CANVAS_W, CANVAS_H)
    this.onDirty()
  }

  /* ---------------- pointer flow ---------------- */

  pointerDown(p: Point, pointerId: number) {
    if (this.drawing || this.historyBusy) return
    switch (this.tool) {
      case 'fill': {
        // Snapshot first (toBlob copies the bitmap synchronously), but only
        // commit it to history if the fill actually changed something — a
        // no-op tap must not wipe the redo stack.
        const snap = captureBlob(this.paint)
        const filled = floodFill(
          this.pctx,
          this.hasLine ? this.line : null,
          p.x,
          p.y,
          this.color,
        )
        if (filled) {
          this.undoStack.push(snap)
          if (this.undoStack.length > MAX_HISTORY) this.undoStack.shift()
          this.redoStack = []
          this.notifyHistory()
          this.onDirty()
        }
        return
      }
      case 'stamp': {
        this.pushUndo()
        this.drawStamp(p)
        this.onDirty()
        return
      }
      case 'shape': {
        this.drawing = true
        this.pointerId = pointerId
        this.anchor = p
        this.renderShapePreview(p, p)
        return
      }
      default: {
        this.drawing = true
        this.pointerId = pointerId
        this.points = [p]
        this.pushUndo()
        if (this.tool === 'marker') {
          this.strokeSnapshot = document.createElement('canvas')
          this.strokeSnapshot.width = CANVAS_W
          this.strokeSnapshot.height = CANVAS_H
          this.strokeSnapshot.getContext('2d')!.drawImage(this.paint, 0, 0)
        }
        this.strokeTo(p)
      }
    }
  }

  pointerMove(p: Point, pointerId: number) {
    this.pointerMoveMany([p], pointerId)
  }

  /** Feed a batch of coalesced points; the marker replays its stroke only
   *  once per batch (replaying per point is quadratic and lags on tablets). */
  pointerMoveMany(pts: Point[], pointerId: number) {
    if (!this.drawing || pointerId !== this.pointerId || !pts.length) return
    if (this.tool === 'shape') {
      this.renderShapePreview(this.anchor!, pts[pts.length - 1]!)
      return
    }
    if (this.tool === 'marker') {
      for (const p of pts) this.points.push(p)
      this.markerReplay()
      return
    }
    for (const p of pts) {
      this.points.push(p)
      this.strokeTo(p)
    }
  }

  pointerUp(p: Point, pointerId: number) {
    if (!this.drawing || pointerId !== this.pointerId) return
    if (this.tool === 'shape') {
      this.vctx.clearRect(0, 0, CANVAS_W, CANVAS_H)
      if (this.anchor && dist(this.anchor, p) > 6) {
        this.pushUndo()
        this.drawShape(this.pctx, this.anchor, p, 1)
        this.onDirty()
      }
    } else {
      this.onDirty()
    }
    this.endStroke()
  }

  pointerCancel(pointerId: number) {
    if (!this.drawing || pointerId !== this.pointerId) return
    this.vctx.clearRect(0, 0, CANVAS_W, CANVAS_H)
    // Stroke tools have already painted pixels by now — a cancelled stroke
    // (iOS system gesture, palm) still counts as unsaved work.
    const painted = this.tool !== 'shape' && this.points.length > 0
    this.endStroke()
    if (painted) this.onDirty()
  }

  private endStroke() {
    this.drawing = false
    this.pointerId = null
    this.points = []
    this.anchor = null
    this.strokeSnapshot = null
  }

  /* ---------------- stroke tools ---------------- */

  private strokeTo(p: Point) {
    switch (this.tool) {
      case 'brush':
        this.brushSegment(this.pctx, this.color, this.size)
        break
      case 'eraser':
        this.pctx.save()
        this.pctx.globalCompositeOperation = 'destination-out'
        this.brushSegment(this.pctx, '#000', this.size * 1.8)
        this.pctx.restore()
        break
      case 'rainbow': {
        const n = this.points.length
        if (n >= 2) this.hue = (this.hue + dist(this.points[n - 2]!, p) * 0.4) % 360
        this.brushSegment(this.pctx, `hsl(${this.hue}, 95%, 55%)`, this.size)
        break
      }
      case 'crayon':
        this.crayonSegment(p)
        break
      case 'sparkle':
        this.sparkleSegment(p)
        break
      case 'marker':
        this.markerReplay()
        break
    }
  }

  /** Smooth quadratic segment through the last three points. */
  private brushSegment(ctx: CanvasRenderingContext2D, style: string, width: number) {
    const pts = this.points
    const n = pts.length
    ctx.strokeStyle = style
    ctx.fillStyle = style
    ctx.lineWidth = width
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    if (n === 1) {
      ctx.beginPath()
      ctx.arc(pts[0]!.x, pts[0]!.y, width / 2, 0, Math.PI * 2)
      ctx.fill()
      return
    }
    ctx.beginPath()
    if (n === 2) {
      ctx.moveTo(pts[0]!.x, pts[0]!.y)
      ctx.lineTo(pts[1]!.x, pts[1]!.y)
    } else {
      const m1 = mid(pts[n - 3]!, pts[n - 2]!)
      const m2 = mid(pts[n - 2]!, pts[n - 1]!)
      ctx.moveTo(m1.x, m1.y)
      ctx.quadraticCurveTo(pts[n - 2]!.x, pts[n - 2]!.y, m2.x, m2.y)
    }
    ctx.stroke()
  }

  private crayonSegment(p: Point) {
    const ctx = this.pctx
    ctx.save()
    ctx.globalAlpha = 0.85
    this.brushSegment(ctx, this.color, this.size)
    // Waxy speckles around the stroke.
    const n = this.points.length
    const from = n >= 2 ? this.points[n - 2]! : p
    const steps = Math.max(1, Math.floor(dist(from, p) / 4))
    ctx.fillStyle = this.color
    for (let s = 0; s <= steps; s++) {
      const t = s / steps
      const cx = from.x + (p.x - from.x) * t
      const cy = from.y + (p.y - from.y) * t
      for (let d = 0; d < 3; d++) {
        const ang = Math.random() * Math.PI * 2
        const rad = Math.random() * this.size * 0.65
        ctx.globalAlpha = 0.05 + Math.random() * 0.16
        ctx.beginPath()
        ctx.arc(
          cx + Math.cos(ang) * rad,
          cy + Math.sin(ang) * rad,
          this.size * (0.05 + Math.random() * 0.12),
          0,
          Math.PI * 2,
        )
        ctx.fill()
      }
    }
    ctx.restore()
  }

  private sparkleSegment(p: Point) {
    const ctx = this.pctx
    const n = this.points.length
    const from = n >= 2 ? this.points[n - 2]! : p
    const steps = Math.max(1, Math.floor(dist(from, p) / 7))
    const lighten = `hsl(${this.hexHue(this.color)}, 90%, 78%)`
    const colors = [this.color, '#ffffff', lighten, '#ffd700']
    ctx.save()
    for (let s = 0; s <= steps; s++) {
      const t = s / steps
      const cx = from.x + (p.x - from.x) * t + (Math.random() - 0.5) * this.size * 1.4
      const cy = from.y + (p.y - from.y) * t + (Math.random() - 0.5) * this.size * 1.4
      const r = 2.5 + Math.random() * (this.size * 0.3 + 3)
      ctx.globalAlpha = 0.65 + Math.random() * 0.35
      ctx.fillStyle = colors[Math.floor(Math.random() * colors.length)]!
      this.starPath(ctx, cx, cy, r, r, Math.random() * Math.PI)
      ctx.fill()
    }
    ctx.restore()
  }

  private hexHue(hex: string): number {
    const n = parseInt(hex.slice(1), 16)
    const r = ((n >> 16) & 0xff) / 255
    const g = ((n >> 8) & 0xff) / 255
    const b = (n & 0xff) / 255
    const max = Math.max(r, g, b)
    const min = Math.min(r, g, b)
    if (max === min) return 50
    const d = max - min
    let hue: number
    if (max === r) hue = ((g - b) / d) % 6
    else if (max === g) hue = (b - r) / d + 2
    else hue = (r - g) / d + 4
    return Math.round(((hue * 60) % 360 + 360) % 360)
  }

  /** Markers are translucent: replay the whole stroke over a snapshot so
   *  overlapping segments don't stack darker. */
  private markerReplay() {
    if (!this.strokeSnapshot) return
    const ctx = this.pctx
    ctx.clearRect(0, 0, CANVAS_W, CANVAS_H)
    ctx.drawImage(this.strokeSnapshot, 0, 0)
    ctx.save()
    ctx.globalAlpha = 0.45
    ctx.strokeStyle = this.color
    ctx.fillStyle = this.color
    ctx.lineWidth = this.size * 1.5
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    const pts = this.points
    if (pts.length === 1) {
      ctx.beginPath()
      ctx.arc(pts[0]!.x, pts[0]!.y, (this.size * 1.5) / 2, 0, Math.PI * 2)
      ctx.fill()
    } else {
      ctx.beginPath()
      ctx.moveTo(pts[0]!.x, pts[0]!.y)
      for (let i = 1; i < pts.length - 1; i++) {
        const m = mid(pts[i]!, pts[i + 1]!)
        ctx.quadraticCurveTo(pts[i]!.x, pts[i]!.y, m.x, m.y)
      }
      const last = pts[pts.length - 1]!
      ctx.lineTo(last.x, last.y)
      ctx.stroke()
    }
    ctx.restore()
  }

  /* ---------------- stamps & shapes ---------------- */

  private drawStamp(p: Point) {
    const ctx = this.pctx
    const px = this.size * 4 + 36
    ctx.save()
    ctx.translate(p.x, p.y)
    ctx.rotate((Math.random() - 0.5) * 0.5)
    ctx.font = `${px}px ${EMOJI_FONT}`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(this.stamp, 0, 0)
    ctx.restore()
  }

  private renderShapePreview(a: Point, b: Point) {
    this.vctx.clearRect(0, 0, CANVAS_W, CANVAS_H)
    this.drawShape(this.vctx, a, b, 0.6)
  }

  private drawShape(ctx: CanvasRenderingContext2D, a: Point, b: Point, alpha: number) {
    const x = Math.min(a.x, b.x)
    const y = Math.min(a.y, b.y)
    const w = Math.abs(a.x - b.x)
    const h = Math.abs(a.y - b.y)
    ctx.save()
    ctx.globalAlpha = alpha
    ctx.strokeStyle = this.color
    ctx.lineWidth = this.size
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.beginPath()
    switch (this.shape) {
      case 'line':
        ctx.moveTo(a.x, a.y)
        ctx.lineTo(b.x, b.y)
        break
      case 'circle':
        ctx.ellipse(x + w / 2, y + h / 2, Math.max(w / 2, 1), Math.max(h / 2, 1), 0, 0, Math.PI * 2)
        break
      case 'square':
        ctx.rect(x, y, Math.max(w, 1), Math.max(h, 1))
        break
      case 'star':
        this.starPath(ctx, x + w / 2, y + h / 2, Math.max(w / 2, 1), Math.max(h / 2, 1), 0)
        break
      case 'heart':
        this.heartPath(ctx, x, y, Math.max(w, 2), Math.max(h, 2))
        break
    }
    ctx.stroke()
    ctx.restore()
  }

  private starPath(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    rx: number,
    ry: number,
    rot: number,
  ) {
    ctx.beginPath()
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? 1 : 0.45
      const ang = -Math.PI / 2 + (i * Math.PI) / 5 + rot
      const px = cx + Math.cos(ang) * rx * r
      const py = cy + Math.sin(ang) * ry * r
      if (i === 0) ctx.moveTo(px, py)
      else ctx.lineTo(px, py)
    }
    ctx.closePath()
  }

  private heartPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
    const cx = x + w / 2
    const dipY = y + h * 0.3
    ctx.beginPath()
    ctx.moveTo(cx, dipY)
    ctx.bezierCurveTo(cx - w * 0.05, y, x, y + h * 0.02, x, dipY)
    ctx.bezierCurveTo(x, y + h * 0.62, cx - w * 0.2, y + h * 0.78, cx, y + h)
    ctx.bezierCurveTo(cx + w * 0.2, y + h * 0.78, x + w, y + h * 0.62, x + w, dipY)
    ctx.bezierCurveTo(x + w, y + h * 0.02, cx + w * 0.05, y, cx, dipY)
    ctx.closePath()
  }
}
