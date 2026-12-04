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
//
// Takeoff from the pad (into scene 1) and landing back onto the pad are added
// automatically. Their durations are computed from the speed limit,
// ceil(1.5 * maxDistance / maxSpeed + 0.5), so they are always safe; scene 1's
// authored transitionS is therefore not used. Scene transitions keep their
// authored duration and are checked by Safety.ts.
//
// The P3 fixes recompile only what they touch (Fixes.ts): Respace rebuilds one
// scene's formation and the assignments from that scene on (later formations
// are reused); Slow down changes one duration and re-times the show.
//
// Coordinates are show space (Core/Venue.ts): meters, origin at the venue
// center on the ground, x right, y up, z toward the audience.

import {assignMinSquaredSteps} from "./Assignment"
import {buildFormationSteps, shapeExtent, shapeLabel} from "./Shapes"
import {type SceneSpec, validateShowSpec} from "./ShowSpec"
import {registeredLogo} from "./SvgLogo"
import {DEFAULT_SHOW_COLOR, Motion, type ShowColorName, ShowPalette, hexToRgb01} from "./Tokens"
import {type Vec3M, Venue, padPositions} from "./Venue"

export const COMPILED_SHOW_VERSION = "skycue.compiled.v1"

/**
 * Safety design defaults (spec section 6). Configurable, not certification
 * values. Safety.ts reads the same numbers.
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

/** "reversed" is a dev-only, deliberately poor assignment that exercises the separation sampler (Crossfire). */
export type AssignmentMode = "optimal" | "reversed"

export interface CompileOptions {
  /** Seed for every seeded choice (3D shape orientation). */
  seed?: number
  /** Target spacing along outlines, meters. Never below minSeparationM. */
  spacingM?: number
  minSeparationM?: number
  /** Speed limit used for the computed takeoff and landing durations. */
  maxSpeedMps?: number
  /** Overrides for the flight envelope (tests use this to force the clamp). */
  envelope?: Partial<Envelope>
  /** Dev only (Crossfire): per-scene offsets of the formation center, meters. */
  sceneOffsetsM?: ReadonlyArray<Vec3M | undefined>
  /** Dev only: swaps the optimal assignment for a deliberately poor one. */
  assignment?: AssignmentMode
}

/** Every option with its value filled in. Kept on the show so a fix recompiles with the same settings. */
export interface ResolvedCompileOptions {
  seed: number
  spacingM: number
  minSeparationM: number
  maxSpeedMps: number
  envelope: Envelope
  sceneOffsetsM: Vec3M[]
  assignment: AssignmentMode
}

export const CompileDefaults = {
  seed: 0x5c1c0e,
  spacingM: 2.0,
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
  /**
   * The slot each drone took (scene keyframes: an index into the scene's
   * slots; landing: a pad index). Absent on the takeoff pad. Lets the bake
   * store keyframes once and rebuild the slots from them.
   */
  slotOf?: Int32Array
}

export interface CompiledScene {
  index: number
  /** The validated scene, with sizeM after the envelope clamp (and transitionS after any Slow down). */
  spec: SceneSpec
  label: string
  activeCount: number
  reserveCount: number
  /** Spacing along outlines actually used, meters (0 when the count is forced). */
  spacingM: number
  /** Envelope clamp factor applied to sizeM (1 = untouched). */
  envelopeScale: number
  /** Formation center, meters. */
  center: Vec3M
  /** Slot positions, meters: the formation first (activeCount), then the reserve slots. */
  slots: Float32Array
}

export interface CompiledShow {
  version: typeof COMPILED_SHOW_VERSION
  title: string
  droneCount: number
  seed: number
  duration: number
  /** Computed takeoff and landing durations, seconds. */
  takeoffS: number
  landingS: number
  scenes: CompiledScene[]
  /** 0 = pad before takeoff, 1..S = scenes, S + 1 = pad after landing. */
  keyframes: Keyframe[]
  segments: Segment[]
  /** Every validation, clamp and fix change, in order. */
  log: string[]
  options: ResolvedCompileOptions
}

/**
 * A staged computation: a generator that yields a short stage name after each
 * heavy step (one formation, one assignment, one checked segment) and returns
 * the result. The Lens runs one step per frame while composing an AI show, so
 * no single frame does the whole compile; `drain` runs it in one go (presets
 * at bake time, tests). Both paths execute the same code.
 */
export type Steps<T> = Generator<string, T, void>

/** Runs a staged computation to completion. */
export function drain<T>(steps: Steps<T>): T {
  for (;;) {
    const r = steps.next()
    if (r.done) {
      return r.value
    }
  }
}

/** Compiles any input (preset, AI JSON) into a playable, deterministic show. */
export function compileShow(input: unknown, options: CompileOptions = {}): CompiledShow {
  return drain(compileShowSteps(input, options))
}

/** compileShow, one stage per step: each formation, then each assignment. */
export function* compileShowSteps(input: unknown, options: CompileOptions = {}): Steps<CompiledShow> {
  const opts = resolveOptions(options)
  const {spec, changes} = validateShowSpec(input)
  const log = [...changes]
  const N = spec.droneCount
  const scenes: CompiledScene[] = []
  for (let s = 0; s < spec.scenes.length; s++) {
    scenes.push(yield* buildSceneSteps(spec.scenes[s], s, N, opts, log))
    yield `formation ${s + 1}`
  }
  const keyframes = yield* chainKeyframesSteps([padKeyframe(N)], scenes, opts)
  return assemble(spec.title, N, scenes, keyframes, log, opts)
}

/**
 * Rebuilds scene `s` from a new scene spec and recompiles only what depends on
 * it: keyframes before scene s are kept, later formations are reused, and the
 * assignments from scene s to the landing are redone. Used by Respace.
 */
export function recompileScene(show: CompiledShow, s: number, spec: SceneSpec, logLine: string): CompiledShow {
  return drain(recompileSceneSteps(show, s, spec, logLine))
}

/** recompileScene, one stage per step. */
export function recompileSceneSteps(show: CompiledShow, s: number, spec: SceneSpec, logLine: string): Steps<CompiledShow> {
  return recompileScenesSteps(show, [[s, spec]], logLine)
}

/**
 * Rebuilds several scenes from new specs (the transition Respace scales both
 * ends of a move) and recompiles from the earliest of them: keyframes before
 * it are kept, other formations are reused, and the assignments from there to
 * the landing are redone.
 */
export function* recompileScenesSteps(
  show: CompiledShow,
  changes: ReadonlyArray<readonly [number, SceneSpec]>,
  logLine: string,
): Steps<CompiledShow> {
  const log = logLine ? [...show.log, logLine] : show.log.slice()
  const scenes = show.scenes.slice()
  let first = scenes.length
  for (const [s, spec] of changes) {
    scenes[s] = yield* buildSceneSteps(spec, s, show.droneCount, show.options, log)
    first = Math.min(first, s)
    yield `formation ${s + 1}`
  }
  const keyframes = yield* chainKeyframesSteps(show.keyframes.slice(0, first + 1), scenes, show.options)
  return assemble(show.title, show.droneCount, scenes, keyframes, log, show.options)
}

/**
 * Sets the authored transition into scene `s` and re-times the show. Positions
 * and assignments are untouched, so nothing else is recompiled. Used by Slow
 * down. The value may exceed the authoring limit (12 s): it is a computed fix,
 * not authored input.
 */
export function retimeTransition(show: CompiledShow, s: number, transitionS: number, logLine: string): CompiledShow {
  const scenes = show.scenes.slice()
  scenes[s] = {...scenes[s], spec: {...scenes[s].spec, transitionS}}
  return assemble(show.title, show.droneCount, scenes, show.keyframes, [...show.log, logLine], show.options)
}

/** The size scene `s` of this show would get after the envelope clamp, for a new spec. */
export function clampedSizeM(show: CompiledShow, s: number, spec: SceneSpec): number {
  return spec.sizeM * envelopeScale(spec, show.scenes[s].center, show.options.envelope, show.options.seed)
}

/** Takeoff and landing duration for a move of `maxDistanceM`: always within the speed limit. */
export function safeDurationS(maxDistanceM: number, maxSpeedMps: number = ShowLimits.maxSpeedMps): number {
  return Math.ceil((Motion.smoothstepPeakSpeedFactor * maxDistanceM) / maxSpeedMps + 0.5)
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

// ---------------------------------------------------------------- internals

function resolveOptions(o: CompileOptions): ResolvedCompileOptions {
  const minSeparationM = o.minSeparationM ?? ShowLimits.minSeparationM
  return {
    seed: (o.seed ?? CompileDefaults.seed) >>> 0,
    spacingM: Math.max(o.spacingM ?? CompileDefaults.spacingM, minSeparationM),
    minSeparationM,
    maxSpeedMps: o.maxSpeedMps ?? ShowLimits.maxSpeedMps,
    envelope: {...DEFAULT_ENVELOPE, ...(o.envelope ?? {})},
    sceneOffsetsM: (o.sceneOffsetsM ?? []).map((v) => (v ? {x: v.x, y: v.y, z: v.z} : {x: 0, y: 0, z: 0})),
    assignment: o.assignment ?? "optimal",
  }
}

/** Formation and reserve slots for one scene, with the envelope clamp. */
/** One scene's formation and slots, resumable between the formation's sampling attempts. */
function* buildSceneSteps(scene: SceneSpec, s: number, N: number, opts: ResolvedCompileOptions, log: string[]): Steps<CompiledScene> {
  const label = shapeLabel(scene.shape, scene.text)
  const off = opts.sceneOffsetsM[s] ?? {x: 0, y: 0, z: 0}
  const center: Vec3M = {x: off.x, y: Venue.formationCenterAltM + off.y, z: Venue.imagePlaneZM + off.z}
  const env = opts.envelope

  // Envelope clamp: rebuild at a smaller size rather than squeezing points,
  // so the spacing along the outline is kept.
  const scale = envelopeScale(scene, center, env, opts.seed)
  const sizeM = scene.sizeM * scale
  if (scale < 1) {
    log.push(
      `scene ${s + 1} (${label}): ${round1(scene.sizeM)} m -> ${round1(sizeM)} m to stay inside ` +
        `${env.altitudeMinM} to ${env.altitudeMaxM} m and the geofence`,
    )
  }

  if (scene.shape === "logo" && scene.logoId !== undefined && !registeredLogo(scene.logoId)) {
    log.push(`scene ${s + 1} (${label}): logo "${scene.logoId}" is not loaded, drawing the SKYCUE mark`)
  }
  const formation = yield* buildFormationSteps({
    shape: scene.shape,
    sizeM,
    text: scene.text,
    logoId: scene.logoId,
    spacingM: Math.max(scene.spacingM ?? opts.spacingM, opts.minSeparationM),
    minSeparationM: opts.minSeparationM,
    maxPoints: N,
    forcedCount: scene.drones,
    seed: opts.seed,
  }, `formation ${s + 1}`)
  const active = formation.points.length
  if (scene.drones !== undefined && active !== scene.drones) {
    log.push(`scene ${s + 1} (${label}): forced ${scene.drones} drones -> ${active}`)
  }
  if (formation.sparse) {
    log.push(`scene ${s + 1} (${label}): ${active} drones spread evenly along the outline`)
  }

  const reserve = reserveLayer(N - active)
  const slots = new Float32Array(N * 3)
  for (let k = 0; k < active; k++) {
    const p = formation.points[k]
    slots[k * 3] = center.x + p.x
    slots[k * 3 + 1] = center.y + p.y
    slots[k * 3 + 2] = center.z + p.z
  }
  for (let k = active; k < N; k++) {
    const r = reserve[k - active]
    slots[k * 3] = r.x
    slots[k * 3 + 1] = r.y
    slots[k * 3 + 2] = r.z
  }
  return {
    index: s,
    spec: {...scene, sizeM},
    label,
    activeCount: active,
    reserveCount: N - active,
    spacingM: formation.spacingM,
    envelopeScale: scale,
    center,
    slots,
  }
}

/**
 * Extends `prefix` (keyframes 0..k-1) with one keyframe per remaining scene and
 * the landing keyframe. Each keyframe is assigned from the one before it.
 */
function* chainKeyframesSteps(prefix: Keyframe[], scenes: CompiledScene[], opts: ResolvedCompileOptions): Steps<Keyframe[]> {
  const keyframes = prefix.slice()
  const N = keyframes[0].led.length
  for (let s = keyframes.length - 1; s < scenes.length; s++) {
    const scene = scenes[s]
    const prev = keyframes[keyframes.length - 1]
    const assign = yield* assignSlotsSteps(prev.positions, scene.slots, N, opts.assignment, `assignment ${s + 1}`)
    const color = rgbOf(scene.spec.color)
    const next: Keyframe = {
      positions: new Float32Array(N * 3),
      colors: new Float32Array(N * 3),
      led: new Float32Array(N),
      slotOf: Int32Array.from(assign),
    }
    for (let i = 0; i < N; i++) {
      const j = assign[i]
      next.positions[i * 3] = scene.slots[j * 3]
      next.positions[i * 3 + 1] = scene.slots[j * 3 + 1]
      next.positions[i * 3 + 2] = scene.slots[j * 3 + 2]
      const on = j < scene.activeCount
      // Reserve drones keep their last color while their LEDs fade out.
      next.colors[i * 3] = on ? color[0] : prev.colors[i * 3]
      next.colors[i * 3 + 1] = on ? color[1] : prev.colors[i * 3 + 1]
      next.colors[i * 3 + 2] = on ? color[2] : prev.colors[i * 3 + 2]
      next.led[i] = on ? 1 : 0
    }
    keyframes.push(next)
    yield `assignment ${s + 1}`
  }

  // Landing: every drone back to a pad slot, LEDs warm white.
  const pad = flatten(padPositions(N))
  const last = keyframes[keyframes.length - 1]
  const landAssign = yield* assignSlotsSteps(last.positions, pad, N, "optimal", "assignment landing")
  yield "assignment landing"
  const landed = uniformKeyframe(new Float32Array(N * 3), rgbOf(DEFAULT_SHOW_COLOR), 1)
  landed.slotOf = Int32Array.from(landAssign)
  for (let i = 0; i < N; i++) {
    const j = landAssign[i]
    landed.positions[i * 3] = pad[j * 3]
    landed.positions[i * 3 + 1] = pad[j * 3 + 1]
    landed.positions[i * 3 + 2] = pad[j * 3 + 2]
  }
  keyframes.push(landed)
  return keyframes
}

/** The assignment for one move, resumable: it yields between the solver's chunks (Assignment.ts). */
function* assignSlotsSteps(from: Float32Array, slots: Float32Array, N: number, mode: AssignmentMode, label: string): Steps<Int32Array> {
  const optimal = yield* assignMinSquaredSteps(from, slots, N, label)
  if (mode === "optimal") {
    return optimal
  }
  // Dev only: every drone takes the slot of its mirror drone in the optimal
  // matching, so straight paths cross (Crossfire's assignment toggle).
  const out = new Int32Array(N)
  for (let i = 0; i < N; i++) {
    out[i] = optimal[N - 1 - i]
  }
  return out
}

/** The timeline: computed takeoff, authored transitions and holds, computed landing. */
function assemble(
  title: string,
  N: number,
  scenes: CompiledScene[],
  keyframes: Keyframe[],
  log: string[],
  opts: ResolvedCompileOptions,
): CompiledShow {
  const segments: Segment[] = []
  let t = 0
  const move = (kind: SegmentKind, sceneIndex: number, from: number, to: number, dur: number | null): number => {
    const d = maxDistance(keyframes[from].positions, keyframes[to].positions)
    const T = dur ?? safeDurationS(d, opts.maxSpeedMps)
    segments.push({
      kind,
      sceneIndex,
      t0: t,
      t1: t + T,
      from,
      to,
      maxDistanceM: d,
      peakSpeedMps: (Motion.smoothstepPeakSpeedFactor * d) / T,
    })
    t += T
    return T
  }
  let takeoffS = 0
  scenes.forEach((scene, s) => {
    if (s === 0) {
      takeoffS = move("takeoff", 0, 0, 1, null)
    } else {
      move("transition", s, s, s + 1, scene.spec.transitionS)
    }
    segments.push({kind: "hold", sceneIndex: s, t0: t, t1: t + scene.spec.holdS, from: s + 1, to: s + 1, maxDistanceM: 0, peakSpeedMps: 0})
    t += scene.spec.holdS
  })
  const landingS = move("landing", -1, keyframes.length - 2, keyframes.length - 1, null)

  return {
    version: COMPILED_SHOW_VERSION,
    title,
    droneCount: N,
    seed: opts.seed,
    duration: t,
    takeoffS,
    landingS,
    scenes,
    keyframes,
    segments,
    log,
    options: opts,
  }
}

/** Largest factor <= 1 that keeps the scene's geometry inside the envelope. */
function envelopeScale(scene: SceneSpec, center: Vec3M, env: Envelope, seed: number): number {
  const e = shapeExtent(scene.shape, scene.sizeM, scene.text, seed, scene.logoId)
  let k = 1
  if (center.y + e.maxY > env.altitudeMaxM && e.maxY > 0) {
    k = Math.min(k, (env.altitudeMaxM - center.y) / e.maxY)
  }
  if (center.y + e.minY < env.altitudeMinM && e.minY < 0) {
    k = Math.min(k, (center.y - env.altitudeMinM) / -e.minY)
  }
  // Geofence per side, so an offset formation (Crossfire) is clamped on the side it leaves.
  if (center.x + e.maxX > env.halfWidthM && e.maxX > 0) {
    k = Math.min(k, (env.halfWidthM - center.x) / e.maxX)
  }
  if (center.x + e.minX < -env.halfWidthM && e.minX < 0) {
    k = Math.min(k, (center.x + env.halfWidthM) / -e.minX)
  }
  if (center.z + e.maxZ > env.halfDepthM && e.maxZ > 0) {
    k = Math.min(k, (env.halfDepthM - center.z) / e.maxZ)
  }
  if (center.z + e.minZ < -env.halfDepthM && e.minZ < 0) {
    k = Math.min(k, (center.z + env.halfDepthM) / -e.minZ)
  }
  // A hair inside the limit, so float rounding never lands a point on the wrong side.
  return k < 1 ? Math.max(0.05, k * (1 - 1e-6)) : 1
}

function padKeyframe(N: number): Keyframe {
  return uniformKeyframe(flatten(padPositions(N)), rgbOf(DEFAULT_SHOW_COLOR), 1)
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
