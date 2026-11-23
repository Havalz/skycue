// Show compiler (spec v1, section 5): ShowSpec -> CompiledShow.
//
// Core module: pure TypeScript, deterministic and seeded, no Lens APIs. The
// same input and seed always give the same output, bit for bit.
//
// Steps per scene:
//   1. Formation points in real meters (Shapes.ts), spacing >= minSeparation
//      unless the scene forces a drone count.
//   2. Envelope clamp: if the formation would leave the altitude band or the
//      geofence, it is rebuilt smaller so it fits, and the change is logged.
//   3. Active/reserve split: drones the formation does not use park on the
//      reserve layer (10 m behind the image plane, 40 m up, LEDs off).
//   4. Assignment: every drone gets one slot (formation or reserve) minimizing
//      the sum of squared distances from where it is (Assignment.ts).
//   5. Trajectories: straight lines, every drone on the same smoothstep timing
//      (Evaluate.ts).
// Takeoff from the pad (into scene 1, over scene 1's transitionS) and landing
// back onto the pad are added automatically.
//
// Coordinates are show space (Core/Venue.ts): meters, origin at the venue
// center on the ground, x right, y up, z toward the audience.

import {assignMinSquared} from "./Assignment"
import {buildFormation, shapeExtent, shapeLabel} from "./Shapes"
import {type SceneSpec, validateShowSpec} from "./ShowSpec"
import {DEFAULT_SHOW_COLOR, Motion, type ShowColorName, ShowPalette, hexToRgb01} from "./Tokens"
import {type Vec3M, Venue, padPositions} from "./Venue"

export const COMPILED_SHOW_VERSION = "skycue.compiled.v1"

/**
 * Safety design defaults (spec section 6). Configurable, not certification
 * values. The P3 checker reads the same numbers.
 */
export const ShowLimits = {
  minSeparationM: 1.5,
  maxSpeedMps: 5,
} as const

/** Flight envelope outside takeoff and landing. Geofence = venue + margin, around the venue center. */
export interface Envelope {
  altitudeMinM: number
  altitudeMaxM: number
  halfWidthM: number
  halfDepthM: number
}

export const DEFAULT_ENVELOPE: Envelope = {
  altitudeMinM: Venue.altitudeMinM,
  altitudeMaxM: Venue.altitudeMaxM,
  halfWidthM: Venue.widthM / 2 + Venue.geofenceMarginM,
  halfDepthM: Venue.depthM / 2 + Venue.geofenceMarginM,
}

export interface CompileOptions {
  /** Seed for every seeded choice (3D shape orientation). */
  seed?: number
  /** Target spacing along outlines, meters. Never below minSeparationM. */
  spacingM?: number
  minSeparationM?: number
  /** Landing duration, seconds. */
  landingS?: number
  /** Overrides for the flight envelope (tests use this to force the clamp). */
  envelope?: Partial<Envelope>
}

export const CompileDefaults = {
  seed: 0x5c1c0e,
  spacingM: 2.0,
  landingS: 10,
} as const

/** Reserve layer grid: 30 columns at 2.5 m, rows going back from the near row. */
const RESERVE_COLUMNS = 30
const RESERVE_SPACING_M = 2.5

export type SegmentKind = "takeoff" | "transition" | "hold" | "landing"

export interface Segment {
  kind: SegmentKind
  /** Scene this segment forms or holds; -1 for landing. */
  sceneIndex: number
  t0: number
  t1: number
  /** Keyframe indices. A hold has from === to. */
  from: number
  to: number
  /** Longest straight-line move of any drone in this segment, meters. */
  maxDistanceM: number
  /** Peak speed of that drone under smoothstep: 1.5 * distance / duration. */
  peakSpeedMps: number
}

/** Positions, colors and LED levels for every drone at one moment. */
export interface Keyframe {
  /** Meters, xyz per drone, in drone order. */
  positions: Float32Array
  /** 0..1 rgb per drone. */
  colors: Float32Array
  /** LED level per drone: 1 on, 0 off. */
  led: Float32Array
}

export interface CompiledScene {
  index: number
  /** The validated scene, with sizeM after the envelope clamp. */
  spec: SceneSpec
  label: string
  activeCount: number
  reserveCount: number
  /** Spacing along outlines actually used, meters (0 when the count is forced). */
  spacingM: number
  /** Envelope clamp factor applied to sizeM (1 = untouched). */
  envelopeScale: number
}

export interface CompiledShow {
  version: typeof COMPILED_SHOW_VERSION
  title: string
  droneCount: number
  seed: number
  duration: number
  scenes: CompiledScene[]
  /** 0 = pad before takeoff, 1..S = scenes, S + 1 = pad after landing. */
  keyframes: Keyframe[]
  segments: Segment[]
  /** Every validation and clamp change, in order. */
  log: string[]
}

/** Compiles any input (preset, AI JSON) into a playable, deterministic show. */
export function compileShow(input: unknown, options: CompileOptions = {}): CompiledShow {
  const seed = (options.seed ?? CompileDefaults.seed) >>> 0
  const minSep = options.minSeparationM ?? ShowLimits.minSeparationM
  const spacing = Math.max(options.spacingM ?? CompileDefaults.spacingM, minSep)
  const landingS = options.landingS ?? CompileDefaults.landingS
  const env: Envelope = {...DEFAULT_ENVELOPE, ...(options.envelope ?? {})}

  const {spec, changes} = validateShowSpec(input)
  const log = [...changes]
  const N = spec.droneCount
  const center: Vec3M = {x: 0, y: Venue.formationCenterAltM, z: Venue.imagePlaneZM}
  const reserveSlots = reserveLayer(N)

  const pad = flatten(padPositions(N))
  const warm = rgbOf(DEFAULT_SHOW_COLOR)
  const keyframes: Keyframe[] = [uniformKeyframe(pad, warm, 1)]
  const scenes: CompiledScene[] = []

  spec.scenes.forEach((scene, s) => {
    const label = shapeLabel(scene.shape, scene.text)

    // Envelope clamp: rebuild at a smaller size rather than squeezing points,
    // so the spacing along the outline is kept.
    const scale = envelopeScale(scene, center, env, seed)
    const sizeM = scene.sizeM * scale
    if (scale < 1) {
      log.push(
        `scene ${s + 1} (${label}): ${round1(scene.sizeM)} m -> ${round1(sizeM)} m to stay inside ` +
          `${env.altitudeMinM} to ${env.altitudeMaxM} m and the geofence`,
      )
    }

    const formation = buildFormation({
      shape: scene.shape,
      sizeM,
      text: scene.text,
      spacingM: spacing,
      minSeparationM: minSep,
      maxPoints: N,
      forcedCount: scene.drones,
      seed,
    })
    const active = formation.points.length
    if (scene.drones !== undefined && active !== scene.drones) {
      log.push(`scene ${s + 1} (${label}): forced ${scene.drones} drones -> ${active}`)
    }

    // Slots: formation first, then as many reserve slots as there are spare drones.
    const slots = new Float32Array(N * 3)
    for (let k = 0; k < active; k++) {
      const p = formation.points[k]
      slots[k * 3] = center.x + p.x
      slots[k * 3 + 1] = center.y + p.y
      slots[k * 3 + 2] = center.z + p.z
    }
    for (let k = active; k < N; k++) {
      const r = reserveSlots[k - active]
      slots[k * 3] = r.x
      slots[k * 3 + 1] = r.y
      slots[k * 3 + 2] = r.z
    }

    const prev = keyframes[keyframes.length - 1]
    const assign = assignMinSquared(prev.positions, slots, N)
    const color = rgbOf(scene.color)
    const next: Keyframe = {
      positions: new Float32Array(N * 3),
      colors: new Float32Array(N * 3),
      led: new Float32Array(N),
    }
    for (let i = 0; i < N; i++) {
      const j = assign[i]
      next.positions[i * 3] = slots[j * 3]
      next.positions[i * 3 + 1] = slots[j * 3 + 1]
      next.positions[i * 3 + 2] = slots[j * 3 + 2]
      const on = j < active
      // Reserve drones keep their last color while their LEDs fade out.
      next.colors[i * 3] = on ? color[0] : prev.colors[i * 3]
      next.colors[i * 3 + 1] = on ? color[1] : prev.colors[i * 3 + 1]
      next.colors[i * 3 + 2] = on ? color[2] : prev.colors[i * 3 + 2]
      next.led[i] = on ? 1 : 0
    }
    keyframes.push(next)
    scenes.push({
      index: s,
      spec: {...scene, sizeM},
      label,
      activeCount: active,
      reserveCount: N - active,
      spacingM: formation.spacingM,
      envelopeScale: scale,
    })
  })

  // Landing: every drone back to a pad slot, LEDs warm white.
  const last = keyframes[keyframes.length - 1]
  const landAssign = assignMinSquared(last.positions, pad, N)
  const landed = uniformKeyframe(new Float32Array(N * 3), warm, 1)
  for (let i = 0; i < N; i++) {
    const j = landAssign[i]
    landed.positions[i * 3] = pad[j * 3]
    landed.positions[i * 3 + 1] = pad[j * 3 + 1]
    landed.positions[i * 3 + 2] = pad[j * 3 + 2]
  }
  keyframes.push(landed)

  // Timeline.
  const segments: Segment[] = []
  let t = 0
  const move = (kind: SegmentKind, sceneIndex: number, from: number, to: number, dur: number): void => {
    const d = maxDistance(keyframes[from].positions, keyframes[to].positions)
    segments.push({
      kind,
      sceneIndex,
      t0: t,
      t1: t + dur,
      from,
      to,
      maxDistanceM: d,
      peakSpeedMps: (Motion.smoothstepPeakSpeedFactor * d) / dur,
    })
    t += dur
  }
  spec.scenes.forEach((scene, s) => {
    move(s === 0 ? "takeoff" : "transition", s, s, s + 1, scene.transitionS)
    segments.push({kind: "hold", sceneIndex: s, t0: t, t1: t + scene.holdS, from: s + 1, to: s + 1, maxDistanceM: 0, peakSpeedMps: 0})
    t += scene.holdS
  })
  move("landing", -1, keyframes.length - 2, keyframes.length - 1, landingS)

  return {
    version: COMPILED_SHOW_VERSION,
    title: spec.title,
    droneCount: N,
    seed,
    duration: t,
    scenes,
    keyframes,
    segments,
    log,
  }
}

/** Reserve layer slots for up to `count` drones, nearest-and-centered first. */
export function reserveLayer(count: number): Vec3M[] {
  const rows = Math.max(1, Math.ceil(count / RESERVE_COLUMNS))
  const slots: Array<Vec3M & {col: number; row: number}> = []
  const x0 = -((RESERVE_COLUMNS - 1) * RESERVE_SPACING_M) / 2
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < RESERVE_COLUMNS; c++) {
      slots.push({
        x: x0 + c * RESERVE_SPACING_M,
        y: Venue.reserve.altitudeM,
        z: Venue.imagePlaneZM - Venue.reserve.behindM - r * RESERVE_SPACING_M,
        col: c,
        row: r,
      })
    }
  }
  // Fill the near row from the middle outward, then the next row: a partial
  // reserve stays compact and centered behind the show.
  slots.sort((a, b) => a.row - b.row || Math.abs(a.x) - Math.abs(b.x) || a.x - b.x)
  return slots.slice(0, count).map(({x, y, z}) => ({x, y, z}))
}

/** Largest factor <= 1 that keeps the scene's geometry inside the envelope. */
function envelopeScale(scene: SceneSpec, center: Vec3M, env: Envelope, seed: number): number {
  const e = shapeExtent(scene.shape, scene.sizeM, scene.text, seed)
  let k = 1
  if (center.y + e.maxY > env.altitudeMaxM && e.maxY > 0) {
    k = Math.min(k, (env.altitudeMaxM - center.y) / e.maxY)
  }
  if (center.y + e.minY < env.altitudeMinM && e.minY < 0) {
    k = Math.min(k, (center.y - env.altitudeMinM) / -e.minY)
  }
  const halfX = Math.max(Math.abs(center.x + e.minX), Math.abs(center.x + e.maxX))
  if (halfX > env.halfWidthM) {
    k = Math.min(k, env.halfWidthM / halfX)
  }
  const halfZ = Math.max(Math.abs(center.z + e.minZ), Math.abs(center.z + e.maxZ))
  if (halfZ > env.halfDepthM) {
    k = Math.min(k, env.halfDepthM / halfZ)
  }
  // A hair inside the limit, so float rounding never lands a point on the wrong side.
  return k < 1 ? Math.max(0.05, k * (1 - 1e-6)) : 1
}

function uniformKeyframe(positions: Float32Array, rgb: number[], led: number): Keyframe {
  const n = positions.length / 3
  const colors = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) {
    colors[i * 3] = rgb[0]
    colors[i * 3 + 1] = rgb[1]
    colors[i * 3 + 2] = rgb[2]
  }
  return {positions, colors, led: new Float32Array(n).fill(led)}
}

function flatten(points: readonly Vec3M[]): Float32Array {
  const out = new Float32Array(points.length * 3)
  points.forEach((p, i) => {
    out[i * 3] = p.x
    out[i * 3 + 1] = p.y
    out[i * 3 + 2] = p.z
  })
  return out
}

function maxDistance(a: Float32Array, b: Float32Array): number {
  let best = 0
  for (let i = 0; i < a.length; i += 3) {
    const dx = b[i] - a[i]
    const dy = b[i + 1] - a[i + 1]
    const dz = b[i + 2] - a[i + 2]
    best = Math.max(best, dx * dx + dy * dy + dz * dz)
  }
  return Math.sqrt(best)
}

function rgbOf(name: ShowColorName): number[] {
  const {r, g, b} = hexToRgb01(ShowPalette[name])
  return [r, g, b]
}

function round1(x: number): number {
  return Math.round(x * 10) / 10
}
