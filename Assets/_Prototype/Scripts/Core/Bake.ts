// Baked presets (spec v1, section 5, added after P3).
//
// Core module: engine-agnostic, no Lens APIs. Presets do not compile at
// runtime. tools/bake-presets.ts runs bakePreset() at build time and writes
// Scripts/Core/PresetsBaked.ts; the Lens only hydrates that data (parsing, no
// assignment or safety work). A core test bakes again in memory and requires
// an exact match and the same input hash, so the file cannot drift from the
// code.
//
// Rounding: every position (keyframes and scene slots) is rounded to 1 mm
// before the safety check, so each baked report and prepared fix was computed
// on exactly the positions it ships with.
//
// Format: a keyframe stores its positions as integer millimeters and, for
// scene keyframes, the slot each drone took; a scene's slots are rebuilt from
// its keyframe. Colors are a small per-keyframe palette plus one base-36 index
// per drone. Everything else is plain JSON with exact doubles; Infinity (a
// closest pass with no pair within range) is stored as null.

import {
  COMPILED_SHOW_VERSION,
  type CompileOptions,
  type CompiledScene,
  type CompiledShow,
  type Keyframe,
  type ResolvedCompileOptions,
  type Segment,
  compileShow,
} from "./Compiler"
import {type PreparedFix, prepareFixes} from "./Fixes"
import {type SafetyIssue, type SafetyLimits, type SafetyReport, type SegmentSafety, checkShow} from "./Safety"
import type {SceneSpec, ShowSpec} from "./ShowSpec"
import type {Vec3M} from "./Venue"

export const BAKED_FORMAT = "skycue.baked.v1"

export interface BakedKeyframe {
  /** Positions in integer millimeters, "x,y,z,x,y,z,..." in drone order. */
  mm: string
  /** Slot index per drone, comma separated; "" on the takeoff pad. */
  slotOf: string
  /** The distinct colors of this keyframe, rgb 0..1 (exact float32 values). */
  palette: number[][]
  /** One palette index per drone, base 36. */
  color: string
  /** LED per drone: "1" on, "0" off. */
  led: string
}

export interface BakedScene {
  index: number
  spec: SceneSpec
  label: string
  activeCount: number
  reserveCount: number
  spacingM: number
  envelopeScale: number
  center: Vec3M
}

export interface BakedShow {
  version: typeof COMPILED_SHOW_VERSION
  title: string
  droneCount: number
  seed: number
  duration: number
  takeoffS: number
  landingS: number
  options: ResolvedCompileOptions
  log: string[]
  scenes: BakedScene[]
  keyframes: BakedKeyframe[]
  segments: Segment[]
}

export interface BakedSegmentSafety {
  closestM: number | null
  closestU: number
  closestLocation: Vec3M
  /** Indices into the report's issues (the same objects at runtime). */
  issues: number[]
}

export interface BakedReport {
  issues: SafetyIssue[]
  closestPassM: number | null
  closestPassTime: number
  closestPassLocation: Vec3M
  segments: BakedSegmentSafety[]
  samples: number
  limits: SafetyLimits
}

export interface BakedFix {
  /** Issue group key (Safety.issueGroupKey). */
  key: string
  change: string
  rechecked: number[]
  show: BakedShow
  report: BakedReport
  /** Present only on Fix all (a preset with more than one issue group). */
  all?: {groups: number; rounds: number}
  followUps?: number
}

export interface BakedEntry {
  id: string
  show: BakedShow
  report: BakedReport
  fixes: BakedFix[]
}

export interface BakedPresets {
  format: typeof BAKED_FORMAT
  /** sha256 of the bake inputs: the Core sources it depends on and the preset specs. */
  hash: string
  entries: BakedEntry[]
}

/** A show ready to play: what the Lens would otherwise compile, check and prepare at runtime. */
export interface HydratedEntry {
  show: CompiledShow
  report: SafetyReport
  fixes: PreparedFix[]
}

// ---------------------------------------------------------------- bake (build time)

/** Rounds every position of a show to 1 mm (a new show; idempotent). */
export function roundShow(show: CompiledShow): CompiledShow {
  return {
    ...show,
    log: show.log.slice(),
    scenes: show.scenes.map((sc) => ({...sc, slots: roundMm(sc.slots)})),
    keyframes: show.keyframes.map((k) => ({...k, positions: roundMm(k.positions)})),
    segments: show.segments.map((seg) => ({...seg})),
  }
}

/** Compiles, rounds, checks and prepares the fixes for one preset; returns the serializable entry. */
export function bakePreset(id: string, spec: ShowSpec, options: CompileOptions = {}): BakedEntry {
  const show = roundShow(compileShow(spec, options))
  const report = checkShow(show)
  const fixes = prepareFixes(show, report).map((p): BakedFix => {
    // The fixed show is rounded too, then checked in full on the rounded positions.
    const fixed = roundShow(p.fix.show)
    const baked: BakedFix = {key: p.key, change: p.fix.change, rechecked: p.fix.rechecked.slice(), show: serializeShow(fixed), report: serializeReport(checkShow(fixed))}
    if (p.fix.all) {
      baked.all = {...p.fix.all}
    }
    if (p.fix.followUps) {
      baked.followUps = p.fix.followUps
    }
    return baked
  })
  return {id, show: serializeShow(show), report: serializeReport(report), fixes}
}

export function serializeShow(show: CompiledShow): BakedShow {
  return {
    version: show.version,
    title: show.title,
    droneCount: show.droneCount,
    seed: show.seed,
    duration: show.duration,
    takeoffS: show.takeoffS,
    landingS: show.landingS,
    options: JSON.parse(JSON.stringify(show.options)),
    log: show.log.slice(),
    scenes: show.scenes.map((sc) => ({
      index: sc.index,
      spec: {...sc.spec},
      label: sc.label,
      activeCount: sc.activeCount,
      reserveCount: sc.reserveCount,
      spacingM: sc.spacingM,
      envelopeScale: sc.envelopeScale,
      center: {...sc.center},
    })),
    keyframes: show.keyframes.map(serializeKeyframe),
    segments: show.segments.map((seg) => ({...seg})),
  }
}

function serializeKeyframe(k: Keyframe): BakedKeyframe {
  const N = k.led.length
  const palette: number[][] = []
  const keys: string[] = []
  let color = ""
  for (let i = 0; i < N; i++) {
    const rgb = [k.colors[i * 3], k.colors[i * 3 + 1], k.colors[i * 3 + 2]]
    const key = rgb.join(",")
    let index = keys.indexOf(key)
    if (index < 0) {
      index = keys.length
      keys.push(key)
      palette.push(rgb)
    }
    color += index.toString(36)
  }
  let led = ""
  for (let i = 0; i < N; i++) {
    led += k.led[i] === 1 ? "1" : "0"
  }
  const mm: string[] = []
  for (let i = 0; i < k.positions.length; i++) {
    mm.push(String(Math.round(k.positions[i] * 1000)))
  }
  return {mm: mm.join(","), slotOf: k.slotOf ? Array.from(k.slotOf).join(",") : "", palette, color, led}
}

export function serializeReport(report: SafetyReport): BakedReport {
  const issues = report.issues.map((i) => ({...i, location: {...i.location}, drones: i.drones.slice()}))
  return {
    issues,
    closestPassM: finiteOrNull(report.closestPassM),
    closestPassTime: report.closestPassTime,
    closestPassLocation: {...report.closestPassLocation},
    segments: report.segments.map((seg: SegmentSafety) => ({
      closestM: finiteOrNull(seg.closestM),
      closestU: seg.closestU,
      closestLocation: {...seg.closestLocation},
      issues: seg.issues.map((issue) => {
        const index = report.issues.indexOf(issue)
        if (index < 0) {
          throw new Error("[Bake] a segment issue is missing from the report")
        }
        return index
      }),
    })),
    samples: report.samples,
    limits: {...report.limits},
  }
}

// ---------------------------------------------------------------- hydrate (runtime)

/** Rebuilds a baked entry: the show, its report and its prepared fixes. */
export function hydrateEntry(entry: BakedEntry): HydratedEntry {
  const show = hydrateShow(entry.show)
  return {
    show,
    report: hydrateReport(entry.report),
    fixes: entry.fixes.map((f) => {
      const fixed = hydrateShow(f.show)
      const fix: PreparedFix["fix"] = {show: fixed, report: hydrateReport(f.report), change: f.change, rechecked: f.rechecked.slice()}
      if (f.all) {
        fix.all = {...f.all}
      }
      if (f.followUps) {
        fix.followUps = f.followUps
      }
      return {key: f.key, fix}
    }),
  }
}

export function hydrateShow(b: BakedShow): CompiledShow {
  const N = b.droneCount
  const keyframes = b.keyframes.map((k) => hydrateKeyframe(k, N))
  const scenes: CompiledScene[] = b.scenes.map((sc, s) => {
    // Scene s's slots are a permutation of keyframe s + 1: drone i took slot slotOf[i].
    const k = keyframes[s + 1]
    const slots = new Float32Array(N * 3)
    const slotOf = k.slotOf as Int32Array
    for (let i = 0; i < N; i++) {
      const j = slotOf[i]
      slots[j * 3] = k.positions[i * 3]
      slots[j * 3 + 1] = k.positions[i * 3 + 1]
      slots[j * 3 + 2] = k.positions[i * 3 + 2]
    }
    return {...sc, spec: {...sc.spec}, center: {...sc.center}, slots}
  })
  return {
    version: b.version,
    title: b.title,
    droneCount: N,
    seed: b.seed,
    duration: b.duration,
    takeoffS: b.takeoffS,
    landingS: b.landingS,
    scenes,
    keyframes,
    segments: b.segments.map((seg) => ({...seg})),
    log: b.log.slice(),
    options: JSON.parse(JSON.stringify(b.options)),
  }
}

function hydrateKeyframe(k: BakedKeyframe, N: number): Keyframe {
  const positions = new Float32Array(N * 3)
  const mm = k.mm.split(",")
  for (let i = 0; i < N * 3; i++) {
    positions[i] = Number(mm[i]) / 1000
  }
  const colors = new Float32Array(N * 3)
  const led = new Float32Array(N)
  for (let i = 0; i < N; i++) {
    const rgb = k.palette[parseInt(k.color[i], 36)]
    colors[i * 3] = rgb[0]
    colors[i * 3 + 1] = rgb[1]
    colors[i * 3 + 2] = rgb[2]
    led[i] = k.led[i] === "1" ? 1 : 0
  }
  const out: Keyframe = {positions, colors, led}
  if (k.slotOf !== "") {
    out.slotOf = Int32Array.from(k.slotOf.split(","), Number)
  }
  return out
}

export function hydrateReport(b: BakedReport): SafetyReport {
  const issues = b.issues.map((i) => ({...i, location: {...i.location}, drones: i.drones.slice()}))
  return {
    issues,
    closestPassM: infinityIfNull(b.closestPassM),
    closestPassTime: b.closestPassTime,
    closestPassLocation: {...b.closestPassLocation},
    segments: b.segments.map((seg) => ({
      closestM: infinityIfNull(seg.closestM),
      closestU: seg.closestU,
      closestLocation: {...seg.closestLocation},
      issues: seg.issues.map((index) => issues[index]),
    })),
    samples: b.samples,
    limits: {...b.limits},
  }
}

// ---------------------------------------------------------------- helpers

function roundMm(a: Float32Array): Float32Array {
  const out = new Float32Array(a.length)
  for (let i = 0; i < a.length; i++) {
    out[i] = Math.round(a[i] * 1000) / 1000
  }
  return out
}

function finiteOrNull(x: number): number | null {
  return Number.isFinite(x) ? x : null
}

function infinityIfNull(x: number | null): number {
  return x === null ? Infinity : x
}
