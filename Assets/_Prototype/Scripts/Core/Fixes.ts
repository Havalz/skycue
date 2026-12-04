// Deterministic safety fixes (spec v1, section 6).
//
// Core module: pure TypeScript, no Lens APIs.
//
//   Respace:   scale the dense formation about its center by the needed
//              factor plus 5 %, within bounds (the authoring size limit and
//              the flight envelope). If the bounds stop it, turn active
//              drones off evenly (they move to the reserve layer, LEDs off)
//              until the spacing passes.
//   Respace (move): when a move's paths pass too close although both ends
//              are well spaced, scale the formations at both ends of the move
//              (only the scene end for takeoff and landing; the pad is fixed)
//              by the needed factor plus 5 %, within bounds, keeping each
//              scene's drone count, then check again (P4 review). When the
//              bounds stop it, turn drones off evenly on both ends until the
//              move passes; undone if that does not clear it (P4 review
//              decision).
//   Slow down: set the transition to ceil(1.5 * maxDistance / maxSpeed + 0.5).
//   Fix all:   when a show has more than one issue group, one button applies
//              the matching fix to every group (Respace first, then Slow
//              down, since a larger formation can lengthen a move), checks
//              the whole show again, and repeats until the show is safe or a
//              round makes no progress (P4 review).
//   A single group's fix keeps fixing what it causes with the same loop
//              (applyFixLoopSteps): its own fix is round 1, then Fix all
//              rounds while issues are left (decision after the P4 review).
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
  recompileScenesSteps,
  retimeTransition,
  safeDurationS,
} from "./Compiler"
import {
  DEFAULT_SAFETY_LIMITS,
  type FixKind,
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
  /** Set by Fix all: the issue groups it started from, the rounds it ran. */
  all?: {groups: number; rounds: number}
  /** Set by a single group's fix when the Fix all loop then fixed what it caused: the extra fixes applied. */
  followUps?: number
}

/** The prepared-fix key of Fix all (a show with more than one issue group). */
export const FIX_ALL_KEY = "all"

/** Most Fix all rounds (each: every group's fix, then a full check). */
export const FIX_ALL_MAX_ROUNDS = 4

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
  if (issue.fix === "respaceMove") {
    return yield* respaceMoveSteps(show, report, issue.segmentIndex, limits)
  }
  return null
}

/** The fix button for a report: Fix all when there is more than one issue group, else the group's own fix. */
export function fixButtonFor(report: SafetyReport): {all: boolean; groups: number; fix: FixKind | null} {
  const groups = groupIssues(report)
  return {all: groups.length > 1, groups: groups.length, fix: groups.length > 0 ? groups[0].worst.fix : null}
}

/**
 * The Fixed card's result and its cost (spec section 3): after Respace the
 * show's closest pass and how many of the scene's drones stay lit, after Slow
 * down the move's new peak speed and how much longer the show got.
 */
export function fixedCardCopy(before: CompiledShow, issue: SafetyIssue, fix: FixResult): string {
  const {lit, litBefore} = litCost(before, fix.show)
  if (fix.all || fix.followUps) {
    // The total cost: time added or saved, and the scene that lost the most lit drones.
    return Copy.fixedAll(fix.report.closestPassM, fix.show.duration - before.duration, lit, litBefore, DEFAULT_SAFETY_LIMITS.minSeparationM)
  }
  if (issue.fix === "slowDown") {
    const seg = fix.show.segments[issue.segmentIndex]
    return Copy.slowedDown(seg.peakSpeedMps, fix.show.duration - before.duration, DEFAULT_SAFETY_LIMITS.maxSpeedMps)
  }
  if (litBefore === 0) {
    // No scene lost drones: report the fixed scene's own count (the "lit" part is then left out).
    const s = issue.fixSceneIndex
    return Copy.respaced(fix.report.closestPassM, fix.show.scenes[s].activeCount, before.scenes[s].activeCount, DEFAULT_SAFETY_LIMITS.minSeparationM)
  }
  // Respace (a hold, or both ends of a move): the scene that lost the most lit drones.
  return Copy.respaced(fix.report.closestPassM, lit, litBefore, DEFAULT_SAFETY_LIMITS.minSeparationM)
}

/**
 * The card after a fix: "Fixed" (in `safe`) with the result and its cost when
 * the show has zero issues, otherwise "Partly fixed" (in `warn`) with how many
 * issues are left and the worst one's value (decision after the P4 review).
 * `worst` is the issue the ring stays on when some are left.
 */
export function cardAfterFix(
  before: CompiledShow,
  issue: SafetyIssue,
  fix: FixResult,
): {partial: boolean; headline: string; detail: string; worst: SafetyIssue | null} {
  const worst = worstIssue(fix.report)
  if (worst) {
    return {
      partial: true,
      headline: Copy.partlyFixedHeadline,
      detail: Copy.partlyFixed(fix.report.issues.length, Copy.issueValue(worst.type, worst.value, worst.limit)),
      worst,
    }
  }
  return {partial: false, headline: Copy.fixedHeadline, detail: fixedCardCopy(before, issue, fix), worst: null}
}

/** The issue furthest over its limit (relative excess; bounds issues first), or null for a safe report. */
export function worstIssue(report: SafetyReport): SafetyIssue | null {
  let worst: SafetyIssue | null = null
  let worstOver = -Infinity
  for (const i of report.issues) {
    const over = excessOf(i)
    if (over > worstOver) {
      worst = i
      worstOver = over
    }
  }
  return worst
}

/** The scene that lost the largest share of its lit drones: its count after and before (0 and 0 if none lost any). */
function litCost(before: CompiledShow, after: CompiledShow): {lit: number; litBefore: number} {
  let lit = 0
  let litBefore = 0
  before.scenes.forEach((sc, s) => {
    const now = after.scenes[s].activeCount
    if (now < sc.activeCount && (litBefore === 0 || now / sc.activeCount < lit / litBefore)) {
      lit = now
      litBefore = sc.activeCount
    }
  })
  return {lit, litBefore}
}

/** A fix prepared for one issue group (Safety.groupIssues), keyed by the group key. */
export interface PreparedFix {
  key: string
  fix: FixResult
}

/**
 * Prepares what the card's one button will do: with one issue group, that
 * group's fix (applied to its worst issue, then the Fix all loop for whatever
 * it caused: applyFixLoopSteps), keyed by the group key; with more than one,
 * Fix all, keyed FIX_ALL_KEY. Either way the button ends safe or Partly fixed.
 */
export function prepareFixes(show: CompiledShow, report: SafetyReport, limits: SafetyLimits = DEFAULT_SAFETY_LIMITS): PreparedFix[] {
  return drain(prepareFixesSteps(show, report, limits))
}

/** prepareFixes, one stage per step of each fix. */
export function* prepareFixesSteps(
  show: CompiledShow,
  report: SafetyReport,
  limits: SafetyLimits = DEFAULT_SAFETY_LIMITS,
): Steps<PreparedFix[]> {
  const groups = groupIssues(report)
  if (groups.length > 1) {
    return [{key: FIX_ALL_KEY, fix: yield* fixAllSteps(show, report, limits)}]
  }
  const out: PreparedFix[] = []
  for (const group of groups) {
    if (group.worst.fix === null) {
      continue
    }
    // The group's fix, then the Fix all loop for anything it caused.
    const fix = yield* applyFixLoopSteps(show, report, group.worst, limits)
    if (fix) {
      out.push({key: group.key, fix})
    }
  }
  return out
}

/** Fix all, in one go (tests, bake). */
export function fixAll(show: CompiledShow, report: SafetyReport, limits: SafetyLimits = DEFAULT_SAFETY_LIMITS): FixResult {
  return drain(fixAllSteps(show, report, limits))
}

/**
 * Fix all: each round applies the matching fix to every issue group of the
 * current report (Respace and the move Respace first, then Slow down), then
 * checks the whole show again. It repeats until the show is safe or a round
 * makes no progress (fewer issues, or the same number with less total excess
 * over the limits), and returns the best show it reached. Issues it could not
 * clear stay in the returned report.
 */
export function* fixAllSteps(show: CompiledShow, report: SafetyReport, limits: SafetyLimits = DEFAULT_SAFETY_LIMITS): Steps<FixResult> {
  const startGroups = groupIssues(report).length
  const loop = yield* fixRoundsSteps({show, report}, 0, limits)
  const left = loop.best.report.issues.length
  const change =
    `Fix all: ${startGroups} issue groups, ${loop.rounds} round${loop.rounds === 1 ? "" : "s"}, ` +
    `${left === 0 ? "safe" : `${left} issues left (no fix made progress)`}` +
    (loop.changes.length ? ` | ${loop.changes.join(" | ")}` : "")
  const finalShow = {...loop.best.show, log: [...show.log, change]}
  return {
    show: finalShow,
    report: loop.best.report,
    change,
    rechecked: show.segments.map((_, i) => i),
    all: {groups: startGroups, rounds: loop.rounds},
  }
}

/**
 * One issue group's fix, then the Fix all loop for whatever it caused
 * (decision after the P4 review): the group's own fix is round 1, and while
 * issues are left (a larger formation can make a move too fast, a respaced
 * move can crowd the next one), further Fix all rounds run, up to
 * FIX_ALL_MAX_ROUNDS in total, keeping the best result. So every fix button
 * ends either safe or in "Partly fixed". The group's own fix is always kept,
 * even when the follow-up rounds make no progress (the press is never a
 * no-op). `followUps` counts the extra fixes applied after it.
 */
export function* applyFixLoopSteps(
  show: CompiledShow,
  report: SafetyReport,
  issue: SafetyIssue,
  limits: SafetyLimits = DEFAULT_SAFETY_LIMITS,
): Steps<FixResult | null> {
  const first = yield* applyFixSteps(show, report, issue, limits)
  if (!first || first.report.issues.length === 0) {
    // Safe after the group's own fix (its recheck covers every segment the fix changed).
    return first
  }
  const loop = yield* fixRoundsSteps({show: first.show, report: first.report}, 1, limits)
  if (loop.changes.length === 0) {
    // Nothing more helped: the group's own fix stands, with the full check's report.
    return {...first, report: loop.best.report}
  }
  const left = loop.best.report.issues.length
  const change =
    `${first.change} | then Fix all on what it caused: ${loop.rounds} round${loop.rounds === 1 ? "" : "s"} in total, ` +
    `${left === 0 ? "safe" : `${left} issues left (no fix made progress)`} | ${loop.changes.join(" | ")}`
  // first.show.log already ends with first.change; replace that line with the whole story.
  const finalShow = {...loop.best.show, log: [...show.log, change]}
  return {
    show: finalShow,
    report: loop.best.report,
    change,
    rechecked: show.segments.map((_, i) => i),
    followUps: loop.changes.length,
  }
}

/**
 * The Fix all loop: each round applies the matching fix to every issue group
 * of the current report (Respace and the move Respace first, then Slow down),
 * then checks the whole show again. It repeats until the show is safe, a round
 * makes no progress, or FIX_ALL_MAX_ROUNDS rounds ran (counting `roundsBefore`),
 * and returns the best show it reached and the changes that led there.
 */
function* fixRoundsSteps(
  start: {show: CompiledShow; report: SafetyReport},
  roundsBefore: number,
  limits: SafetyLimits,
): Steps<{best: {show: CompiledShow; report: SafetyReport}; changes: string[]; rounds: number}> {
  let cur = start
  let best = cur
  const changes: string[] = []
  let rounds = roundsBefore
  while (cur.report.issues.length > 0 && rounds < FIX_ALL_MAX_ROUNDS) {
    rounds++
    const done = new Set<string>()
    const roundChanges: string[] = []
    for (const phase of [["respace", "respaceMove"], ["slowDown"]]) {
      for (;;) {
        const g = groupIssues(cur.report).find((x) => !done.has(x.key) && x.worst.fix !== null && phase.includes(x.worst.fix))
        if (!g) {
          break
        }
        done.add(g.key)
        const r = yield* applyFixSteps(cur.show, cur.report, g.worst, limits)
        if (r) {
          cur = {show: r.show, report: r.report}
          roundChanges.push(r.change)
        }
      }
    }
    // Every fix rechecked what it changed; the round ends with a full check of the whole show.
    cur = {show: cur.show, report: yield* checkShowSteps(cur.show, limits)}
    if (!(score(cur.report) < score(best.report))) {
      break
    }
    best = cur
    changes.push(...roundChanges)
  }
  return {best, changes, rounds}
}

/** Lower is better: the issue count first, then the total excess over the limits (each below 1). */
function score(report: SafetyReport): number {
  let excess = 0
  for (const i of report.issues) {
    excess += Math.max(0, Math.min(excessOf(i), 1))
  }
  return report.issues.length + excess / (report.issues.length + 1)
}

/** How far an issue is over its limit, relative: density and speed in 0..1, bounds 1. */
function excessOf(i: SafetyIssue): number {
  return i.type === "density" ? (i.limit - i.value) / i.limit : i.type === "speed" ? (i.value - i.limit) / i.value : 1
}

/** Most Respace rounds: a first scale, then follow-ups for moves that still dip. */
export const RESPACE_MAX_ROUNDS = 4

/** Most rounds of the move Respace turning drones off after the scale stopped short. */
export const RESPACE_THIN_MAX_ROUNDS = 6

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
      drones = yield* largestSpacedCountSteps(show, s, next, drones, targetSep)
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

/** Respace a move whose ends are well spaced but whose paths pass too close (segment `seg`). */
export function respaceMove(show: CompiledShow, report: SafetyReport, seg: number, limits: SafetyLimits = DEFAULT_SAFETY_LIMITS): FixResult {
  return drain(respaceMoveSteps(show, report, seg, limits))
}

/**
 * respaceMove, one stage per recompile step and rechecked segment. Scaling
 * both end formations about their common center by f scales every distance
 * along the synchronized straight paths by f (and keeps the optimal
 * assignment), so the needed factor is minSeparation / closest. Each scene
 * is rebuilt as an exact scaled copy (size and outline spacing scale
 * together), so it keeps its drones and its layout.
 * Reserve drones and the pad do not scale, so a move that still dips gets
 * further rounds, up to RESPACE_MAX_ROUNDS, until the bounds stop it.
 */
export function* respaceMoveSteps(
  show: CompiledShow,
  report: SafetyReport,
  segIndex: number,
  limits: SafetyLimits = DEFAULT_SAFETY_LIMITS,
): Steps<FixResult> {
  const minSep = limits.minSeparationM
  const seg = show.segments[segIndex]
  const S = show.scenes.length
  // Keyframe k (1..S) is scene k - 1; the pad ends (0 and S + 1) stay as they are.
  const ends = [seg.from, seg.to].filter((k, n, a) => k >= 1 && k <= S && a.indexOf(k) === n).map((k) => k - 1)
  const first = show.segments.findIndex((g) => g.to === Math.min(...ends) + 1)
  const rechecked = show.segments.map((_, i) => i).filter((i) => i >= first)
  const sizesBefore = ends.map((e) => show.scenes[e].spec.sizeM)
  const closestBefore = worstIn(report, segIndex)

  let result: {show: CompiledShow; report: SafetyReport} = {show, report}
  let d = closestBefore
  let rounds = 0
  let bounded = false
  while (rounds < RESPACE_MAX_ROUNDS && d < minSep) {
    rounds++
    const factor = (minSep / Math.max(d, 1e-3)) * (1 + RESPACE_MARGIN)
    const changes: Array<[number, SceneSpec]> = []
    for (const e of ends) {
      const sc = result.show.scenes[e]
      const wanted = Math.min(sc.spec.sizeM * factor, ShowSpecLimits.sizeM.max)
      const sizeM = clampedSizeM(result.show, e, {...sc.spec, sizeM: wanted})
      if (sizeM > sc.spec.sizeM + 1e-6) {
        // An exact scaled copy: a forced count stays forced (its sampler scales), an outline keeps its
        // drone count by scaling its spacing with the size (arc-length sampling scales with both).
        const k = sizeM / sc.spec.sizeM
        const spec: SceneSpec = {...sc.spec, sizeM}
        if (sc.spec.drones === undefined && sc.spacingM > 0) {
          spec.spacingM = sc.spacingM * k
        }
        changes.push([e, spec])
      }
      bounded = bounded || sizeM < sc.spec.sizeM * factor - 1e-6
    }
    if (changes.length === 0) {
      break
    }
    const fixed = yield* recompileScenesSteps(result.show, changes, "")
    result = {show: fixed, report: yield* checkShowSteps(fixed, limits, result.report, rechecked)}
    d = worstIn(result.report, segIndex)
  }

  // The scale stopped short (the 80 m cap or the envelope): turn drones off evenly on both end
  // formations until the paths pass, as the hold Respace does (decision after the P4 review).
  // Each round keeps the same share of lit drones on every end, count / (needed factor + 5 %),
  // spread evenly along the outline; the turned-off drones join the reserve layer.
  // Turning drones off is kept only when it clears the move: otherwise the show would pay the
  // lit cost for nothing (Crossfire with the assignment off went down to 1 lit drone and its
  // takeoff got worse), so the scaled result stands and the issue stays in the report.
  const litBefore = ends.map((e) => show.scenes[e].activeCount)
  const scaled = {result, d}
  let thinRounds = 0
  while (thinRounds < RESPACE_THIN_MAX_ROUNDS && d < minSep) {
    thinRounds++
    const factor = (minSep / Math.max(d, 1e-3)) * (1 + RESPACE_MARGIN)
    const changes: Array<[number, SceneSpec]> = []
    for (const e of ends) {
      const sc = result.show.scenes[e]
      const drones = Math.max(1, Math.min(sc.activeCount - 1, Math.floor(sc.activeCount / factor)))
      if (drones < sc.activeCount) {
        changes.push([e, {...sc.spec, drones}])
      }
    }
    if (changes.length === 0) {
      break
    }
    yield "respace count"
    const fixed = yield* recompileScenesSteps(result.show, changes, "")
    result = {show: fixed, report: yield* checkShowSteps(fixed, limits, result.report, rechecked)}
    d = worstIn(result.report, segIndex)
  }
  const thinFailed = thinRounds > 0 && d < minSep
  if (thinFailed) {
    result = scaled.result
    d = scaled.d
  }

  const detail = ends
    .map((e, n) => {
      const sc = result.show.scenes[e]
      const lit = sc.activeCount !== litBefore[n] ? `, lit drones ${litBefore[n]} -> ${sc.activeCount}` : ""
      return `${sc.label} ${round1(sizesBefore[n])} m -> ${round1(sc.spec.sizeM)} m${lit}`
    })
    .join(", ")
  const change =
    `Respace ${seg.kind} ${segIndex} (${ends.map((e) => show.scenes[e].label).join(" -> ")}): ${detail}; ` +
    `closest ${round2(closestBefore)} m before, ${Number.isFinite(d) ? `${round2(d)} m` : "over 3 m"} after` +
    (rounds > 1 ? `, ${rounds} rounds` : "") +
    (bounded ? " (bounds stop it)" : "") +
    (thinRounds > 0
      ? thinFailed
        ? `; turning drones off did not clear it in ${thinRounds} round${thinRounds === 1 ? "" : "s"}, all drones kept`
        : `, ${thinRounds} round${thinRounds === 1 ? "" : "s"} turning drones off`
      : "")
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

/** Closest density value in one segment (Infinity if it has no density issue). */
function worstIn(report: SafetyReport, segIndex: number): number {
  let worst = Infinity
  for (const issue of report.issues) {
    if (issue.type === "density" && issue.segmentIndex === segIndex) {
      worst = Math.min(worst, issue.value)
    }
  }
  return worst
}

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
    logoId: spec.logoId,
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
function* largestSpacedCountSteps(show: CompiledShow, s: number, spec: SceneSpec, upper: number, minSep: number): Steps<number> {
  let lo = 1
  let hi = upper
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1
    if (formationSeparation(show, s, spec, mid) >= minSep) {
      lo = mid
    } else {
      hi = mid - 1
    }
    yield "respace count"
  }
  let n = lo
  while (n > 1 && formationSeparation(show, s, spec, n) < minSep) {
    n--
    yield "respace count"
  }
  return n
}

function round1(x: number): number {
  return Math.round(x * 10) / 10
}

function round2(x: number): number {
  return Math.round(x * 100) / 100
}
