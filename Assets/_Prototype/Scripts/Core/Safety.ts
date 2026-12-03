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

/**
 * The staged check yields after every sample: one sample of 300 drones takes
 * up to about 30 ms in the Lens preview (P4 review), so a chunk of several
 * samples alone broke the 50 ms frame limit.
 */
export const SAMPLES_PER_STAGE = 1

export type IssueType = "density" | "speed" | "bounds"
/**
 * respace:     a dense formation (the hold, or a move whose end is too dense).
 * respaceMove: a move whose ends are both well spaced but whose paths pass too
 *              close; Respace scales the formations at both ends (P4 review).
 * slowDown:    a transition faster than the speed limit.
 * Every issue the checker can raise has one of these, except bounds issues
 * and takeoff or landing speed issues, which cannot occur by construction
 * (the envelope clamp and the computed durations; the core property test
 * asserts both).
 */
export type FixKind = "respace" | "respaceMove" | "slowDown"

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
  /**
   * Scene the fix changes: the dense formation (respace), the scene end of the
   * move (respaceMove: the scene it forms, or the last scene for the landing)
   * or the scene the fast transition forms (slowDown); -1 without a fix.
   */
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

/**
 * Progress of a staged check, for a player that plays while the check runs
 * (decision after the P4 review). Segments are checked in show order.
 */
export interface CheckProgress {
  /** Segment `segment` is checked up to `u` (0..1): no limit is broken before it that was not reported. */
  checked(segment: number, u: number): void
  /** A limit is broken at `u` of segment `segment`; its issue may end up at a worse sample of the same segment. */
  violation(segment: number, u: number): void
  /** Segment `segment` is complete, with its result. */
  done(segment: number, result: SegmentSafety): void
}

/** checkShow, one stage per evaluated segment. */
export function* checkShowSteps(
  show: CompiledShow,
  limits: SafetyLimits = DEFAULT_SAFETY_LIMITS,
  previous?: SafetyReport,
  recheck?: readonly number[],
  progress?: CheckProgress,
): Steps<SafetyReport> {
  const N = show.droneCount
  const scratch = new Float32Array(N * 3)
  const fresh = !grids.has(limits.minSeparationM)
  const sep = gridFor(limits.minSeparationM)
  if (fresh) {
    // First use allocates the grid: its own stage (the Lens also warms it at start, see warmSafetyGrid).
    yield "check grid"
  }
  let samples = 0
  const segs: SegmentSafety[] = []
  for (let i = 0; i < show.segments.length; i++) {
    const reuse = previous && recheck && !recheck.includes(i) && previous.segments[i]
    if (reuse) {
      // Copies, so re-timing them below never changes the previous report.
      segs.push({...reuse, issues: reuse.issues.map((issue) => ({...issue}))})
      progress?.done(i, segs[i])
      continue
    }
    const r = yield* checkSegmentSteps(show, i, limits, sep, scratch, progress)
    samples += r.samples
    segs.push(r.result)
    progress?.done(i, r.result)
    yield checkLabel(i)
  }

  // Absolute times from the current timeline.
  const issues: SafetyIssue[] = []
  let closestPassM = Infinity
  let closestPassTime = 0
  let closestPassLocation: Vec3M = {x: 0, y: 0, z: 0}
  for (let i = 0; i < segs.length; i++) {
    const r = segs[i]
    const seg = show.segments[i]
    for (const issue of r.issues) {
      issue.time = seg.t0 + issue.u * (seg.t1 - seg.t0)
      issues.push(issue)
    }
    if (r.closestM < closestPassM) {
      closestPassM = r.closestM
      closestPassTime = seg.t0 + r.closestU * (seg.t1 - seg.t0)
      closestPassLocation = r.closestLocation
    }
  }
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
  if (issue.fix === null || issue.fix === "respaceMove") {
    // A crossing belongs to its own move (the landing and the move into the last scene share a scene end).
    return `${issue.type}/${issue.fix ?? "none"}/segment ${issue.segmentIndex}`
  }
  return `${issue.type}/${issue.fix}/scene ${issue.fixSceneIndex}`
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

/**
 * Allocates the separation grid ahead of time (about 0.5 MB), so the first
 * compose never pays for it inside a frame.
 */
export function warmSafetyGrid(minSeparationM: number = ShowLimits.minSeparationM): void {
  gridFor(minSeparationM)
}

/** Minimum distance between any two of the first `count` points (xyz), via the same spatial hash. */
export function minSeparation(positions: Float32Array, count: number, minSeparationM: number = ShowLimits.minSeparationM): number {
  return gridFor(minSeparationM).closest(positions, count)
}

/**
 * Stage labels of the check, one string per segment index, made once: the
 * staged check yields after every sample, so building the label each time
 * would allocate a string per sample (P4 frame pauses decision).
 */
const checkLabels: string[] = []
function checkLabel(index: number): string {
  let l = checkLabels[index]
  if (l === undefined) {
    l = `check segment ${index}`
    checkLabels[index] = l
  }
  return l
}

// ---------------------------------------------------------------- internals

function* checkSegmentSteps(
  show: CompiledShow,
  index: number,
  limits: SafetyLimits,
  grid: SeparationGrid,
  scratch: Float32Array,
  progress?: CheckProgress,
): Steps<{result: SegmentSafety; samples: number}> {
  const seg = show.segments[index]
  const N = show.droneCount
  const a = show.keyframes[seg.from].positions
  const b = show.keyframes[seg.to].positions
  const isMove = seg.from !== seg.to
  // Takeoff and landing are the only segments allowed below the altitude band.
  const groundAllowed = seg.kind === "takeoff" || seg.kind === "landing"
  // Sample positions: the middle of each of MOVE_SAMPLES equal steps of a move, or u = 0 for a hold.
  const sampleCount = isMove ? MOVE_SAMPLES : 1

  // The speed check needs only the two keyframes, so it runs before the sampling.
  const base = {segmentIndex: index, segmentKind: seg.kind, sceneIndex: seg.sceneIndex, time: 0}
  let speedIssue: SafetyIssue | null = null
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
      speedIssue = {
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
      }
      // Known before any sample: a player stops before the middle of this move until the check is done.
      progress?.violation(index, 0.5)
    }
  }
  // The closest pair and the worst bounds excess so far, as plain numbers: the sample loop
  // allocates nothing (no per-sample objects; P4 frame pauses decision).
  let cD = Infinity
  let cI = -1
  let cJ = -1
  let cU = 0
  let cX = 0
  let cY = 0
  let cZ = 0
  let wExcess = 0
  let wDrone = -1
  let wU = 0
  let wX = 0
  let wY = 0
  let wZ = 0
  const label = checkLabel(index)
  for (let n = 0; n < sampleCount; n++) {
    if (n > 0 && n % SAMPLES_PER_STAGE === 0) {
      yield label
    }
    const u = isMove ? (n + 0.5) / MOVE_SAMPLES : 0
    const e = isMove ? smoothstep(u) : 0
    for (let k = 0; k < N * 3; k++) {
      scratch[k] = a[k] + (b[k] - a[k]) * e
    }
    const d = grid.closest(scratch, N)
    let broken = d < limits.minSeparationM
    if (d < cD) {
      const pi = grid.lastI
      const pj = grid.lastJ
      cD = d
      cI = pi
      cJ = pj
      cU = u
      cX = (scratch[pi * 3] + scratch[pj * 3]) / 2
      cY = (scratch[pi * 3 + 1] + scratch[pj * 3 + 1]) / 2
      cZ = (scratch[pi * 3 + 2] + scratch[pj * 3 + 2]) / 2
    }
    for (let i = 0; i < N; i++) {
      const x = scratch[i * 3]
      const y = scratch[i * 3 + 1]
      const z = scratch[i * 3 + 2]
      let excess = Math.max(0, Math.abs(x) - limits.halfWidthM, Math.abs(z) - limits.halfDepthM, y - limits.altitudeMaxM)
      if (!groundAllowed) {
        excess = Math.max(excess, limits.altitudeMinM - y)
      }
      if (excess > wExcess + 1e-6) {
        wExcess = excess
        wDrone = i
        wU = u
        wX = x
        wY = y
        wZ = z
      }
      broken = broken || excess > 1e-6
    }
    if (broken) {
      progress?.violation(index, u)
    }
    progress?.checked(index, u)
  }

  const closest = {d: cD, i: cI, j: cJ, u: cU, mid: {x: cX, y: cY, z: cZ}}
  const worstBounds = {excess: wExcess, drone: wDrone, u: wU, at: {x: wX, y: wY, z: wZ}}
  const issues: SafetyIssue[] = []
  if (closest.d < limits.minSeparationM) {
    const dense = denseScene(show, index, limits)
    // Both ends well spaced: the paths pass too close, and Respace scales the move's scene ends.
    const fixScene = dense >= 0 ? dense : seg.to <= show.scenes.length ? seg.to - 1 : seg.from - 1
    issues.push({
      ...base,
      type: "density",
      u: closest.u,
      location: closest.mid,
      value: closest.d,
      limit: limits.minSeparationM,
      drones: [closest.i, closest.j],
      fix: dense >= 0 ? "respace" : "respaceMove",
      fixSceneIndex: fixScene,
    })
  }
  if (speedIssue) {
    issues.push(speedIssue)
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
    samples: sampleCount,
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

/**
 * One grid per minimum separation, allocated once (about 0.5 MB) and cleared
 * after every use. Heads store index + 1 so an empty cell is 0: the typed
 * array comes zeroed and needs no fill (a fill took about 40 ms in the Lens).
 */
const grids = new Map<number, SeparationGrid>()
function gridFor(minSeparationM: number): SeparationGrid {
  let g = grids.get(minSeparationM)
  if (!g) {
    g = new SeparationGrid(SeparationGrid.REACH_CELLS * minSeparationM, 512)
    grids.set(minSeparationM, g)
  }
  return g
}

/**
 * Uniform spatial hash stored as linked lists over a fixed grid that covers
 * the geofence with margin. Points outside are clamped to the border cells,
 * which can only add candidate pairs, never lose one. Each pair is tested once.
 *
 * Cells are twice the minimum separation and each point looks at its 27
 * neighbour cells, so every pair closer than 2 x minimum separation is found
 * (the same guarantee as 1 x cells with a reach of 2, at 27 cell lookups per
 * point instead of 125: a check sample took up to 54 ms in the Lens before).
 */
class SeparationGrid {
  /** Cell size in minimum separations: pairs closer than this many are always found. */
  static readonly REACH_CELLS = 2
  private static readonly REACH = 1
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
  /** The pair of the last closest() call (-1 when none was within reach): fields, so a call allocates nothing. */
  lastI = -1
  lastJ = -1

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
    this.head = new Int32Array(this.nx * this.ny * this.nz)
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

  /**
   * Distance of the closest pair among the first `count` points (Infinity if
   * none within REACH cells); the pair is left in lastI and lastJ.
   */
  closest(p: Float32Array, count: number): number {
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
        for (let j = this.head[c + this.offsets[o]] - 1; j >= 0; j = this.next[j]) {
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
      this.next[i] = this.head[c] - 1
      this.head[c] = i + 1
      this.touched[i] = c
    }
    for (let i = 0; i < count; i++) {
      this.head[this.touched[i]] = 0
    }
    // Pairs farther than REACH cells may be missed, so only report what the grid guarantees.
    const d = Math.sqrt(best)
    if (d < r * this.cell) {
      this.lastI = bi
      this.lastJ = bj
      return d
    }
    this.lastI = -1
    this.lastJ = -1
    return Infinity
  }
}

function clampInt(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v
}
