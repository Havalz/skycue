// Safety checker (spec v1, section 6).
//
// Core module: pure TypeScript, deterministic, no Lens APIs.
//
// Limits are configurable design defaults, not certification values: minimum
// separation 1.5 m, maximum speed 5 m/s, altitude 20 to 100 m outside takeoff
// and landing, geofence = venue + 10 m. The checker and the compiler's
// envelope clamp read the same altitude band (Core/Venue.ts), so formations
// are in bounds by construction and the bounds check is an assertion.
//
// Checks, per segment of the compiled show:
//   - Holds: minimum distance between any two drones, reserve included, at
//     the scene's keyframe, plus bounds.
//   - Moves (takeoff, transitions, landing): separation and bounds sampled at
//     24 steps (the midpoints of 24 equal slices, so no sample repeats a
//     keyframe); peak speed computed exactly as 1.5 * distance / duration per
//     drone, the same smoothstep factor the player uses.
// Separation uses a spatial hash with cell size = minSeparation. Neighbors are
// searched two cells out, so every pair closer than 2 x minSeparation is seen:
// that makes violations exact and the reported closest pass exact up to 3 m.
//
// Each segment keeps its result as a fraction of the segment, so a fix can
// recheck only the segments it changed and re-time the rest.

import {type CompiledShow, type SegmentKind, ShowLimits, type Steps, drain} from "./Compiler"
import {Motion, smoothstep} from "./Tokens"
import {type Vec3M, Venue} from "./Venue"

export interface SafetyLimits {
  minSeparationM: number
  maxSpeedMps: number
  altitudeMinM: number
  altitudeMaxM: number
  halfWidthM: number
  halfDepthM: number
}

export const DEFAULT_SAFETY_LIMITS: SafetyLimits = {
  minSeparationM: ShowLimits.minSeparationM,
  maxSpeedMps: ShowLimits.maxSpeedMps,
  altitudeMinM: Venue.altitudeMinM,
  altitudeMaxM: Venue.altitudeMaxM,
  halfWidthM: Venue.widthM / 2 + Venue.geofenceMarginM,
  halfDepthM: Venue.depthM / 2 + Venue.geofenceMarginM,
}

/** Samples per move (spec: 24 steps per transition). */
export const MOVE_SAMPLES = 24

export type IssueType = "density" | "speed" | "bounds"
export type FixKind = "respace" | "slowDown"

export interface SafetyIssue {
  type: IssueType
  segmentIndex: number
  segmentKind: SegmentKind
  /** Scene the segment forms or holds; -1 for landing. */
  sceneIndex: number
  /** Where in the segment the worst sample is, 0..1. */
  u: number
  /** Show time of the worst sample, seconds. */
  time: number
  /** Midpoint of the worst pair (density), of the fastest drone's path (speed), or the worst drone (bounds); meters. */
  location: Vec3M
  /** Closest distance (m), peak speed (m/s) or distance outside the envelope (m). */
  value: number
  limit: number
  drones: number[]
  /** The fix button for this issue, or null when no deterministic fix applies. */
  fix: FixKind | null
  /** Scene the fix changes: the dense formation (Respace) or the slow transition (Slow down); -1 without a fix. */
  fixSceneIndex: number
}

/** One segment's result, independent of absolute time. */
export interface SegmentSafety {
  /** Closest pass in this segment, meters (Infinity if no pair within 2 x minSeparation). */
  closestM: number
  closestU: number
  closestLocation: Vec3M
  issues: SafetyIssue[]
}

export interface SafetyReport {
  /** Every issue, in show-time order. */
  issues: SafetyIssue[]
  /** Closest pass over the whole show, meters. */
  closestPassM: number
  closestPassTime: number
  closestPassLocation: Vec3M
  segments: SegmentSafety[]
  /** Separation samples evaluated by this check (rechecks count only what they evaluated). */
  samples: number
  limits: SafetyLimits
}

/**
 * Checks a compiled show. With `previous` and `recheck`, only the listed
 * segments are evaluated again; the others keep their earlier result and are
 * re-timed against the current segments.
 */
export function checkShow(
  show: CompiledShow,
  limits: SafetyLimits = DEFAULT_SAFETY_LIMITS,
  previous?: SafetyReport,
  recheck?: readonly number[],
): SafetyReport {
  return drain(checkShowSteps(show, limits, previous, recheck))
}

/** checkShow, one stage per evaluated segment. */
export function* checkShowSteps(
  show: CompiledShow,
  limits: SafetyLimits = DEFAULT_SAFETY_LIMITS,
  previous?: SafetyReport,
  recheck?: readonly number[],
): Steps<SafetyReport> {
  const N = show.droneCount
  const scratch = new Float32Array(N * 3)
  const sep = gridFor(limits.minSeparationM)
  let samples = 0
  const segs: SegmentSafety[] = []
  for (let i = 0; i < show.segments.length; i++) {
    const reuse = previous && recheck && !recheck.includes(i) && previous.segments[i]
    if (reuse) {
      // Copies, so re-timing them below never changes the previous report.
      segs.push({...reuse, issues: reuse.issues.map((issue) => ({...issue}))})
      continue
    }
    const r = checkSegment(show, i, limits, sep, scratch)
    samples += r.samples
    segs.push(r.result)
    yield `check segment ${i}`
  }

  // Absolute times from the current timeline.
  const issues: SafetyIssue[] = []
  let closestPassM = Infinity
  let closestPassTime = 0
  let closestPassLocation: Vec3M = {x: 0, y: 0, z: 0}
  segs.forEach((r, i) => {
    const seg = show.segments[i]
    const at = (u: number) => seg.t0 + u * (seg.t1 - seg.t0)
    for (const issue of r.issues) {
      issue.time = at(issue.u)
      issues.push(issue)
    }
    if (r.closestM < closestPassM) {
      closestPassM = r.closestM
      closestPassTime = at(r.closestU)
      closestPassLocation = r.closestLocation
    }
  })
  issues.sort((a, b) => a.time - b.time || a.segmentIndex - b.segmentIndex)
  return {issues, closestPassM, closestPassTime, closestPassLocation, segments: segs, samples, limits}
}

/**
 * Issues with the same cause form one group: the same type and the same fix
 * target (or, without a fix, the same segment). The player stops once per
 * group and the card shows the group's worst issue; one fix clears the group.
 */
export interface IssueGroup {
  key: string
  issues: SafetyIssue[]
  /** Lowest distance (density, bounds: highest excess) or highest speed in the group. */
  worst: SafetyIssue
}

/** The group key of an issue (see IssueGroup). */
export function issueGroupKey(issue: SafetyIssue): string {
  return issue.fix !== null ? `${issue.type}/${issue.fix}/scene ${issue.fixSceneIndex}` : `${issue.type}/none/segment ${issue.segmentIndex}`
}

/** The report's issues grouped by cause, in order of each group's first issue. */
export function groupIssues(report: SafetyReport): IssueGroup[] {
  const groups = new Map<string, IssueGroup>()
  for (const issue of report.issues) {
    const key = issueGroupKey(issue)
    const g = groups.get(key)
    if (!g) {
      groups.set(key, {key, issues: [issue], worst: issue})
      continue
    }
    g.issues.push(issue)
    const worse = issue.type === "density" ? issue.value < g.worst.value : issue.value > g.worst.value
    if (worse) {
      g.worst = issue
    }
  }
  return Array.from(groups.values())
}

/** Minimum distance between any two of the first `count` points (xyz), via the same spatial hash. */
export function minSeparation(positions: Float32Array, count: number, minSeparationM: number = ShowLimits.minSeparationM): number {
  return gridFor(minSeparationM).closest(positions, count).d
}

// ---------------------------------------------------------------- internals

function checkSegment(
  show: CompiledShow,
  index: number,
  limits: SafetyLimits,
  grid: SeparationGrid,
  scratch: Float32Array,
): {result: SegmentSafety; samples: number} {
  const seg = show.segments[index]
  const N = show.droneCount
  const a = show.keyframes[seg.from].positions
  const b = show.keyframes[seg.to].positions
  const isMove = seg.from !== seg.to
  // Takeoff and landing are the only segments allowed below the altitude band.
  const groundAllowed = seg.kind === "takeoff" || seg.kind === "landing"
  const us = isMove ? Array.from({length: MOVE_SAMPLES}, (_, j) => (j + 0.5) / MOVE_SAMPLES) : [0]

  let closest = {d: Infinity, i: -1, j: -1, u: 0, mid: {x: 0, y: 0, z: 0}}
  let worstBounds = {excess: 0, drone: -1, u: 0, at: {x: 0, y: 0, z: 0}}
  for (const u of us) {
    const e = isMove ? smoothstep(u) : 0
    for (let k = 0; k < N * 3; k++) {
      scratch[k] = a[k] + (b[k] - a[k]) * e
    }
    const c = grid.closest(scratch, N)
    if (c.d < closest.d) {
      closest = {
        d: c.d,
        i: c.i,
        j: c.j,
        u,
        mid: {
          x: (scratch[c.i * 3] + scratch[c.j * 3]) / 2,
          y: (scratch[c.i * 3 + 1] + scratch[c.j * 3 + 1]) / 2,
          z: (scratch[c.i * 3 + 2] + scratch[c.j * 3 + 2]) / 2,
        },
      }
    }
    for (let i = 0; i < N; i++) {
      const x = scratch[i * 3]
      const y = scratch[i * 3 + 1]
      const z = scratch[i * 3 + 2]
      let excess = Math.max(0, Math.abs(x) - limits.halfWidthM, Math.abs(z) - limits.halfDepthM, y - limits.altitudeMaxM)
      if (!groundAllowed) {
        excess = Math.max(excess, limits.altitudeMinM - y)
      }
      if (excess > worstBounds.excess + 1e-6) {
        worstBounds = {excess, drone: i, u, at: {x, y, z}}
      }
    }
  }

  const issues: SafetyIssue[] = []
  const base = {segmentIndex: index, segmentKind: seg.kind, sceneIndex: seg.sceneIndex, time: 0}
  if (closest.d < limits.minSeparationM) {
    const fixScene = denseScene(show, index, limits)
    issues.push({
      ...base,
      type: "density",
      u: closest.u,
      location: closest.mid,
      value: closest.d,
      limit: limits.minSeparationM,
      drones: [closest.i, closest.j],
      fix: fixScene >= 0 ? "respace" : null,
      fixSceneIndex: fixScene,
    })
  }
  if (isMove) {
    // Exact peak speed per drone: smoothstep peaks at the middle of the move.
    const T = seg.t1 - seg.t0
    let fastest = -1
    let dMax = 0
    for (let i = 0; i < N; i++) {
      const d = Math.hypot(b[i * 3] - a[i * 3], b[i * 3 + 1] - a[i * 3 + 1], b[i * 3 + 2] - a[i * 3 + 2])
      if (d > dMax) {
        dMax = d
        fastest = i
      }
    }
    const peak = (Motion.smoothstepPeakSpeedFactor * dMax) / T
    if (peak > limits.maxSpeedMps + 1e-9) {
      const f = fastest
      issues.push({
        ...base,
        type: "speed",
        u: 0.5,
        location: {x: (a[f * 3] + b[f * 3]) / 2, y: (a[f * 3 + 1] + b[f * 3 + 1]) / 2, z: (a[f * 3 + 2] + b[f * 3 + 2]) / 2},
        value: peak,
        limit: limits.maxSpeedMps,
        drones: [f],
        // Takeoff and landing are computed safe; only authored transitions get the button.
        fix: seg.kind === "transition" ? "slowDown" : null,
        fixSceneIndex: seg.kind === "transition" ? seg.sceneIndex : -1,
      })
    }
  }
  if (worstBounds.drone >= 0) {
    issues.push({
      ...base,
      type: "bounds",
      u: worstBounds.u,
      location: worstBounds.at,
      value: worstBounds.excess,
      limit: 0,
      drones: [worstBounds.drone],
      fix: null,
      fixSceneIndex: -1,
    })
  }
  return {
    result: {closestM: closest.d, closestU: closest.u, closestLocation: closest.mid, issues},
    samples: us.length,
  }
}

/**
 * The scene whose formation causes a density issue in this segment: the
 * held scene, or the end of a move whose own keyframe is too dense (then its
 * start). -1 when both ends are well spaced, i.e. the paths themselves cross.
 */
function denseScene(show: CompiledShow, index: number, limits: SafetyLimits): number {
  const seg = show.segments[index]
  if (seg.kind === "hold") {
    return seg.sceneIndex
  }
  const N = show.droneCount
  const S = show.scenes.length
  // Keyframe k (1..S) is scene k - 1; 0 and S + 1 are the pad.
  for (const k of [seg.to, seg.from]) {
    if (k >= 1 && k <= S && minSeparation(show.keyframes[k].positions, N, limits.minSeparationM) < limits.minSeparationM) {
      return k - 1
    }
  }
  return -1
}

/** One grid per cell size, allocated once (about 4 MB) and cleared after every use. */
const grids = new Map<number, SeparationGrid>()
function gridFor(cell: number): SeparationGrid {
  let g = grids.get(cell)
  if (!g) {
    g = new SeparationGrid(cell, 512)
    grids.set(cell, g)
  }
  return g
}

/**
 * Uniform spatial hash, cell size = minimum separation, stored as linked
 * lists over a fixed grid that covers the geofence with margin. Points outside
 * are clamped to the border cells, which can only add candidate pairs, never
 * lose one. Each pair is tested once.
 */
class SeparationGrid {
  private static readonly REACH = 2
  private readonly cell: number
  private readonly nx: number
  private readonly ny: number
  private readonly nz: number
  private readonly ox: number
  private readonly oy: number
  private readonly oz: number
  private readonly head: Int32Array
  private next: Int32Array
  private touched: Int32Array
  private readonly offsets: Int32Array

  constructor(cell: number, capacity: number) {
    this.cell = cell
    const r = SeparationGrid.REACH
    // Domain: geofence + 15 m sideways, -5 to 140 m up, cells plus a reach border.
    const halfX = Venue.widthM / 2 + Venue.geofenceMarginM + 15
    const halfZ = Venue.depthM / 2 + Venue.geofenceMarginM + 15
    this.ox = -halfX
    this.oy = -5
    this.oz = -halfZ
    this.nx = Math.ceil((2 * halfX) / cell) + 2 * r + 1
    this.ny = Math.ceil(145 / cell) + 2 * r + 1
    this.nz = Math.ceil((2 * halfZ) / cell) + 2 * r + 1
    this.head = new Int32Array(this.nx * this.ny * this.nz).fill(-1)
    this.next = new Int32Array(capacity)
    this.touched = new Int32Array(capacity)
    const offs: number[] = []
    for (let dx = -r; dx <= r; dx++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dz = -r; dz <= r; dz++) {
          offs.push((dx * this.ny + dy) * this.nz + dz)
        }
      }
    }
    this.offsets = Int32Array.from(offs)
  }

  /** Closest pair among the first `count` points. d = Infinity if none within REACH cells. */
  closest(p: Float32Array, count: number): {d: number; i: number; j: number} {
    if (this.next.length < count) {
      this.next = new Int32Array(count)
      this.touched = new Int32Array(count)
    }
    const r = SeparationGrid.REACH
    const inv = 1 / this.cell
    let best = Infinity
    let bi = -1
    let bj = -1
    for (let i = 0; i < count; i++) {
      const x = p[i * 3]
      const y = p[i * 3 + 1]
      const z = p[i * 3 + 2]
      const cx = clampInt(Math.floor((x - this.ox) * inv) + r, r, this.nx - 1 - r)
      const cy = clampInt(Math.floor((y - this.oy) * inv) + r, r, this.ny - 1 - r)
      const cz = clampInt(Math.floor((z - this.oz) * inv) + r, r, this.nz - 1 - r)
      const c = (cx * this.ny + cy) * this.nz + cz
      for (let o = 0; o < this.offsets.length; o++) {
        for (let j = this.head[c + this.offsets[o]]; j >= 0; j = this.next[j]) {
          const dx = p[j * 3] - x
          const dy = p[j * 3 + 1] - y
          const dz = p[j * 3 + 2] - z
          const d2 = dx * dx + dy * dy + dz * dz
          if (d2 < best) {
            best = d2
            bi = j
            bj = i
          }
        }
      }
      this.next[i] = this.head[c]
      this.head[c] = i
      this.touched[i] = c
    }
    for (let i = 0; i < count; i++) {
      this.head[this.touched[i]] = -1
    }
    // Pairs farther than REACH cells may be missed, so only report what the grid guarantees.
    const d = Math.sqrt(best)
    return d < r * this.cell ? {d, i: bi, j: bj} : {d: Infinity, i: -1, j: -1}
  }
}

function clampInt(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v
}
