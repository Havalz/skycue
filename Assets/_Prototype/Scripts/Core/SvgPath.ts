// SVG path data to formation outlines (P6: the "logo" shape).
//
// Core module: engine-agnostic, no Lens APIs.
//
// Parses the `d` attribute of an SVG <path>: M, L, H, V, C, S, Q, T and Z, in
// absolute (upper case) and relative (lower case) form, with implicit repeats
// (extra pairs after M are lines). Any other command, an arc A included, is
// rejected with one clear log line and no geometry. Curves are flattened into
// polylines with a fixed number of steps, so the result is deterministic.
//
// The arc-length sampler at the bottom is the one rule every outline shape
// uses (Shapes.ts calls it): per subpath, steps = floor(length / spacing), the
// points sit at equal arc-length steps (closed subpaths do not repeat their
// start), and a point closer than the minimum separation to an earlier point
// of any subpath is merged. So the spacing along every subpath is at least the
// requested spacing and no two points are closer than the minimum separation.

import type {Vec3M} from "./Venue"

/** A polyline. Closed subpaths join the last point back to the first. z is 0 for SVG data. */
export interface Polyline {
  pts: Vec3M[]
  closed: boolean
}

export type SvgLog = (line: string) => void

/** Commands the parser accepts. Everything else is rejected. */
export const SVG_PATH_COMMANDS = "MLHVCSQTZ"

/** Line segments per curve (C, S, Q, T) when flattening. */
export const CURVE_STEPS = 32

const TAG = "[SvgPath]"

interface Token {
  kind: "cmd" | "num"
  cmd?: string
  num?: number
  at: number
}

/**
 * Parses SVG path data into polylines in SVG units (y points down, as in the
 * file). Returns null, after one log line, for an unsupported command or
 * malformed data. A subpath with no drawn segment (a lone M) is dropped.
 */
export function parseSvgPath(d: string, log: SvgLog = defaultLog): Polyline[] | null {
  const tokens = tokenize(d, log)
  if (!tokens) {
    return null
  }
  if (tokens.length > 0 && !(tokens[0].kind === "cmd" && (tokens[0].cmd === "M" || tokens[0].cmd === "m"))) {
    log(`${TAG} rejected: path data must start with M or m (found "${d.trim().charAt(0)}")`)
    return null
  }
  const out: Polyline[] = []
  // Cast, not an annotation: closures assign it, so control flow must not narrow it to null.
  let cur = null as Polyline | null
  let x = 0
  let y = 0
  let startX = 0
  let startY = 0
  // Last control point of the previous C/S or Q/T, for the S and T reflections.
  let lastCubic: [number, number] | null = null
  let lastQuad: [number, number] | null = null

  const flush = (): void => {
    if (cur && cur.pts.length >= 2) {
      out.push(cur)
    }
    cur = null
  }
  const ensure = (): Polyline => {
    if (!cur) {
      cur = {pts: [{x, y, z: 0}], closed: false}
    }
    return cur
  }
  const lineTo = (nx: number, ny: number): void => {
    ensure().pts.push({x: nx, y: ny, z: 0})
    x = nx
    y = ny
  }

  let i = 0
  let cmd = ""
  while (i < tokens.length) {
    const t = tokens[i]
    if (t.kind === "cmd") {
      cmd = t.cmd!
      i++
      if (cmd === "Z" || cmd === "z") {
        const c = cur
        if (c) {
          // Drop an explicit closing point that repeats the start.
          const last = c.pts[c.pts.length - 1]
          if (c.pts.length > 2 && Math.abs(last.x - startX) < 1e-9 && Math.abs(last.y - startY) < 1e-9) {
            c.pts.pop()
          }
          c.closed = true
        }
        flush()
        x = startX
        y = startY
        lastCubic = null
        lastQuad = null
        cmd = ""
        continue
      }
    } else if (cmd === "") {
      log(`${TAG} rejected: a number at character ${t.at} comes before any command`)
      return null
    }

    const upper = cmd.toUpperCase()
    const rel = cmd !== upper
    const need = upper === "H" || upper === "V" ? 1 : upper === "M" || upper === "L" || upper === "T" ? 2 : upper === "Q" || upper === "S" ? 4 : 6
    const args: number[] = []
    for (let k = 0; k < need; k++) {
      const a = tokens[i + k]
      if (!a || a.kind !== "num") {
        const where = a ? `character ${a.at}` : "the end of the data"
        log(`${TAG} rejected: command "${cmd}" needs ${need} numbers, found ${k} before ${where}`)
        return null
      }
      args.push(a.num!)
    }
    i += need
    const ox = rel ? x : 0
    const oy = rel ? y : 0

    switch (upper) {
      case "M": {
        flush()
        x = ox + args[0]
        y = oy + args[1]
        startX = x
        startY = y
        cur = {pts: [{x, y, z: 0}], closed: false}
        lastCubic = null
        lastQuad = null
        // Extra pairs after a moveto are linetos (SVG 1.1, 8.3.2).
        cmd = rel ? "l" : "L"
        break
      }
      case "L":
        lineTo(ox + args[0], oy + args[1])
        lastCubic = null
        lastQuad = null
        break
      case "H":
        lineTo(ox + args[0], y)
        lastCubic = null
        lastQuad = null
        break
      case "V":
        lineTo(x, oy + args[0])
        lastCubic = null
        lastQuad = null
        break
      case "C": {
        const c1: [number, number] = [ox + args[0], oy + args[1]]
        const c2: [number, number] = [ox + args[2], oy + args[3]]
        const p: [number, number] = [ox + args[4], oy + args[5]]
        cubicTo(ensure(), [x, y], c1, c2, p)
        ;[x, y] = p
        lastCubic = c2
        lastQuad = null
        break
      }
      case "S": {
        const c1: [number, number] = lastCubic ? [2 * x - lastCubic[0], 2 * y - lastCubic[1]] : [x, y]
        const c2: [number, number] = [ox + args[0], oy + args[1]]
        const p: [number, number] = [ox + args[2], oy + args[3]]
        cubicTo(ensure(), [x, y], c1, c2, p)
        ;[x, y] = p
        lastCubic = c2
        lastQuad = null
        break
      }
      case "Q": {
        const c: [number, number] = [ox + args[0], oy + args[1]]
        const p: [number, number] = [ox + args[2], oy + args[3]]
        quadTo(ensure(), [x, y], c, p)
        ;[x, y] = p
        lastQuad = c
        lastCubic = null
        break
      }
      case "T": {
        const c: [number, number] = lastQuad ? [2 * x - lastQuad[0], 2 * y - lastQuad[1]] : [x, y]
        const p: [number, number] = [ox + args[0], oy + args[1]]
        quadTo(ensure(), [x, y], c, p)
        ;[x, y] = p
        lastQuad = c
        lastCubic = null
        break
      }
    }
  }
  flush()
  if (out.length === 0) {
    log(`${TAG} rejected: the path data draws nothing`)
    return null
  }
  return out
}

function tokenize(d: string, log: SvgLog): Token[] | null {
  const tokens: Token[] = []
  const number = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/
  let i = 0
  while (i < d.length) {
    const ch = d[i]
    if (ch === " " || ch === "," || ch === "\t" || ch === "\n" || ch === "\r" || ch === "\f") {
      i++
      continue
    }
    if (/[A-Za-z]/.test(ch)) {
      if (SVG_PATH_COMMANDS.indexOf(ch.toUpperCase()) < 0) {
        log(
          `${TAG} rejected: unsupported command "${ch}" at character ${i}; ` +
            `supported: ${SVG_PATH_COMMANDS.split("").join(" ")} (absolute and relative). Convert arcs to curves.`,
        )
        return null
      }
      tokens.push({kind: "cmd", cmd: ch, at: i})
      i++
      continue
    }
    const m = number.exec(d.slice(i))
    if (!m) {
      log(`${TAG} rejected: unexpected "${ch}" at character ${i}`)
      return null
    }
    tokens.push({kind: "num", num: parseFloat(m[0]), at: i})
    i += m[0].length
  }
  return tokens
}

function cubicTo(path: Polyline, p0: [number, number], c1: [number, number], c2: [number, number], p3: [number, number]): void {
  for (let s = 1; s <= CURVE_STEPS; s++) {
    const t = s / CURVE_STEPS
    const u = 1 - t
    const a = u * u * u
    const b = 3 * u * u * t
    const c = 3 * u * t * t
    const e = t * t * t
    path.pts.push({x: a * p0[0] + b * c1[0] + c * c2[0] + e * p3[0], y: a * p0[1] + b * c1[1] + c * c2[1] + e * p3[1], z: 0})
  }
}

function quadTo(path: Polyline, p0: [number, number], c: [number, number], p2: [number, number]): void {
  for (let s = 1; s <= CURVE_STEPS; s++) {
    const t = s / CURVE_STEPS
    const u = 1 - t
    path.pts.push({x: u * u * p0[0] + 2 * u * t * c[0] + t * t * p2[0], y: u * u * p0[1] + 2 * u * t * c[1] + t * t * p2[1], z: 0})
  }
}

function defaultLog(line: string): void {
  // Core has no Lens APIs; console exists in Node and in the Lens runtime.
  console.log(line)
}

// -------------------------------------------------------------- sampling (all outline shapes)

/**
 * Samples polylines evenly by arc length, the one spacing rule for every
 * outline shape: per subpath, steps = max(1, floor(length / spacing)); an
 * open subpath gets steps + 1 points (both ends), a closed one gets steps; a
 * point closer than `minSep` to any earlier point is merged (dropped).
 */
export function sampleByArcLength(paths: readonly Polyline[], spacing: number, minSep: number): Vec3M[] {
  const out: Vec3M[] = []
  const hash = new PointHash(minSep)
  for (const path of paths) {
    const cum = cumulativeLength(path)
    const L = cum[cum.length - 1]
    const steps = Math.max(1, Math.floor(L / spacing + 1e-9))
    const count = path.closed ? steps : steps + 1
    for (let k = 0; k < count; k++) {
      const p = pointAtLength(path, cum, (k * L) / steps)
      if (!hash.hasNeighbor(p, minSep)) {
        hash.add(p)
        out.push(p)
      }
    }
  }
  return out
}

/** Cumulative arc length at each vertex (closed paths include the closing edge). */
export function cumulativeLength(path: Polyline): number[] {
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

/** The point at arc length `d` along a polyline, clamped to its ends. */
export function pointAtLength(path: Polyline, cum: number[], d: number): Vec3M {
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
