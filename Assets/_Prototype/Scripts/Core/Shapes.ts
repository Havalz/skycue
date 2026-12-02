// Formation shapes (spec v1, section 5, compiler step 1).
//
// Core module: engine-agnostic, no Lens APIs.
//
// Every shape is built in real meters, relative to the formation center, in
// show space axes (Core/Venue.ts): x right, y up, z toward the audience. 2D
// shapes lie in the image plane (z = 0); sphere, spiral and wave use depth.
// `sizeM` is the largest extent of the shape's bounding box.
//
// Outlines are sampled evenly by arc length. On the default path the spacing
// along each outline is at least `spacingM`, and any point closer than
// `minSeparationM` to an earlier point (shared joints, crossings) is merged, so
// a default formation never holds two drones closer than the minimum
// separation. If the outline needs more points than there are drones, the
// spacing grows until it fits. A scene that forces a drone count is sampled
// with exactly that many points and no merging: density is then the safety
// checker's job (P3).

import {GLYPH_HEIGHT, type Stroke, layoutText, sampleStrokes} from "./StrokeFont"
import type {ShapeKind} from "./ShowSpec"
import type {Vec3M} from "./Venue"

export interface ShapeRequest {
  shape: ShapeKind
  sizeM: number
  /** Required for shape "text". */
  text?: string
  /** Target spacing along outlines, meters. At least minSeparationM. */
  spacingM: number
  /** Default path: points closer than this are merged. */
  minSeparationM: number
  /** At most this many points (the drone count). */
  maxPoints: number
  /** Forces exactly this many points (capped at maxPoints), with no merging. */
  forcedCount?: number
  /** Seed for the orientation of 3D shapes. */
  seed: number
}

export interface Formation {
  /** Points relative to the formation center, meters. */
  points: Vec3M[]
  /** Spacing along outlines actually used, meters (0 for a forced count). */
  spacingM: number
  forced: boolean
  /** True when the default spacing could not fit and the points were spread evenly instead. */
  sparse?: boolean
}

export interface Extent {
  minX: number
  maxX: number
  minY: number
  maxY: number
  minZ: number
  maxZ: number
}

/** A polyline in meters. Closed loops join the last point back to the first. */
interface Path {
  pts: Vec3M[]
  closed: boolean
}

/** Geometry for one shape at one size: outline paths, or a sphere. */
interface Geometry {
  paths: Path[]
  /** Sphere radius, when the shape is a Fibonacci sphere instead of paths. */
  sphereR?: number
  /** Text strokes in grid units and the size of one unit in meters. */
  text?: {strokes: Stroke[]; unitM: number; offsetX: number; offsetY: number}
}

const TAU = Math.PI * 2
const CURVE_SEGMENTS = 256

/** Points for one formation. Deterministic for a given request. */
export function buildFormation(req: ShapeRequest): Formation {
  const steps = buildFormationSteps(req, "formation")
  for (;;) {
    const r = steps.next()
    if (r.done) {
      return r.value
    }
  }
}

/**
 * buildFormation, resumable: it yields `label` after the geometry and after
 * every sampling attempt (one attempt took up to about 40 ms in the Lens
 * preview, P4 review). Draining it gives exactly buildFormation.
 */
export function* buildFormationSteps(req: ShapeRequest, label: string): Generator<string, Formation, void> {
  const maxPoints = Math.max(1, Math.floor(req.maxPoints))
  const geometry = buildGeometry(req.shape, req.sizeM, req.text, req.seed)
  yield label

  if (req.forcedCount !== undefined) {
    const n = Math.max(1, Math.min(maxPoints, Math.floor(req.forcedCount)))
    return {points: sampleForced(geometry, n, req.seed), spacingM: 0, forced: true}
  }

  if (geometry.sphereR !== undefined) {
    // Fibonacci lattice: n points cover 4 pi r^2, so the spacing is about sqrt(area / n).
    const area = 4 * Math.PI * geometry.sphereR * geometry.sphereR
    let n = Math.min(maxPoints, Math.max(1, Math.floor(area / (req.spacingM * req.spacingM))))
    let points = mergeClose(fibonacciSphere(geometry.sphereR, n, req.seed), req.minSeparationM)
    // A lattice this coarse never merges in practice; shrink n if it ever does.
    while (points.length < n && n > 1) {
      n = points.length
      points = mergeClose(fibonacciSphere(geometry.sphereR, n, req.seed), req.minSeparationM)
    }
    return {points, spacingM: Math.sqrt(area / Math.max(1, points.length)), forced: false}
  }

  let spacing = Math.max(req.spacingM, req.minSeparationM)
  for (let attempt = 0; attempt < 40; attempt++) {
    if (attempt > 0) {
      yield label
    }
    const points = sampleDefault(geometry, spacing, req.minSeparationM)
    if (points.length <= maxPoints) {
      return {points, spacingM: spacing, forced: false}
    }
    spacing *= Math.max(1.02, points.length / maxPoints)
  }
  // Fewer drones than the outline's corners and stroke ends need at any
  // spacing (a 12-ray sun with 24 drones): spread them evenly along the
  // outline instead. Found by the bounds property test in core-tests.
  const points = sampleForced(geometry, maxPoints, req.seed)
  return {points, spacingM: spacing, forced: false, sparse: true}
}

/** Exact bounding box of a shape's geometry at a given size, meters. */
export function shapeExtent(shape: ShapeKind, sizeM: number, text: string | undefined, seed: number): Extent {
  const g = buildGeometry(shape, sizeM, text, seed)
  if (g.sphereR !== undefined) {
    const r = g.sphereR
    return {minX: -r, maxX: r, minY: -r, maxY: r, minZ: -r, maxZ: r}
  }
  const e = emptyExtent()
  for (const p of g.paths) {
    for (const q of p.pts) {
      growExtent(e, q)
    }
  }
  return e
}

export function extentOf(points: readonly Vec3M[]): Extent {
  const e = emptyExtent()
  for (const p of points) {
    growExtent(e, p)
  }
  return e
}

/** Display name for a scene label: the text itself, or the shape name. */
export function shapeLabel(shape: ShapeKind, text?: string): string {
  if (shape === "text") {
    return text ?? ""
  }
  return shape.charAt(0).toUpperCase() + shape.slice(1)
}

// -------------------------------------------------------------- geometry

function buildGeometry(shape: ShapeKind, sizeM: number, text: string | undefined, seed: number): Geometry {
  const R = sizeM / 2
  switch (shape) {
    case "ring":
      return {paths: [circle(R)]}
    case "sun": {
      // Ring of 0.55 R and 12 rays from 0.72 R to R: a clear gap between disc and rays.
      const paths: Path[] = [circle(0.55 * R)]
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * TAU + Math.PI / 2
        paths.push(ray(a, 0.72 * R, R))
      }
      return {paths}
    }
    case "heart":
      return {paths: [fitPath(heartCurve(), sizeM)]}
    case "star":
      return {paths: [fitPath(starOutline(), sizeM)]}
    case "starburst": {
      // 16 radial lines. They start at 0.18 R so neighbours are still apart at the hub.
      const paths: Path[] = []
      for (let k = 0; k < 16; k++) {
        paths.push(ray((k / 16) * TAU + Math.PI / 2, 0.18 * R, R))
      }
      return {paths}
    }
    case "sphere":
      return {paths: [], sphereR: R}
    case "spiral":
      return {paths: [helix(sizeM, seed)]}
    case "wave":
      return {paths: waveRibbon(sizeM)}
    case "text":
      return textGeometry(text ?? "", sizeM)
    default:
      throw new Error(`[Shapes] unknown shape ${shape as string}`)
  }
}

function circle(r: number): Path {
  const pts: Vec3M[] = []
  for (let i = 0; i < CURVE_SEGMENTS; i++) {
    const a = (i / CURVE_SEGMENTS) * TAU
    pts.push({x: r * Math.cos(a), y: r * Math.sin(a), z: 0})
  }
  return {pts, closed: true}
}

function ray(angle: number, r0: number, r1: number): Path {
  const c = Math.cos(angle)
  const s = Math.sin(angle)
  return {
    pts: [
      {x: r0 * c, y: r0 * s, z: 0},
      {x: r1 * c, y: r1 * s, z: 0},
    ],
    closed: false,
  }
}

/** Classic parametric heart, unscaled; fitPath normalizes it. */
function heartCurve(): Path {
  const pts: Vec3M[] = []
  for (let i = 0; i < CURVE_SEGMENTS; i++) {
    const t = (i / CURVE_SEGMENTS) * TAU
    const s = Math.sin(t)
    pts.push({
      x: 16 * s * s * s,
      y: 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t),
      z: 0,
    })
  }
  return {pts, closed: true}
}

/** 5-point star outline, one point up, inner radius 0.42 of the outer. */
function starOutline(): Path {
  const pts: Vec3M[] = []
  for (let k = 0; k < 10; k++) {
    const r = k % 2 === 0 ? 1 : 0.42
    const a = Math.PI / 2 + (k / 10) * TAU
    pts.push({x: r * Math.cos(a), y: r * Math.sin(a), z: 0})
  }
  return {pts, closed: true}
}

/** Vertical helix: 3 turns, diameter 0.6 of its height, seeded start angle. */
function helix(sizeM: number, seed: number): Path {
  const turns = 3
  const r = 0.3 * sizeM
  const phase = seededUnit(seed, 1) * TAU
  const steps = CURVE_SEGMENTS * turns
  const pts: Vec3M[] = []
  for (let i = 0; i <= steps; i++) {
    const u = i / steps
    const a = phase + u * turns * TAU
    pts.push({x: r * Math.cos(a), y: -sizeM / 2 + u * sizeM, z: r * Math.sin(a)})
  }
  return {pts, closed: false}
}

/** Three parallel sine strands, two periods across, swaying gently in depth. */
function waveRibbon(sizeM: number): Path[] {
  const amp = 0.15 * sizeM
  const gap = 0.09 * sizeM
  const sway = 0.08 * sizeM
  const paths: Path[] = []
  for (let k = -1; k <= 1; k++) {
    const pts: Vec3M[] = []
    for (let i = 0; i <= CURVE_SEGMENTS; i++) {
      const u = i / CURVE_SEGMENTS
      const x = -sizeM / 2 + u * sizeM
      pts.push({x, y: amp * Math.sin(u * 2 * TAU) + k * gap, z: sway * Math.sin(u * TAU)})
    }
    paths.push({pts, closed: false})
  }
  return paths
}

function textGeometry(text: string, sizeM: number): Geometry {
  const layout = layoutText(text)
  const extentUnits = Math.max(layout.width, GLYPH_HEIGHT, 1)
  const unitM = sizeM / extentUnits
  const offsetX = -layout.width / 2
  const offsetY = -GLYPH_HEIGHT / 2
  const paths: Path[] = layout.strokes.map((stroke) => ({
    pts: stroke.map(([gx, gy]) => ({x: (gx + offsetX) * unitM, y: (gy + offsetY) * unitM, z: 0})),
    closed: false,
  }))
  return {paths, text: {strokes: layout.strokes, unitM, offsetX, offsetY}}
}

/** Scales a 2D path uniformly so its bounding box's largest side is sizeM, centered. */
function fitPath(path: Path, sizeM: number): Path {
  const e = extentOf(path.pts)
  const k = sizeM / Math.max(e.maxX - e.minX, e.maxY - e.minY)
  const cx = (e.minX + e.maxX) / 2
  const cy = (e.minY + e.maxY) / 2
  return {pts: path.pts.map((p) => ({x: (p.x - cx) * k, y: (p.y - cy) * k, z: 0})), closed: path.closed}
}

/** Fibonacci sphere of n points, rotated about the vertical axis by a seeded angle. */
function fibonacciSphere(r: number, n: number, seed: number): Vec3M[] {
  const golden = Math.PI * (3 - Math.sqrt(5))
  const phase = seededUnit(seed, 2) * TAU
  const pts: Vec3M[] = []
  for (let i = 0; i < n; i++) {
    const y = n === 1 ? 0 : 1 - (2 * (i + 0.5)) / n
    const rad = Math.sqrt(Math.max(0, 1 - y * y))
    const a = phase + i * golden
    pts.push({x: r * rad * Math.cos(a), y: r * y, z: r * rad * Math.sin(a)})
  }
  return pts
}

// -------------------------------------------------------------- sampling

/** Default path: spacing-driven, merged at the minimum separation. */
function sampleDefault(g: Geometry, spacing: number, minSep: number): Vec3M[] {
  if (g.text) {
    // Text keeps every corner (StrokeFont.sampleStrokes), so letters stay crisp.
    const t = g.text
    const dots = sampleStrokes(t.strokes, spacing / t.unitM, Math.min(1, minSep / spacing))
    return dots.map((d) => ({x: (d.x + t.offsetX) * t.unitM, y: (d.y + t.offsetY) * t.unitM, z: 0}))
  }
  const out: Vec3M[] = []
  const hash = new PointHash(minSep)
  for (const path of g.paths) {
    const cum = cumulative(path)
    const L = cum[cum.length - 1]
    const steps = Math.max(1, Math.floor(L / spacing + 1e-9))
    const count = path.closed ? steps : steps + 1
    for (let k = 0; k < count; k++) {
      const p = pointAt(path, cum, (k * L) / steps)
      if (!hash.hasNeighbor(p, minSep)) {
        hash.add(p)
        out.push(p)
      }
    }
  }
  return out
}

/** Forced count: exactly n points spread by arc length, no merging. */
function sampleForced(g: Geometry, n: number, seed: number): Vec3M[] {
  if (g.sphereR !== undefined) {
    return fibonacciSphere(g.sphereR, n, seed)
  }
  const lengths = g.paths.map((p) => {
    const c = cumulative(p)
    return c[c.length - 1]
  })
  const total = lengths.reduce((a, b) => a + b, 0)
  // Largest remainder: every path gets its share of n, proportional to its length.
  const raw = lengths.map((L) => (L / total) * n)
  const counts = raw.map((x) => Math.floor(x))
  let left = n - counts.reduce((a, b) => a + b, 0)
  const order = raw.map((x, i) => ({i, r: x - Math.floor(x)})).sort((a, b) => b.r - a.r || a.i - b.i)
  for (let k = 0; left > 0; k = (k + 1) % order.length, left--) {
    counts[order[k].i]++
  }
  const out: Vec3M[] = []
  g.paths.forEach((path, i) => {
    const m = counts[i]
    if (m === 0) {
      return
    }
    const cum = cumulative(path)
    const L = cum[cum.length - 1]
    for (let k = 0; k < m; k++) {
      // Half-step offsets: no point sits on a shared stroke joint twice.
      out.push(pointAt(path, cum, ((k + 0.5) * L) / m))
    }
  })
  return out
}

function cumulative(path: Path): number[] {
  const pts = path.pts
  const cum = [0]
  const n = path.closed ? pts.length + 1 : pts.length
  for (let i = 1; i < n; i++) {
    const a = pts[i - 1]
    const b = pts[i % pts.length]
    cum.push(cum[i - 1] + Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z))
  }
  return cum
}

function pointAt(path: Path, cum: number[], d: number): Vec3M {
  const pts = path.pts
  const L = cum[cum.length - 1]
  const dist = Math.min(Math.max(d, 0), L)
  let lo = 0
  let hi = cum.length - 1
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1
    if (cum[mid] <= dist) {
      lo = mid
    } else {
      hi = mid
    }
  }
  const a = pts[lo % pts.length]
  const b = pts[hi % pts.length]
  const seg = cum[hi] - cum[lo]
  const t = seg > 0 ? (dist - cum[lo]) / seg : 0
  return {x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t}
}

function mergeClose(points: Vec3M[], minSep: number): Vec3M[] {
  const hash = new PointHash(minSep)
  const out: Vec3M[] = []
  for (const p of points) {
    if (!hash.hasNeighbor(p, minSep)) {
      hash.add(p)
      out.push(p)
    }
  }
  return out
}

/** Uniform grid hash with cell size = radius: neighbors live in the 27 surrounding cells. */
export class PointHash {
  private readonly cells = new Map<string, Vec3M[]>()
  constructor(private readonly cell: number) {}

  add(p: Vec3M): void {
    const key = this.key(Math.floor(p.x / this.cell), Math.floor(p.y / this.cell), Math.floor(p.z / this.cell))
    const list = this.cells.get(key)
    if (list) {
      list.push(p)
    } else {
      this.cells.set(key, [p])
    }
  }

  hasNeighbor(p: Vec3M, radius: number): boolean {
    const r2 = radius * radius
    const cx = Math.floor(p.x / this.cell)
    const cy = Math.floor(p.y / this.cell)
    const cz = Math.floor(p.z / this.cell)
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        for (let dz = -1; dz <= 1; dz++) {
          const list = this.cells.get(this.key(cx + dx, cy + dy, cz + dz))
          if (!list) {
            continue
          }
          for (const q of list) {
            const ex = q.x - p.x
            const ey = q.y - p.y
            const ez = q.z - p.z
            if (ex * ex + ey * ey + ez * ez < r2) {
              return true
            }
          }
        }
      }
    }
    return false
  }

  private key(x: number, y: number, z: number): string {
    return x + "," + y + "," + z
  }
}

function emptyExtent(): Extent {
  return {minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity, minZ: Infinity, maxZ: -Infinity}
}

function growExtent(e: Extent, p: Vec3M): void {
  e.minX = Math.min(e.minX, p.x)
  e.maxX = Math.max(e.maxX, p.x)
  e.minY = Math.min(e.minY, p.y)
  e.maxY = Math.max(e.maxY, p.y)
  e.minZ = Math.min(e.minZ, p.z)
  e.maxZ = Math.max(e.maxZ, p.z)
}

/** A seeded value in [0, 1) for slot `k` (mulberry32 step). */
export function seededUnit(seed: number, k: number): number {
  let a = (seed + Math.imul(k, 0x9e3779b9)) >>> 0
  a = (a + 0x6d2b79f5) >>> 0
  let t = a
  t = Math.imul(t ^ (t >>> 15), t | 1)
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}
