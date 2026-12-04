// ShowPlayer (spec v1, sections 6 and 10, P2 and P3).
//
// Owns the compiled shows, their safety reports and the show clock. Every
// frame it evaluates the show at the current time (Core/Evaluate, a pure
// function of t) and hands the result to the SwarmRenderer. Scrubbing is exact
// because nothing depends on earlier frames.
//
// Takeoff and landing play at 4x (decision after P5r, Core advanceShowTime):
// only the playback clock speeds up. Show time, the clock and scrub track,
// evaluate(), the safety check and every number stay in real show time.
//
// It pauses while the System Menu is open and resumes after, and lowers the
// swarm's glow cost while the device throttles (SystemEvents). At High
// throttle it also draws the swarm every second frame; the clock keeps real
// time either way.
//
// Presets are baked (P3 review): start() only hydrates Core/PresetsBaked.ts,
// which holds each preset's compiled show, safety report and prepared fixes.
// AI shows (P4) and the dev shows compile at runtime through the staged
// Core (compileShowSteps, checkShowSteps, prepareFixesSteps). Every stage is
// resumable down to bounded chunks (the LAPJV assignment included), and each
// frame runs chunks until COMPOSE_FRAME_BUDGET_MS is spent, so no frame
// blocks for long while composing (P4 review: at most 50 ms). The longest
// frame, the longest single chunk and the longest real frame are logged.
// Frame rule (spec section 5, final): our own chunk time per frame stays under
// 50 ms; one chunk that runs 30 ms or more over its prediction is an engine
// pause, accepted when its frame stays under 100 ms, and counted and reported.
//
// Play while checking (decision after the P4 review): a runtime show loads
// and plays as soon as its compile is done. The safety check and the fix
// preparation go on in the same budgeted chunks during takeoff. The check
// reports its progress sample by sample (Safety.CheckProgress), and playback
// never passes the part it has checked, nor a limit it found broken, before
// the report is ready: it holds there ("Checking…" on the console) and plays
// on when the check has moved ahead. Ticks and the card appear when ready.
//
// Two-frame load (decision before P5): loading a show is split across two
// frames so no frame of ours exceeds 50 ms. Frame 1 ("load") sets the show
// up at 0:00 on the pad and runs the load listeners (ticks, status, cards).
// Frame 2 ("start") turns playback on, plays the swell and runs the change
// listeners and the compose callback. Both steps are timed by part
// (`lastLoadTiming`), for presets and runtime shows alike.
//
// Safety (P3): when playback reaches an issue, the player pauses there and
// raises it (the SafetyView shows the ring, leader line and card). Issues
// with the same cause (Safety.groupIssues) form one group: the card shows
// the worst of them, and none of them stops playback again until the clock
// goes back. A show with more than one group gets one Fix all button instead
// of the group's own fix (Fixes.fixAllSteps). The fix is prepared ahead of
// time (baked, or during the staged compile), so the press only swaps the
// show; a fix that was not prepared (an issue left in an already fixed show)
// is computed under the same per-frame budget while the card is up. After a fix the show plays on once the
// resolve ripple has finished. A fix that leaves issues makes the show "partly
// fixed": the card says so (SafetyView), and the issues left no longer stop
// playback. Loading a show restores the original, unfixed version so the demo
// can be repeated.
//
// Crossfire is dev only: it loads only when `devPresets` is on (compiled on
// first use, staged) and never appears in the console.

import {hydrateEntry} from "../Core/Bake"
import {
  ChunkPlanner,
  ENGINE_PAUSE_LIMIT_MS,
  OWN_CHUNK_LIMIT_MS,
  enginePauseExcessMs,
  ownChunkMs,
} from "../Core/ChunkPlanner"
import {type CompiledShow, type CompileOptions, type Steps, compileShowSteps} from "../Core/Compiler"
import {
  type ShowFrame,
  advanceShowTime,
  clampTime,
  consoleHeadingAt,
  createShowFrame,
  evaluate,
  formatClockEnds,
  formatClockPair,
  playbackRateAt,
  sceneLabelAt,
  segmentIndexAt,
} from "../Core/Evaluate"
import {FIX_ALL_KEY, type FixResult, applyFixLoopSteps, fixAllSteps, prepareFixesSteps} from "../Core/Fixes"
import {CROSSFIRE, CROSSFIRE_NAIVE_OPTIONS, CROSSFIRE_OPTIONS, PRESETS, PRESET_IDS, type PresetId} from "../Core/Presets"
import {BAKED_PRESETS} from "../Core/PresetsBaked"
import {
  type CheckProgress,
  type SafetyIssue,
  type SafetyReport,
  checkShowSteps,
  groupIssues,
  issueGroupKey,
  warmSafetyGrid,
} from "../Core/Safety"
import type {ShowSpec} from "../Core/ShowSpec"
import * as Theme from "./SkycueTheme"
import {PowerMode, SwarmRenderer} from "./SwarmRenderer"
import {SystemEvents, type ThrottleLevel} from "./SystemEvents"

const TAG = "[ShowPlayer]"

/**
 * Compute per frame for a staged compile or fix, ms. A frame stops starting
 * new chunks once this is spent, so it blocks for at most the budget plus one
 * chunk (a few ms), well under the 50 ms limit (P4 review).
 */
export const COMPOSE_FRAME_BUDGET_MS = 20
/** The frame rule's limits (spec section 5, final; Core/ChunkPlanner), re-exported for the LEAF scenarios. */
export {ENGINE_PAUSE_LIMIT_MS, OWN_CHUNK_LIMIT_MS}
/** A chunk this much over its prediction is an engine pause (Core enginePauseExcessMs), ms. */
const PAUSE_EXCESS_MS = OWN_CHUNK_LIMIT_MS - COMPOSE_FRAME_BUDGET_MS
/** A compose frame longer than this is logged with its chunk time and the time outside the chunks. */
const SLOW_FRAME_LOG_MS = 30

/** Playback holding for the check stops this far before the unchecked part or a broken limit, seconds. */
const CHECK_HOLD_EPS_S = 1e-3

/**
 * A held playback plays on once the check is this much playback ahead of it
 * (or done), seconds, so it does not stutter. Playback time, not show time:
 * during takeoff and landing (4x) that is 2 s of show time (decision after P5r).
 */
const CHECK_RESUME_AHEAD_S = 0.5

/** Show time the check must lead playback by at show time t: CHECK_RESUME_AHEAD_S of playback at the rate there. */
function checkAheadS(show: CompiledShow, t: number): number {
  return CHECK_RESUME_AHEAD_S * playbackRateAt(show, t)
}

/** A long compose prints where it is every few seconds (dev log only). */
const PROGRESS_EVERY_S = 2

/** Seconds after start when the safety grid is allocated, in a frame of its own while the drones sit on the pad. */
const WARM_GRID_AFTER_S = 1

/** Dev shows (DEV flag only): Crossfire, and Crossfire with the optimal assignment turned off. */
export type DevShowId = "crossfire" | "crossfireNaive"
/** "ai": the show composed by the Edge Function (P4). "logo": the current show with a client logo as its finale (L1). */
export type ShowId = PresetId | DevShowId | "ai" | "logo"

const DEV_SHOWS: Record<DevShowId, {spec: ShowSpec; options: CompileOptions}> = {
  crossfire: {spec: CROSSFIRE, options: CROSSFIRE_OPTIONS},
  crossfireNaive: {spec: CROSSFIRE, options: CROSSFIRE_NAIVE_OPTIONS},
}

interface LibraryEntry {
  show: CompiledShow
  /** Null while a runtime show plays before its check is done. */
  report: SafetyReport | null
  /** Prepared fixes for the original show, by issue group key. */
  fixes: Map<string, FixResult>
  /** Baked presets are hydrated; AI and dev shows are compiled at runtime. */
  source: "baked" | "compiled"
  /** Hydration, or the whole staged compile + check + fixes, ms of compute (not wall time). */
  prepareMs: number
}

/** Result of a staged runtime compile (AI and dev shows). */
export interface StagedResult {
  ok: boolean
  /** Why it failed, when it did. */
  error: string
  /** Frames the work took, and the summed compute, ms. */
  frames: number
  computeMs: number
  /** Most compute in one frame, ms, and the chunk that ended that frame (our chunks plus any pause between them). */
  longestFrameMs: number
  longestFrameStage: string
  /** Most chunk time (and the load step) in one frame, ms, an engine pause inside a chunk included. */
  longestChunkSumMs: number
  /**
   * Most of our own chunk time in one frame, ms: the 50 ms rule (spec section 5). A frame with exactly one
   * engine pause (a chunk PAUSE_EXCESS_MS or more over its prediction) counts that chunk at its prediction.
   */
  longestOwnChunkSumMs: number
  /** Frames whose chunk time reached OWN_CHUNK_LIMIT_MS only because of a single-chunk engine pause (accepted, reported). */
  pauseFrames: number
  /** The longest of those frames, ms (must stay under ENGINE_PAUSE_LIMIT_MS), and its chunk: "label 42.5 ms (predicted 3.2 ms)". */
  longestPauseFrameMs: number
  longestPause: string
  /** Most time in one compose frame outside our chunks, ms: engine or preview pauses (under 100 ms accepted). */
  longestOutsideMs: number
  /** Longest single chunk, ms. */
  longestStepMs: number
  longestStep: string
  /** Chunks run in total. */
  chunks: number
  /** Longest real frame (getDeltaTime) while the job ran, ms: compute plus everything else the frame did. */
  longestDeltaMs: number
  /** Wall time from the request to the end of the whole job (compile, check, fixes), ms. */
  wallMs: number
  /** Wall time from the request to the show loaded (and playing, with autoplay), ms; -1 if it never loaded. */
  playingMs: number
  /** Wall time from the request to the safety report (ticks), ms; -1 before. */
  checkMs: number
  /** Slowest chunk per stage class, and where the compute went (dev log). */
  slowestStages: string
  heaviestStages: string
  show: CompiledShow | null
  report: SafetyReport | null
}

/** Timing of the last show load, split across two frames (decision before P5), ms. */
export interface LoadTiming {
  id: ShowId
  /** Frame 1: show state, the load listeners and the change listeners. */
  loadMs: number
  loadParts: string
  /** Frame 2: playback on, the swell (start listeners), the change listeners and the compose callback; -1 before it ran. */
  startMs: number
  startParts: string
  /** Frames from the load step to the start step (at least 1). */
  framesApart: number
}

/** A start step waiting for the frame after its load. */
interface PendingStart {
  id: ShowId
  autoplay: boolean
  /** The staged job whose show this is, or null for a preset or a cached dev show. */
  job: StagedJob | null
  /** frameCount when the show loaded: the start runs on a later frame. */
  frame: number
}

interface StagedJob {
  id: ShowId
  steps: Steps<{show: CompiledShow; report: SafetyReport; fixes: Map<string, FixResult>}>
  autoplay: boolean
  done: (result: StagedResult) => void
  /** Runs once when the compiled show is loaded (and playing, with autoplay), before its check is done. */
  playing: ((result: StagedResult) => void) | null
  /** The compiled show, once compiled; its report, once checked. */
  show: CompiledShow | null
  report: SafetyReport | null
  /** Show time up to which the check has run (the start of the first unchecked part). */
  checkedT: number
  /** Show times where the check found a limit broken (the report has the exact issues). */
  violations: number[]
  playingMs: number
  checkMs: number
  /** Compiled, waiting for the check to cover the start of takeoff before it loads. */
  loadPending: boolean
  frames: number
  computeMs: number
  longestFrameMs: number
  longestFrameStage: string
  longestChunkSumMs: number
  longestOwnChunkSumMs: number
  pauseFrames: number
  longestPauseFrameMs: number
  longestPause: string
  longestOutsideMs: number
  longestStepMs: number
  longestStep: string
  chunks: number
  longestDeltaMs: number
  startedAt: number
  /** Wall seconds when the next progress line prints. */
  nextProgressS: number
  stats: ChunkPlanner
}

/** A raised issue: the one that stopped playback and the worst of its group (shown on the card). */
export interface RaisedIssue {
  /** Worst issue of the group: ring location, card values, fix. */
  shown: SafetyIssue
  /** The issue whose time playback reached. */
  trigger: SafetyIssue
  /** Every issue with the same cause. */
  group: SafetyIssue[]
  /** Issue groups in the show's report: above 1, the card's button is Fix all. */
  groups: number
}

/** The heading while no show is loaded (one object, so a per-frame read allocates nothing). */
const NO_HEADING: {where: string; title: string} = {where: "", title: ""}

@component
export class ShowPlayer extends BaseScriptComponent {
  @input swarm: SwarmRenderer
  @input systemEvents: SystemEvents

  /** DEV flag: allows the Crossfire dev shows (loadDev). Off in the product. */
  @input devPresets: boolean = false

  private readonly library = new Map<ShowId, LibraryEntry>()
  /** The spec each runtime show was compiled from (AI, logo, dev), as given to compileStaged (L1: a logo is applied to it). */
  private readonly authored = new Map<ShowId, unknown>()
  private current: ShowId = "opening"
  private show: CompiledShow | null = null
  private report: SafetyReport | null = null
  private frame: ShowFrame | null = null
  private t = 0
  private playing = false
  private dirty = true
  private pausedBySystem = false
  private throttle: ThrottleLevel = 0
  private frameCount = 0
  private updateMs = 0
  /** Cached console strings (label, clock): rebuilt only when their inputs change. */
  private labelShow: CompiledShow | null = null
  private labelKey = -2
  private labelText = ""
  private headingValue: {where: string; title: string} = {where: "", title: ""}
  private clockEndsValue: {elapsed: string; total: string} = {elapsed: "", total: ""}
  private clockT = -1
  private clockD = -1
  private clockText = ""

  private raised: RaisedIssue | null = null
  private readonly acknowledged = new Set<SafetyIssue>()
  /** Prepared fixes for the show as loaded (empty once a fix replaced it). */
  private fixes = new Map<string, FixResult>()
  private pendingFix: FixResult | null = null
  private pendingFixSteps: Steps<FixResult | null> | null = null
  private pendingFixMs = 0
  private pendingFixStats = new ChunkPlanner()
  /** The raised issue's fix is being prepared by the staged job of this show: it arrives when the job ends. */
  private awaitingJobFix = false
  /** The prepared-fix key of the raised issue (its group, or Fix all). */
  private raisedFixKey = ""
  /** Fix pressed while its staged computation still runs: it applies as soon as it is ready. */
  private applyWhenReady = false
  /** A fix left issues: the show is partly fixed, and the issues left do not stop playback again. */
  private partial = false
  /** Playback is held until the check has moved ahead ("Checking…"). */
  private checkHold = false
  private checkHoldAt = 0
  private checkHolds = 0
  private checkHoldTotalS = 0
  private lastFixResult: FixResult | null = null
  private resumeAt = -1
  private job: StagedJob | null = null
  private startupMs = -1
  private pendingStart: PendingStart | null = null
  private loadTiming: LoadTiming | null = null

  private readonly changeListeners: Array<() => void> = []
  private readonly startListeners: Array<() => void> = []
  private readonly issueListeners: Array<(issue: RaisedIssue | null) => void> = []
  private readonly fixListeners: Array<(fix: FixResult, before: CompiledShow, raised: RaisedIssue) => void> = []
  private readonly loadListeners: Array<(report: SafetyReport | null) => void> = []
  private readonly reportListeners: Array<(report: SafetyReport) => void> = []
  private readonly seekListeners: Array<() => void> = []

  onAwake(): void {
    this.createEvent("OnStartEvent").bind(() => this.start())
    this.createEvent("UpdateEvent").bind(() => {
      const t0 = getRealTimeNanos()
      this.update()
      this.updateMs = (getRealTimeNanos() - t0) / 1e6
    })
  }

  // ------------------------------------------------------------ public API

  /** How long this component's last frame update took, ms (Sky view's frame rule during the lift). */
  get lastUpdateMs(): number {
    return this.updateMs
  }

  /**
   * Draws the current show time again on the next frame, playing or not
   * (Sky view changes the reveal while a paused show is in the air). The
   * show itself is unchanged.
   */
  redraw(): void {
    this.dirty = true
  }

  /** The loaded show's id (a preset, or a dev show). */
  get presetId(): ShowId {
    return this.current
  }

  get compiled(): CompiledShow | null {
    return this.show
  }

  /** Safety report of the loaded show (after any fix); null while its check is still running. */
  get safety(): SafetyReport | null {
    return this.report
  }

  /** True while playback is held for the safety check ("Checking…" on the console). */
  get isWaitingForCheck(): boolean {
    return this.checkHold
  }

  /** Holds for the check since the show was loaded, and their total length, seconds (tests read this). */
  get checkHoldStats(): {count: number; totalS: number} {
    return {count: this.checkHolds, totalS: this.checkHoldTotalS + (this.checkHold ? getTime() - this.checkHoldAt : 0)}
  }

  /** True after a fix that left issues (the card says "Partly fixed"). */
  get isPartlyFixed(): boolean {
    return this.partial
  }

  /** The issue currently raised (ring and card visible), or null. */
  get activeIssue(): RaisedIssue | null {
    return this.raised
  }

  /** The most recent fix applied since the show was loaded, or null. */
  get lastFix(): FixResult | null {
    return this.lastFixResult
  }

  /** True while playing, and from a show's load step to its start step when it loads with autoplay. */
  get isPlaying(): boolean {
    return this.playing || (this.pendingStart !== null && this.pendingStart.autoplay)
  }

  /** The last show load and start, by part (two-frame load); null before the first load. */
  get lastLoadTiming(): LoadTiming | null {
    return this.loadTiming
  }

  get time(): number {
    return this.t
  }

  get duration(): number {
    return this.show ? this.show.duration : 0
  }

  /**
   * Scene label for the console (Copy table, spec section 3). Read every
   * frame, so it is rebuilt only when the segment changes or playback leaves
   * or reaches the pad, not as a new string each frame.
   */
  get label(): string {
    const show = this.show
    if (!show) {
      return ""
    }
    const key = !(this.t > 0) || this.t >= show.duration ? -1 : segmentIndexAt(show, this.t)
    if (show !== this.labelShow || key !== this.labelKey) {
      this.labelShow = show
      this.labelKey = key
      this.labelText = sceneLabelAt(show, this.t)
      this.headingValue = consoleHeadingAt(show, this.t)
    }
    return this.labelText
  }

  /**
   * The console heading (UI polish): where playback is, for the eyebrow, and the title under it.
   * Cached with the label, so it changes with the same segments and is read every frame for free.
   */
  get heading(): {where: string; title: string} {
    return this.label === "" ? NO_HEADING : this.headingValue
  }

  /** Elapsed and total as the scrub row's two ends; cached with the clock. */
  get clockEnds(): {elapsed: string; total: string} {
    this.clock
    return this.clockEndsValue
  }

  /** Elapsed and total, "0:31 / 1:12". Rebuilt only when a shown second changes (read every frame). */
  get clock(): string {
    const t = Math.max(0, Math.floor(this.t + 1e-6))
    const d = Math.max(0, Math.floor(this.duration + 1e-6))
    if (t !== this.clockT || d !== this.clockD) {
      this.clockT = t
      this.clockD = d
      this.clockText = formatClockPair(this.t, this.duration)
      this.clockEndsValue = formatClockEnds(this.t, this.duration)
    }
    return this.clockText
  }

  /** ms to make a show ready: hydration for a baked preset, the staged compute for the others; -1 if not loaded yet. */
  prepareTimeMs(id: ShowId): number {
    return this.library.get(id)?.prepareMs ?? -1
  }

  /**
   * The spec a show was authored from, before compile and fixes: the preset,
   * the dev show, or what a runtime show was compiled from. Null for a
   * runtime show not compiled yet. A logo (L1) is applied to this, so the new
   * show is compiled, checked and fixed from scratch like any show.
   */
  authoredSpec(id: ShowId): unknown {
    if (id === "opening" || id === "celebration") {
      return PRESETS[id]
    }
    if (id === "crossfire" || id === "crossfireNaive") {
      return DEV_SHOWS[id].spec
    }
    return this.authored.get(id) ?? null
  }

  /** "baked" or "compiled", or "" when the show is not in the library. */
  sourceOf(id: ShowId): string {
    return this.library.get(id)?.source ?? ""
  }

  /** ms that start() blocked (hydration and setup), for the startup report. */
  get startupTimeMs(): number {
    return this.startupMs
  }

  /** True while a staged compile is running. */
  get isPreparing(): boolean {
    return this.job !== null
  }

  /** Scene index of the segment at the current time (-1 for landing). */
  get sceneIndexNow(): number {
    return this.show ? this.show.segments[segmentIndexAt(this.show, this.t)].sceneIndex : -1
  }

  /** The original (unfixed) report of a show, for tests and logs. */
  originalReport(id: ShowId): SafetyReport | null {
    return this.library.get(id)?.report ?? null
  }

  /** Runs whenever play state, preset or time jumps (not every playback frame). */
  onChange(cb: () => void): void {
    this.changeListeners.push(cb)
  }

  /** Runs when playback starts from 0:00 (the swell cue). */
  onShowStart(cb: () => void): void {
    this.startListeners.push(cb)
  }

  /** Runs when an issue is raised (playback reached it) and with null when it is cleared. */
  onIssue(cb: (issue: RaisedIssue | null) => void): void {
    this.issueListeners.push(cb)
  }

  /** Runs right after a fix replaced the show, with the show before it and the issue it fixed. */
  onFix(cb: (fix: FixResult, before: CompiledShow, raised: RaisedIssue) => void): void {
    this.fixListeners.push(cb)
  }

  /** Runs after a show is loaded, with its safety report, or null while a runtime show is still being checked. */
  onLoad(cb: (report: SafetyReport | null) => void): void {
    this.loadListeners.push(cb)
  }

  /** Runs when the loaded show's safety report arrives after the show was loaded (play while checking). */
  onReport(cb: (report: SafetyReport) => void): void {
    this.reportListeners.push(cb)
  }

  /** Runs when the clock jumps: a seek (scrub) or a restart. */
  onSeek(cb: () => void): void {
    this.seekListeners.push(cb)
  }

  /** Loads a preset at t = 0 (on the pad), original and unfixed. Plays it when `autoplay` is set. */
  load(id: PresetId, autoplay: boolean): void {
    this.loadShow(id, autoplay)
  }

  /**
   * Loads a dev show. Only works when the DEV flag (devPresets) is on. On
   * first use it compiles through the same staged path as an AI show and
   * loads when ready.
   */
  loadDev(id: DevShowId, autoplay: boolean): void {
    if (!this.devPresets) {
      print(`${TAG} ERROR: dev show ${id} needs the devPresets flag`)
      return
    }
    if (this.library.has(id)) {
      this.loadShow(id, autoplay)
      return
    }
    this.compileStaged(id, DEV_SHOWS[id].spec, DEV_SHOWS[id].options, autoplay, () => {})
  }

  /**
   * Compiles a show at runtime, one stage per frame (compile, check, prepare
   * fixes), then loads it. Used for AI shows. The loaded show keeps playing
   * until the new one is ready. `done` runs once, with ok false if anything
   * threw (the caller falls back to Opening).
   */
  compileStaged(
    id: ShowId,
    spec: unknown,
    options: CompileOptions,
    autoplay: boolean,
    done: (result: StagedResult) => void,
    playing: ((result: StagedResult) => void) | null = null,
  ): void {
    this.authored.set(id, spec)
    if (this.job) {
      print(`${TAG} staged compile of ${this.job.id} replaced by ${id}`)
      this.finishJob(this.job, null, "replaced by a newer request")
    }
    // The generator body runs on the first chunk, after `job` is set below.
    // eslint-disable-next-line @typescript-eslint/no-this-alias
    const player = this
    let job: StagedJob
    const steps = (function* (): Steps<{show: CompiledShow; report: SafetyReport; fixes: Map<string, FixResult>}> {
      const show = yield* compileShowSteps(spec, options)
      // Play now; the check and the fixes go on in the same budgeted chunks (decision after the P4 review).
      player.compiledReady(job, show)
      yield "compiled"
      const report = yield* checkShowSteps(show, undefined, undefined, undefined, player.progressOf(job, show))
      player.reportReady(job, show, report)
      yield "checked"
      const prepared = yield* prepareFixesSteps(show, report)
      return {show, report, fixes: new Map(prepared.map((p) => [p.key, p.fix]))}
    })()
    job = {
      id,
      steps,
      autoplay,
      done,
      playing,
      show: null,
      report: null,
      checkedT: 0,
      violations: [],
      playingMs: -1,
      checkMs: -1,
      loadPending: false,
      frames: 0,
      computeMs: 0,
      longestFrameMs: 0,
      longestFrameStage: "",
      longestChunkSumMs: 0,
      longestOwnChunkSumMs: 0,
      pauseFrames: 0,
      longestPauseFrameMs: 0,
      longestPause: "",
      longestOutsideMs: 0,
      longestStepMs: 0,
      longestStep: "",
      chunks: 0,
      longestDeltaMs: 0,
      startedAt: getRealTimeNanos(),
      nextProgressS: PROGRESS_EVERY_S,
      stats: new ChunkPlanner(),
    }
    this.job = job
  }

  play(): void {
    if (!this.show || this.playing) {
      return
    }
    if (this.pendingStart && this.pendingStart.autoplay) {
      // Already starting on the next frame.
      return
    }
    if (this.t >= this.show.duration) {
      this.rewind(0)
    }
    this.resumeAt = -1
    this.playing = true
    this.pausedBySystem = false
    if (this.t === 0) {
      this.started()
    }
    this.changed()
  }

  pause(): void {
    this.resumeAt = -1
    this.endCheckHold(false)
    if (this.pendingStart) {
      // Paused between the load and the start: the show stays at 0:00 (a compose callback still runs).
      this.pendingStart.autoplay = false
    }
    if (!this.playing) {
      return
    }
    this.playing = false
    this.changed()
  }

  togglePlay(): void {
    if (this.isPlaying) {
      this.pause()
    } else {
      this.play()
    }
  }

  /** Back to t = 0 and plays. */
  restart(): void {
    if (!this.show) {
      return
    }
    this.rewind(0)
    this.resumeAt = -1
    if (this.pendingStart) {
      this.pendingStart.autoplay = false
    }
    this.playing = true
    this.pausedBySystem = false
    this.seeked()
    this.started()
    this.changed()
  }

  /** Jumps to a time without changing play state. Exact: evaluate() is a pure function of t. */
  seek(t: number): void {
    if (!this.show) {
      return
    }
    this.rewind(clampTime(this.show, t))
    this.seeked()
    this.changed()
  }

  /** True while the raised issue's fix is still being computed (not prepared yet, or still in the staged job). */
  get isFixComputing(): boolean {
    return this.pendingFixSteps !== null || this.awaitingJobFix
  }

  /**
   * Applies the fix for the raised issue: the show and report are replaced
   * (only the affected parts were recompiled and checked again), the clock
   * keeps the same progress through the current segment, and the show plays
   * on after the resolve ripple. Returns null when the issue has no fix, or when the fix is still
   * computing (it then applies as soon as it is ready).
   */
  applyActiveFix(): FixResult | null {
    const raised = this.raised
    if (!raised || !this.show || !this.report || raised.shown.fix === null) {
      return null
    }
    const fix = this.pendingFix
    if (!fix && (this.pendingFixSteps || this.awaitingJobFix)) {
      // Pressed before the staged fix finished: it applies when ready, still under the frame budget.
      this.applyWhenReady = true
      print(`${TAG} fix pressed while it is still computing (${this.pendingFixMs.toFixed(0)} ms so far): applies when ready`)
      return null
    }
    if (!fix) {
      return null
    }
    const before = this.show
    const seg = fix.show.segments[raised.trigger.segmentIndex]
    this.show = fix.show
    this.report = fix.report
    this.frame = createShowFrame(fix.show)
    this.t = clampTime(fix.show, seg.t0 + raised.trigger.u * (seg.t1 - seg.t0))
    this.dirty = true
    this.lastFixResult = fix
    // Issues left: never "Fixed" (decision after the P4 review). They no longer stop playback.
    this.partial = fix.report.issues.length > 0
    // Fixes were prepared for the original show only.
    this.fixes = new Map()
    print(
      `${TAG} fix: ${fix.change} | ${this.pendingFixMs > 0 ? `computed in ${this.pendingFixMs.toFixed(1)} ms` : "prepared"}, ` +
        `rechecked segments ${fix.rechecked.join(",")} | issues ${fix.report.issues.length}, ` +
        `closest pass ${fix.report.closestPassM.toFixed(2)} m, duration ${before.duration} -> ${fix.show.duration} s`,
    )
    // Listeners see the fix while the issue is still raised (the card turns to Fixed), then it clears.
    for (const cb of this.fixListeners) {
      cb(fix, before, raised)
    }
    this.clearRaised()
    this.acknowledged.clear()
    // The show plays on once the green ripple has played.
    this.resumeAt = getTime() + Theme.MotionS.resolveRipple
    this.changed()
    return fix
  }

  // ------------------------------------------------------------ internals

  private start(): void {
    const t0 = getRealTimeNanos()
    if (!this.swarm || !this.systemEvents) {
      print(`${TAG} ERROR: swarm or systemEvents input is not wired`)
      return
    }
    for (const id of PRESET_IDS) {
      this.hydrate(id)
    }
    this.systemEvents.onPause(() => this.onSystemPause())
    this.systemEvents.onResume(() => this.onSystemResume())
    this.systemEvents.onThrottle((level) => this.onThrottle(level))
    this.load("opening", false)
    this.startupMs = (getRealTimeNanos() - t0) / 1e6
    print(`${TAG} startup: start() blocked ${this.startupMs.toFixed(1)} ms (baked presets, no compile)`)
    const warm = this.createEvent("DelayedCallbackEvent")
    warm.bind(() => {
      const w0 = getRealTimeNanos()
      warmSafetyGrid()
      print(`${TAG} safety grid allocated in ${((getRealTimeNanos() - w0) / 1e6).toFixed(1)} ms (idle, before any compose)`)
    })
    warm.reset(WARM_GRID_AFTER_S)
  }

  /** Loads a baked preset into the library: parsing only, no assignment or safety work. */
  private hydrate(id: PresetId): void {
    const baked = BAKED_PRESETS.entries.find((e) => e.id === id)
    if (!baked) {
      print(`${TAG} ERROR: preset ${id} is not baked (run npx tsx tools/bake-presets.ts)`)
      return
    }
    const t0 = getRealTimeNanos()
    const h = hydrateEntry(baked)
    const ms = (getRealTimeNanos() - t0) / 1e6
    this.library.set(id, {show: h.show, report: h.report, fixes: new Map(h.fixes.map((f) => [f.key, f.fix])), source: "baked", prepareMs: ms})
    print(
      `${TAG} hydrated ${id}: ${ms.toFixed(1)} ms, ${h.show.duration} s, active ` +
        h.show.scenes.map((s) => `${s.label} ${s.activeCount}`).join(", ") +
        ` | ${describe(h.report)} | ${h.fixes.length} prepared fixes`,
    )
  }

  /** Runs chunks of the staged compile until this frame's budget is spent. */
  private stepJob(): void {
    const job = this.job
    if (!job) {
      return
    }
    if (job.frames > 0) {
      // The real length of the previous frame, while the job ran (compute, rendering and everything else).
      job.longestDeltaMs = Math.max(job.longestDeltaMs, getDeltaTime() * 1000)
    }
    const frameStart = getRealTimeNanos()
    let frameMs = 0
    let label = ""
    let chunkSumMs = 0
    let chunkCount = 0
    let worstChunkMs = 0
    // Chunks this frame that ran PAUSE_EXCESS_MS or more over their prediction (engine pauses), and the last one.
    let pauses = 0
    let pauseExcessMs = 0
    let pauseMs = 0
    let pausePredictedMs = 0
    let pauseLabel = ""
    for (;;) {
      if (this.readyToLoad(job)) {
        if (frameMs > 0) {
          // Ready mid-frame: the load opens the next frame instead of adding to this one.
          break
        }
        // The load is a step of its own at the start of a frame, measured into it, then the frame ends.
        const l0 = getRealTimeNanos()
        this.loadCompiled(job)
        const now = getRealTimeNanos()
        const ms = (now - l0) / 1e6
        frameMs = (now - frameStart) / 1e6
        if (ms > job.longestStepMs) {
          job.longestStepMs = ms
          job.longestStep = "load"
        }
        label = "load"
        chunkSumMs += ms
        print(`${TAG} loaded ${job.id} as its own step: ${ms.toFixed(1)} ms (frame so far ${frameMs.toFixed(1)} ms); starts next frame`)
        break
      }
      const t0 = getRealTimeNanos()
      let result: IteratorResult<string, {show: CompiledShow; report: SafetyReport; fixes: Map<string, FixResult>}>
      try {
        result = job.steps.next()
      } catch (e) {
        this.finishJob(job, null, `${e}`)
        return
      }
      const now = getRealTimeNanos()
      const ms = (now - t0) / 1e6
      frameMs = (now - frameStart) / 1e6
      chunkSumMs += ms
      chunkCount++
      worstChunkMs = Math.max(worstChunkMs, ms)
      job.chunks++
      // Not narrowed by `done` in this tsconfig: a stage label is a string while not done.
      label = result.done ? "done" : (result.value as string)
      if (ms > job.longestStepMs) {
        job.longestStepMs = ms
        job.longestStep = label
      }
      // The prediction for this chunk is its class average before it is noted (an unseen class predicts 0).
      const predictedMs = job.stats.predict(label)
      const excessMs = enginePauseExcessMs(ms, predictedMs, COMPOSE_FRAME_BUDGET_MS)
      if (excessMs > 0) {
        pauses++
        pauseExcessMs = excessMs
        pauseMs = ms
        pausePredictedMs = predictedMs
        pauseLabel = label
      }
      if (result.done) {
        this.noteJobFrame(job, frameMs, chunkSumMs, label, pauses, pauseExcessMs, pauseMs, pausePredictedMs, pauseLabel)
        this.finishJob(job, result.value, "")
        return
      }
      job.stats.note(label, ms)
      // Stop before a chunk that would not fit (moving-average prediction, Core/ChunkPlanner): the frame stays near the budget.
      if (job.stats.shouldStop(frameMs, label, COMPOSE_FRAME_BUDGET_MS)) {
        break
      }
    }
    this.noteJobFrame(job, frameMs, chunkSumMs, label, pauses, pauseExcessMs, pauseMs, pausePredictedMs, pauseLabel)
    if (frameMs > SLOW_FRAME_LOG_MS) {
      // Tells compose work apart from a pause between chunks (time the chunks did not spend) or inside one chunk.
      print(
        `${TAG} slow compose frame ${frameMs.toFixed(1)} ms at "${label}": ${chunkCount} chunks summing ${chunkSumMs.toFixed(1)} ms ` +
          `(worst ${worstChunkMs.toFixed(1)} ms), ${(frameMs - chunkSumMs).toFixed(1)} ms outside the chunks` +
          (pauses > 0
            ? `; ${pauses} chunk(s) over their prediction by ${PAUSE_EXCESS_MS} ms or more, last "${pauseLabel}" ` +
              `${pauseMs.toFixed(1)} ms (predicted ${pausePredictedMs.toFixed(1)} ms)`
            : ""),
      )
    }
    const wallS = (getRealTimeNanos() - job.startedAt) / 1e9
    if (wallS >= job.nextProgressS) {
      job.nextProgressS = wallS + PROGRESS_EVERY_S
      print(`${TAG} composing ${job.id}: ${wallS.toFixed(1)} s, ${job.frames} frames, ${job.chunks} chunks, at "${label}"`)
    }
  }

  /**
   * One compose frame's numbers. The 50 ms rule (spec section 5, final) is on our own chunk time: when exactly
   * one chunk in the frame ran PAUSE_EXCESS_MS or more over its prediction, its excess is an engine pause and
   * leaves our time; two such chunks in one frame are not a single-chunk pause, so nothing leaves.
   */
  private noteJobFrame(
    job: StagedJob,
    frameMs: number,
    chunkSumMs: number,
    label: string,
    pauses: number,
    pauseExcessMs: number,
    pauseMs: number,
    pausePredictedMs: number,
    pauseLabel: string,
  ): void {
    job.frames++
    job.computeMs += frameMs
    if (frameMs > job.longestFrameMs) {
      job.longestFrameMs = frameMs
      job.longestFrameStage = label
    }
    job.longestChunkSumMs = Math.max(job.longestChunkSumMs, chunkSumMs)
    const ownMs = ownChunkMs(chunkSumMs, pauses, pauseExcessMs)
    job.longestOwnChunkSumMs = Math.max(job.longestOwnChunkSumMs, ownMs)
    if (pauses === 1 && chunkSumMs >= OWN_CHUNK_LIMIT_MS) {
      job.pauseFrames++
      if (frameMs > job.longestPauseFrameMs) {
        job.longestPauseFrameMs = frameMs
        job.longestPause = `${pauseLabel} ${pauseMs.toFixed(1)} ms (predicted ${pausePredictedMs.toFixed(1)} ms)`
      }
    }
    job.longestOutsideMs = Math.max(job.longestOutsideMs, frameMs - chunkSumMs)
  }

  /** The job's numbers so far. */
  private resultOf(job: StagedJob, ok: boolean, error: string, show: CompiledShow | null, report: SafetyReport | null): StagedResult {
    const wallMs = (getRealTimeNanos() - job.startedAt) / 1e6
    return {
      ok,
      error,
      frames: job.frames,
      computeMs: job.computeMs,
      longestFrameMs: job.longestFrameMs,
      longestFrameStage: job.longestFrameStage,
      longestChunkSumMs: job.longestChunkSumMs,
      longestOwnChunkSumMs: job.longestOwnChunkSumMs,
      pauseFrames: job.pauseFrames,
      longestPauseFrameMs: job.longestPauseFrameMs,
      longestPause: job.longestPause,
      longestOutsideMs: job.longestOutsideMs,
      longestStepMs: job.longestStepMs,
      longestStep: job.longestStep,
      chunks: job.chunks,
      longestDeltaMs: job.longestDeltaMs,
      wallMs,
      playingMs: job.playingMs,
      checkMs: job.checkMs,
      slowestStages: job.stats.slowest(5),
      heaviestStages: job.stats.heaviest(5),
      show,
      report,
    }
  }

  /**
   * The compile is done: the show loads (and plays, with autoplay) as soon as
   * the check covers the first CHECK_RESUME_AHEAD_S of takeoff playback (2 s of show time at 4x), a few ms of
   * compute later, so playback does not start with a "Checking…" hold.
   */
  private compiledReady(job: StagedJob, show: CompiledShow): void {
    job.show = show
    job.loadPending = true
    this.library.set(job.id, {show, report: null, fixes: new Map(), source: "compiled", prepareMs: job.computeMs})
    print(
      `${TAG} compiled ${job.id} in ${((getRealTimeNanos() - job.startedAt) / 1e6).toFixed(0)} ms wall (${job.frames} frames so far): ` +
        `loads once the check covers ${checkAheadS(show, 0)} s; the check and the fixes go on during ` +
        `${job.autoplay ? "takeoff" : "the pause"} | ${show.duration} s, active ` +
        show.scenes.map((s) => `${s.label} ${s.activeCount}`).join(", ") +
        (show.log.length ? ` | changes: ${show.log.join("; ")}` : ""),
    )
  }

  /** True once a compiled job's show may load: the check is far enough ahead of 0:00, or done. */
  private readyToLoad(job: StagedJob): boolean {
    return job.loadPending && job.show !== null && (job.report !== null || job.checkedT >= checkAheadS(job.show, 0))
  }

  /**
   * Loads a compiled job's show. Runs as a step of its own between chunks
   * (stepJob), so its cost (the swell cue, the listeners) never inflates the
   * chunk predictions, and the frame takes no more chunks after it.
   */
  private loadCompiled(job: StagedJob): void {
    job.loadPending = false
    this.loadShow(job.id, job.autoplay, job)
  }

  /**
   * Frame 2 of a load: playback on (with autoplay), the swell, the change
   * listeners and a staged job's playing callback. Runs at the top of
   * update() on a later frame than the load, as that frame's only work of
   * ours (no compose chunks in it).
   */
  private runPendingStart(): void {
    const p = this.pendingStart as PendingStart
    this.pendingStart = null
    const t0 = getRealTimeNanos()
    let mark = t0
    const parts: string[] = []
    const lap = (name: string) => {
      const now = getRealTimeNanos()
      parts.push(`${name} ${((now - mark) / 1e6).toFixed(1)}`)
      mark = now
    }
    if (p.id === this.current && p.autoplay && !this.playing) {
      this.playing = true
      this.pausedBySystem = false
      this.started()
      lap("start listeners (swell)")
    }
    this.changed()
    lap("change listeners")
    const job = p.job
    if (job) {
      job.playingMs = (getRealTimeNanos() - job.startedAt) / 1e6
      job.playing?.(this.resultOf(job, true, "", job.show as CompiledShow, job.report))
      lap("compose callback")
    }
    const ms = (getRealTimeNanos() - t0) / 1e6
    if (this.loadTiming && this.loadTiming.id === p.id) {
      this.loadTiming.startMs = ms
      this.loadTiming.startParts = parts.join(", ")
      this.loadTiming.framesApart = this.frameCount - p.frame
    }
    if (job && job === this.job) {
      // The start is this compose frame's only work of ours.
      if (job.frames > 0) {
        job.longestDeltaMs = Math.max(job.longestDeltaMs, getDeltaTime() * 1000)
      }
      if (ms > job.longestStepMs) {
        job.longestStepMs = ms
        job.longestStep = "start"
      }
      // Our own step (the swell, the listeners): never counted as an engine pause.
      this.noteJobFrame(job, ms, ms, "start", 0, 0, 0, 0, "")
    }
    print(`${TAG} started ${p.id} as its own step: ${ms.toFixed(1)} ms (${parts.join(", ")}), ${this.frameCount - p.frame} frame(s) after its load`)
  }

  /** Check progress of a job's show: how far playback may go before the report is ready. */
  private progressOf(job: StagedJob, show: CompiledShow): CheckProgress {
    const timeAt = (seg: number, u: number) => {
      const g = show.segments[seg]
      return g.t0 + u * (g.t1 - g.t0)
    }
    return {
      checked: (seg, u) => {
        job.checkedT = Math.max(job.checkedT, timeAt(seg, u))
      },
      violation: (seg, u) => {
        job.violations.push(timeAt(seg, u))
      },
      done: (seg) => {
        job.checkedT = Math.max(job.checkedT, show.segments[seg].t1)
      },
    }
  }

  /** The check of a job's show is done: the report, ticks and verdict arrive; playback may pass any point. */
  private reportReady(job: StagedJob, show: CompiledShow, report: SafetyReport): void {
    job.report = report
    job.checkMs = (getRealTimeNanos() - job.startedAt) / 1e6
    const entry = this.library.get(job.id)
    if (entry && entry.show === show) {
      entry.report = report
    }
    print(`${TAG} checked ${job.id} in ${job.checkMs.toFixed(0)} ms wall | ${describe(report)}`)
    // A show too short to cover the start before its check ends loads now, with its report (stepJob).
    if (this.show === show) {
      this.report = report
      for (const cb of this.reportListeners) {
        cb(report)
      }
    }
  }

  private finishJob(job: StagedJob, value: {show: CompiledShow; report: SafetyReport; fixes: Map<string, FixResult>} | null, error: string): void {
    if (this.job === job) {
      this.job = null
    }
    const result = this.resultOf(job, value !== null, error, value ? value.show : null, value ? value.report : null)
    const wallMs = result.wallMs
    if (value) {
      const entry = this.library.get(job.id)
      if (entry && entry.show === value.show) {
        entry.fixes = value.fixes
        entry.prepareMs = job.computeMs
      }
      print(
        `${TAG} compiled ${job.id} (staged, budget ${COMPOSE_FRAME_BUDGET_MS} ms per frame): ${job.frames} frames, ${job.chunks} chunks, ` +
          `compute ${job.computeMs.toFixed(1)} ms, longest frame ${job.longestFrameMs.toFixed(1)} ms (${job.longestFrameStage}), ` +
          `most chunk time in a frame ${job.longestChunkSumMs.toFixed(1)} ms (ours ${job.longestOwnChunkSumMs.toFixed(1)} ms; ` +
          `single-chunk engine pause frames ${job.pauseFrames}` +
          (job.pauseFrames > 0 ? `, longest ${job.longestPauseFrameMs.toFixed(1)} ms at ${job.longestPause}` : "") +
          `), most time outside the chunks ${job.longestOutsideMs.toFixed(1)} ms, ` +
          `longest chunk ${job.longestStepMs.toFixed(1)} ms (${job.longestStep}), longest real frame ${job.longestDeltaMs.toFixed(1)} ms, ` +
          `wall ${wallMs.toFixed(0)} ms | slowest chunks: ${job.stats.slowest(5)} | compute by stage: ${job.stats.heaviest(5)} | ` +
          `${value.show.duration} s, active ` +
          value.show.scenes.map((s) => `${s.label} ${s.activeCount}`).join(", ") +
          ` | ${describe(value.report)} | ${value.fixes.size} prepared fixes | playing after ${job.playingMs.toFixed(0)} ms, ` +
          `report after ${job.checkMs.toFixed(0)} ms` +
          (value.show.log.length ? ` | changes: ${value.show.log.join("; ")}` : ""),
      )
      if (this.show === value.show) {
        // Still the loaded, unfixed show: the card's button can use these now.
        this.fixes = value.fixes
        if (this.raised && this.awaitingJobFix) {
          this.awaitingJobFix = false
          this.pendingFix = value.fixes.get(this.raisedFixKey) ?? null
          print(`${TAG} fix ready from the staged job: ${this.pendingFix ? this.pendingFix.change : "none"}`)
          if (this.applyWhenReady) {
            this.applyWhenReady = false
            this.applyActiveFix()
          }
        }
      }
    } else {
      print(`${TAG} staged compile of ${job.id} failed after ${job.frames} frames: ${error}`)
      // A show loaded before its check failed is never kept: the caller falls back.
      const entry = this.library.get(job.id)
      if (entry && entry.report === null) {
        this.library.delete(job.id)
      }
    }
    job.done(result)
  }

  /**
   * Frame 1 of a load: the show at 0:00 on the pad, paused, and the load
   * listeners. Playback starts on a later frame (runPendingStart), so the
   * two halves never share a frame.
   */
  private loadShow(id: ShowId, autoplay: boolean, job: StagedJob | null = null): void {
    const entry = this.library.get(id)
    if (!entry || !this.swarm) {
      print(`${TAG} ERROR: show ${id} is not compiled`)
      return
    }
    const t0 = getRealTimeNanos()
    let mark = t0
    const parts: string[] = []
    const lap = (name: string) => {
      const now = getRealTimeNanos()
      parts.push(`${name} ${((now - mark) / 1e6).toFixed(1)}`)
      mark = now
    }
    this.current = id
    this.show = entry.show
    this.report = entry.report
    this.fixes = entry.fixes
    this.frame = createShowFrame(entry.show)
    this.lastFixResult = null
    this.partial = false
    this.endCheckHold(false)
    this.checkHolds = 0
    this.checkHoldTotalS = 0
    this.resumeAt = -1
    this.rewind(0)
    this.playing = false
    this.pausedBySystem = false
    this.pendingStart = autoplay || job ? {id, autoplay, job, frame: this.frameCount} : null
    lap("state")
    print(
      `${TAG} loaded ${entry.show.title} (${entry.show.duration} s)${autoplay ? ", plays from the next frame" : ""} | ` +
        (entry.report ? describe(entry.report) : "safety check running"),
    )
    for (const cb of this.loadListeners) {
      cb(entry.report)
    }
    lap("load listeners")
    this.changed()
    lap("change listeners")
    const ms = (getRealTimeNanos() - t0) / 1e6
    this.loadTiming = {id, loadMs: ms, loadParts: parts.join(", "), startMs: -1, startParts: "", framesApart: 0}
    print(`${TAG} load step ${id}: ${ms.toFixed(1)} ms (${parts.join(", ")})`)
  }

  /** Moves the clock without playing through it: clears any raised issue and re-arms the issues. */
  private rewind(t: number): void {
    this.t = t
    this.dirty = true
    this.acknowledged.clear()
    this.clearRaised()
  }

  private update(): void {
    if (this.pendingStart && this.pendingStart.frame !== this.frameCount) {
      // Frame 2 of a load takes this frame: no compose chunks in it.
      this.runPendingStart()
    } else {
      this.stepJob()
    }
    if (!this.show || !this.frame) {
      return
    }
    this.stepPendingFix()
    if (this.resumeAt >= 0 && getTime() >= this.resumeAt) {
      this.resumeAt = -1
      this.play()
    }
    if (this.checkHold && this.checkGate() >= this.t + checkAheadS(this.show, this.t)) {
      // The check has moved ahead (or is done): play on.
      this.endCheckHold(true)
      this.playing = true
      this.changed()
    }
    if (this.playing) {
      const prev = this.t
      // Takeoff and landing play at 4x (decision after P5r); show time itself stays real.
      this.t = advanceShowTime(this.show, this.t, getDeltaTime())
      const gate = this.checkGate()
      const hit = this.t > gate ? null : this.issueBetween(prev, this.t)
      if (this.t > gate) {
        // Not checked this far yet, or a broken limit whose card is not ready: hold here.
        this.t = Math.max(prev, gate)
        this.playing = false
        this.startCheckHold(gate)
        this.changed()
      } else if (hit) {
        this.t = hit.time
        this.playing = false
        this.raise(hit)
        this.changed()
      } else if (this.t >= this.show.duration) {
        this.t = this.show.duration
        this.playing = false
        print(`${TAG} ${this.show.title} finished`)
        this.changed()
      }
      if (this.raised && this.playing && this.t > lastTime(this.raised.group)) {
        // Played on past the whole group without a fix: the issue is behind us.
        this.clearRaised()
      }
      this.dirty = true
    }
    this.frameCount++
    if (!this.dirty) {
      return
    }
    // High throttle: draw every second frame while playing; seeks still draw at once.
    if (this.throttle === 2 && this.playing && this.frameCount % 2 === 1) {
      return
    }
    evaluate(this.show, this.t, this.frame)
    this.swarm.applyFrame(this.frame.positions, this.frame.colors, this.frame.ledOn)
    this.dirty = false
  }

  /** First unacknowledged issue with prev < time <= now. Issues are sorted by time. */
  private issueBetween(prev: number, now: number): SafetyIssue | null {
    if (!this.report || this.partial) {
      // Partly fixed: the issues left are on the card and do not stop playback again.
      return null
    }
    for (const issue of this.report.issues) {
      if (issue.time > now) {
        return null
      }
      if (issue.time > prev && !this.acknowledged.has(issue)) {
        return issue
      }
    }
    return null
  }

  private raise(trigger: SafetyIssue): void {
    const report = this.report as SafetyReport
    const key = issueGroupKey(trigger)
    const groups = groupIssues(report)
    const g = groups.find((x) => x.key === key)
    const group = g ? g.issues : [trigger]
    const shown = g ? g.worst : trigger
    for (const i of group) {
      this.acknowledged.add(i)
    }
    // More than one cause in the show: the one button is Fix all.
    const all = groups.length > 1
    this.raised = {shown, trigger, group, groups: groups.length}
    this.pendingFix = null
    this.pendingFixSteps = null
    this.pendingFixMs = 0
    this.pendingFixStats = new ChunkPlanner()
    this.applyWhenReady = false
    this.awaitingJobFix = false
    this.raisedFixKey = all ? FIX_ALL_KEY : key
    if (shown.fix !== null) {
      const prepared = this.fixes.get(this.raisedFixKey)
      if (prepared) {
        this.pendingFix = prepared
      } else if (this.job && this.job.show === this.show && this.job.report === this.report) {
        // The staged job of this show is still preparing its fixes: take its result when it ends.
        this.awaitingJobFix = true
      } else if (this.show) {
        // Not prepared (only after an earlier fix): compute it under the frame budget while the card is up.
        this.pendingFixSteps = all ? fixAllSteps(this.show, report) : applyFixLoopSteps(this.show, report, shown)
      }
    }
    print(
      `${TAG} issue at ${this.clock}: ${shown.type} ${shown.value.toFixed(2)} (limit ${shown.limit}) in ${shown.segmentKind} ` +
        `segment ${shown.segmentIndex}, location (${shown.location.x.toFixed(1)}, ${shown.location.y.toFixed(1)}, ` +
        `${shown.location.z.toFixed(1)}) m, group of ${group.length}, ${groups.length} groups in the show, ` +
        `fix ${all ? "all" : (shown.fix ?? "none")} (${this.pendingFix ? "prepared" : this.awaitingJobFix ? "in the staged job" : "computing"}) -> paused`,
    )
    for (const cb of this.issueListeners) {
      cb(this.raised)
    }
  }

  /** Advances a fix that was not prepared, under the frame budget, while the card is up. */
  private stepPendingFix(): void {
    if (!this.pendingFixSteps) {
      return
    }
    const t0 = getRealTimeNanos()
    for (;;) {
      const c0 = getRealTimeNanos()
      const r = this.pendingFixSteps.next()
      const now = getRealTimeNanos()
      const ms = (now - t0) / 1e6
      if (r.done) {
        this.pendingFixMs += ms
        this.pendingFixSteps = null
        this.pendingFix = r.value
        print(`${TAG} fix ready in ${this.pendingFixMs.toFixed(1)} ms (staged): ${r.value ? r.value.change : "none"}`)
        if (this.applyWhenReady) {
          this.applyWhenReady = false
          this.applyActiveFix()
        }
        return
      }
      const label = r.value as string
      this.pendingFixStats.note(label, (now - c0) / 1e6)
      if (this.pendingFixStats.shouldStop(ms, label, COMPOSE_FRAME_BUDGET_MS)) {
        this.pendingFixMs += ms
        return
      }
    }
  }

  private clearRaised(): void {
    this.pendingFix = null
    this.pendingFixSteps = null
    this.awaitingJobFix = false
    this.applyWhenReady = false
    if (!this.raised) {
      return
    }
    this.raised = null
    for (const cb of this.issueListeners) {
      cb(null)
    }
  }

  /**
   * How far playback may go while the loaded show's check runs: just before
   * the first unchecked part or the first broken limit ahead (its card needs
   * the report). Infinity once the report is ready.
   */
  private checkGate(): number {
    if (!this.show || this.report) {
      return Infinity
    }
    const job = this.job
    if (!job || job.show !== this.show) {
      // A show without a report and without a running check never plays (it is replaced by the caller).
      return this.t
    }
    let gate = job.checkedT
    for (const v of job.violations) {
      if (v > this.t + CHECK_HOLD_EPS_S / 2 && v < gate + CHECK_HOLD_EPS_S) {
        gate = v
      }
    }
    return gate - CHECK_HOLD_EPS_S
  }

  private startCheckHold(gate: number): void {
    if (this.checkHold) {
      return
    }
    this.checkHold = true
    this.checkHoldAt = getTime()
    this.checkHolds++
    print(`${TAG} checking: playback held at ${this.clock} (checked to ${gate.toFixed(2)} s)`)
  }

  /** Ends a hold for the check; `resumed` when the check moved ahead (not a pause or a load). */
  private endCheckHold(resumed: boolean): void {
    if (!this.checkHold) {
      return
    }
    this.checkHold = false
    const held = getTime() - this.checkHoldAt
    this.checkHoldTotalS += held
    print(`${TAG} checking: ${resumed ? "playing on" : "hold ended"} after ${held.toFixed(2)} s at ${this.clock}`)
  }

  private started(): void {
    for (const cb of this.startListeners) {
      cb()
    }
  }

  private seeked(): void {
    for (const cb of this.seekListeners) {
      cb()
    }
  }

  private onSystemPause(): void {
    if (this.isPlaying || this.checkHold) {
      this.pausedBySystem = true
      this.pause()
    }
  }

  private onSystemResume(): void {
    if (this.pausedBySystem) {
      this.pausedBySystem = false
      this.play()
    }
  }

  private onThrottle(level: ThrottleLevel): void {
    this.throttle = level
    this.swarm.setPowerMode(level === 2 ? PowerMode.High : level === 1 ? PowerMode.Medium : PowerMode.Full)
  }

  private changed(): void {
    for (const cb of this.changeListeners) {
      cb()
    }
  }
}

function lastTime(group: SafetyIssue[]): number {
  // A plain loop: this runs every frame while an issue is raised and playing.
  let m = -Infinity
  for (let k = 0; k < group.length; k++) {
    m = Math.max(m, group[k].time)
  }
  return m
}

function describe(report: SafetyReport): string {
  if (report.issues.length === 0) {
    return `safe, closest pass ${report.closestPassM.toFixed(2)} m`
  }
  return (
    `${report.issues.length} issues: ` +
    report.issues.map((i) => `${i.type} ${i.value.toFixed(2)} @${i.time.toFixed(2)} s (${i.fix ?? "no fix"})`).join(", ")
  )
}
