// Deterministic safety fixes (spec v1, section 6).
//
// Core module: pure TypeScript, no Lens APIs.
//
//   Respace:   scale the dense formation about its center by the needed
//              factor plus 5 %, within bounds (the authoring size limit and
//              the flight envelope). If the bounds stop it, turn active
//              drones off evenly (they move to the reserve layer, LEDs off)
//              until the spacing passes.
//   Slow down: set the transition to ceil(1.5 * maxDistance / maxSpeed + 0.5).
//
// After a fix only the affected parts are recompiled (Compiler.recompileScene
// or Compiler.retimeTransition) and only the affected segments are checked
// again (Safety.checkShow with `recheck`).
//
// Fixes are prepared ahead of playback (prepareFixes): baked for the presets
// (tools/bake-presets.ts) and computed during Composing for AI shows, one
// stage per frame. Pressing the fix button only swaps in the prepared result.

import {
  type CompiledShow,
  type Steps,
  clampedSizeM,
  drain,
  recompileSceneSteps,
  retimeTransition,
  safeDurationS,
} from "./Compiler"
import {
  DEFAULT_SAFETY_LIMITS,
  type SafetyIssue,
  type SafetyLimits,
  type SafetyReport,
  checkShowSteps,
  groupIssues,
  minSeparation,
} from "./Safety"
import {Copy} from "./Tokens"
import {buildFormation} from "./Shapes"
import {type SceneSpec, ShowSpecLimits} from "./ShowSpec"

/** Respace adds this margin to the needed scale factor. */
export const RESPACE_MARGIN = 0.05

export interface FixResult {
  show: CompiledShow
  report: SafetyReport
  /** One line describing what changed (also appended to show.log). */
  change: string
  /** Segments that were checked again. */
  rechecked: number[]
}

/** Applies the fix for an issue. Returns null when the issue has no deterministic fix. */
export function applyFix(
  show: CompiledShow,
  report: SafetyReport,
  issue: SafetyIssue,
  limits: SafetyLimits = DEFAULT_SAFETY_LIMITS,
): FixResult | null {
  return drain(applyFixSteps(show, report, issue, limits))
}

/** applyFix, one stage per recompile or rechecked segment. */
export function* applyFixSteps(
  show: CompiledShow,
  report: SafetyReport,
  issue: SafetyIssue,
  limits: SafetyLimits = DEFAULT_SAFETY_LIMITS,
): Steps<FixResult | null> {
  if (issue.fix === "respace" && issue.fixSceneIndex >= 0) {
    return yield* respaceSteps(show, report, issue.fixSceneIndex, limits)
  }
  if (issue.fix === "slowDown" && issue.fixSceneIndex >= 0) {
    return yield* slowDownSteps(show, report, issue.fixSceneIndex, limits)
  }
  return null
}

/**
 * The Fixed card's result and its cost (spec section 3): after Respace the
 * show's closest pass and how many of the scene's drones stay lit, after Slow
 * down the move's new peak speed and how much longer the show got.
 */
export function fixedCardCopy(before: CompiledShow, issue: SafetyIssue, fix: FixResult): string {
  if (issue.fix === "slowDown") {
    const seg = fix.show.segments[issue.segmentIndex]
    return Copy.slowedDown(seg.peakSpeedMps, fix.show.duration - before.duration)
  }
  const s = issue.fixSceneIndex
  return Copy.respaced(fix.report.closestPassM, fix.show.scenes[s].activeCount, before.scenes[s].activeCount)
}

/** A fix prepared for one issue group (Safety.groupIssues), keyed by the group key. */
export interface PreparedFix {
  key: string
  fix: FixResult
}

/** Prepares the fix for every issue group that has one, applied to the group's worst issue. */
export function prepareFixes(show: CompiledShow, report: SafetyReport, limits: SafetyLimits = DEFAULT_SAFETY_LIMITS): PreparedFix[] {
  return drain(prepareFixesSteps(show, report, limits))
}

/** prepareFixes, one stage per step of each fix. */
export function* prepareFixesSteps(
  show: CompiledShow,
  report: SafetyReport,
  limits: SafetyLimits = DEFAULT_SAFETY_LIMITS,
): Steps<PreparedFix[]> {
  const out: PreparedFix[] = []
  for (const group of groupIssues(report)) {
    if (group.worst.fix === null) {
      continue
    }
    const fix = yield* applyFixSteps(show, report, group.worst, limits)
    if (fix) {
      out.push({key: group.key, fix})
    }
  }
  return out
}

/** Most Respace rounds: a first scale, then follow-ups for moves that still dip. */
export const RESPACE_MAX_ROUNDS = 4

/**
 * Respace scene `s`. A formation spaced just above the minimum can still dip
 * below it while drones converge on it (straight synchronized paths only
 * guarantee about 1 / sqrt(2) of the endpoint spacing), so after scaling, any
 * move into or out of the scene that is still too dense drives another round,
 * scaled by that move's needed factor plus 5 %, until it passes or the bounds
 * stop it.
 */
export function respace(show: CompiledShow, report: SafetyReport, s: number, limits: SafetyLimits = DEFAULT_SAFETY_LIMITS): FixResult {
  return drain(respaceSteps(show, report, s, limits))
}

/** respace, one stage per recompile step and rechecked segment. */
export function* respaceSteps(
  show: CompiledShow,
  report: SafetyReport,
  s: number,
  limits: SafetyLimits = DEFAULT_SAFETY_LIMITS,
): Steps<FixResult> {
  const scene = show.scenes[s]
  const minSep = limits.minSeparationM
  const formationBefore = minSeparation(scene.slots, scene.activeCount, minSep)
  const first = show.segments.findIndex((g) => g.to === s + 1)
  const rechecked = show.segments.map((_, i) => i).filter((i) => i >= first)

  let next: SceneSpec = scene.spec
  let drones = scene.activeCount
  let targetSep = minSep
  let d = Math.min(formationBefore, worstTouching(show, report, s))
  let result: {show: CompiledShow; report: SafetyReport} = {show, report}
  let bounded = false
  let wantedLast = next.sizeM
  let rounds = 0
  for (; rounds < RESPACE_MAX_ROUNDS; rounds++) {
    const factor = (minSep / Math.max(d, 1e-3)) * (1 + RESPACE_MARGIN)
    if (rounds > 0) {
      // A move still dips: ask the formation itself for proportionally more room.
      targetSep *= factor
    }
    wantedLast = next.sizeM * factor
    const sizeM = clampedSizeM(show, s, {...next, sizeM: Math.min(wantedLast, ShowSpecLimits.sizeM.max)})
    next = {...next, sizeM}
    bounded = sizeM < wantedLast - 1e-6
    if (bounded && formationSeparation(show, s, next, drones) < targetSep) {
      // Bounds stop the scale: turn drones off evenly until the spacing passes.
      drones = largestSpacedCount(show, s, next, drones, targetSep)
      next = {...next, drones}
      yield "respace count"
    }
    const fixed = yield* recompileSceneSteps(show, s, next, "")
    // The formation and every assignment after it changed: recheck from the move into scene s.
    result = {show: fixed, report: yield* checkShowSteps(fixed, limits, report, rechecked)}
    const left = worstTouching(fixed, result.report, s)
    if (left >= minSep) {
      break
    }
    d = left
  }

  let detail = `${round1(scene.spec.sizeM)} m -> ${round1(next.sizeM)} m`
  if (bounded) {
    detail += ` (bounds stop it; ${round1(wantedLast)} m wanted)`
  }
  if (drones !== scene.activeCount) {
    detail += `, lit drones ${scene.activeCount} -> ${drones}`
  }
  const change =
    `Respace scene ${s + 1} (${scene.label}): ${detail}; formation closest ${round2(formationBefore)} m before` +
    (rounds > 0 ? `, ${rounds + 1} rounds` : "")
  const finalShow = {...result.show, log: [...show.log, change]}
  return {show: finalShow, report: result.report, change, rechecked}
}

/** Slow down the transition into scene `s`. */
export function slowDown(show: CompiledShow, report: SafetyReport, s: number, limits: SafetyLimits = DEFAULT_SAFETY_LIMITS): FixResult {
  return drain(slowDownSteps(show, report, s, limits))
}

/** slowDown as a staged computation (a single recheck). */
export function* slowDownSteps(
  show: CompiledShow,
  report: SafetyReport,
  s: number,
  limits: SafetyLimits = DEFAULT_SAFETY_LIMITS,
): Steps<FixResult> {
  const index = show.segments.findIndex((g) => g.kind === "transition" && g.sceneIndex === s)
  const seg = show.segments[index]
  const before = seg.t1 - seg.t0
  const T = safeDurationS(seg.maxDistanceM, limits.maxSpeedMps)
  const change =
    `Slow down transition into scene ${s + 1} (${show.scenes[s].label}): ${round1(before)} s -> ${T} s ` +
    `(${round1(seg.maxDistanceM)} m, peak ${round1(seg.peakSpeedMps)} -> ${round1((1.5 * seg.maxDistanceM) / T)} m/s)`
  const fixed = retimeTransition(show, s, T, change)
  // Positions are unchanged, so only this segment's speed changes; the rest are re-timed.
  return {show: fixed, report: yield* checkShowSteps(fixed, limits, report, [index]), change, rechecked: [index]}
}

// ---------------------------------------------------------------- internals

/** Worst density value in the hold of scene `s` and the moves into and out of it (Infinity if none). */
function worstTouching(show: CompiledShow, report: SafetyReport, s: number): number {
  let worst = Infinity
  for (const issue of report.issues) {
    const g = show.segments[issue.segmentIndex]
    if (issue.type === "density" && (g.to === s + 1 || g.from === s + 1)) {
      worst = Math.min(worst, issue.value)
    }
  }
  return worst
}

/** Closest pair in scene `s`'s formation for a spec and drone count, built exactly as the compiler would. */
function formationSeparation(show: CompiledShow, s: number, spec: SceneSpec, drones: number): number {
  const f = buildFormation({
    shape: spec.shape,
    sizeM: spec.sizeM,
    text: spec.text,
    spacingM: show.options.spacingM,
    minSeparationM: show.options.minSeparationM,
    maxPoints: show.droneCount,
    forcedCount: drones,
    seed: show.options.seed,
  })
  const flat = new Float32Array(f.points.length * 3)
  f.points.forEach((p, i) => {
    flat[i * 3] = p.x
    flat[i * 3 + 1] = p.y
    flat[i * 3 + 2] = p.z
  })
  return minSeparation(flat, f.points.length, show.options.minSeparationM)
}

/**
 * Largest drone count <= `upper` whose evenly spread formation keeps the
 * minimum separation. Binary search, then a downward walk in case the
 * separation is not monotonic in the count.
 */
function largestSpacedCount(show: CompiledShow, s: number, spec: SceneSpec, upper: number, minSep: number): number {
  let lo = 1
  let hi = upper
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1
    if (formationSeparation(show, s, spec, mid) >= minSep) {
      lo = mid
    } else {
      hi = mid - 1
    }
  }
  let n = lo
  while (n > 1 && formationSeparation(show, s, spec, n) < minSep) {
    n--
  }
  return n
}

function round1(x: number): number {
  return Math.round(x * 10) / 10
}

function round2(x: number): number {
  return Math.round(x * 100) / 100
}
