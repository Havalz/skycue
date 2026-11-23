// ShowPlayer (spec v1, sections 6 and 10, P2 and P3).
//
// Owns the compiled shows, their safety reports and the show clock. Every
// frame it evaluates the show at the current time (Core/Evaluate, a pure
// function of t) and hands the result to the SwarmRenderer. Scrubbing is exact
// because nothing depends on earlier frames.
//
// It pauses while the System Menu is open and resumes after, and lowers the
// swarm's glow cost while the device throttles (SystemEvents). At High
// throttle it also draws the swarm every second frame; the clock keeps real
// time either way.
//
// Safety (P3): every show is checked once after compiling. When playback
// reaches an issue, the player pauses there and raises it (the SafetyView
// shows the ring, leader line and card). Issues with the same cause (same
// type and the same fix target) form one group: the card shows the worst of
// them, and none of them stops playback again until the clock goes back.
// The fix for the raised issue is computed one frame after it is raised, so
// the press only swaps the show. After a fix the show plays on once the
// resolve ripple has finished. Loading a show restores the original, unfixed
// version so the demo can be repeated.
//
// Crossfire is dev only: it loads only when `devPresets` is on (compiled on
// first use) and never appears in the console.

import {type CompiledShow, type CompileOptions, compileShow} from "../Core/Compiler"
import {type ShowFrame, clampTime, createShowFrame, evaluate, formatClockPair, sceneLabelAt} from "../Core/Evaluate"
import {type FixResult, applyFix} from "../Core/Fixes"
import {CROSSFIRE, CROSSFIRE_NAIVE_OPTIONS, CROSSFIRE_OPTIONS, PRESETS, PRESET_IDS, type PresetId} from "../Core/Presets"
import {type SafetyIssue, type SafetyReport, checkShow} from "../Core/Safety"
import type {ShowSpec} from "../Core/ShowSpec"
import * as Theme from "./SkycueTheme"
import {PowerMode, SwarmRenderer} from "./SwarmRenderer"
import {SystemEvents, type ThrottleLevel} from "./SystemEvents"

const TAG = "[ShowPlayer]"

/** Dev shows (DEV flag only): Crossfire, and Crossfire with the optimal assignment turned off. */
export type DevShowId = "crossfire" | "crossfireNaive"
export type ShowId = PresetId | DevShowId

const DEV_SHOWS: Record<DevShowId, {spec: ShowSpec; options: CompileOptions}> = {
  crossfire: {spec: CROSSFIRE, options: CROSSFIRE_OPTIONS},
  crossfireNaive: {spec: CROSSFIRE, options: CROSSFIRE_NAIVE_OPTIONS},
}

interface LibraryEntry {
  show: CompiledShow
  report: SafetyReport
  compileMs: number
  checkMs: number
}

/** A raised issue: the one that stopped playback and the worst of its group (shown on the card). */
export interface RaisedIssue {
  /** Worst issue of the group: ring location, card values, fix. */
  shown: SafetyIssue
  /** The issue whose time playback reached. */
  trigger: SafetyIssue
  /** Every issue with the same cause. */
  group: SafetyIssue[]
}

@component
export class ShowPlayer extends BaseScriptComponent {
  @input swarm: SwarmRenderer
  @input systemEvents: SystemEvents

  /** DEV flag: allows the Crossfire dev shows (loadDev). Off in the product. */
  @input devPresets: boolean = false

  private readonly library = new Map<ShowId, LibraryEntry>()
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

  private raised: RaisedIssue | null = null
  private readonly acknowledged = new Set<SafetyIssue>()
  private pendingFix: FixResult | null = null
  private pendingFixMs = 0
  private computeFixNextFrame = false
  private lastFixResult: FixResult | null = null
  private resumeAt = -1

  private readonly changeListeners: Array<() => void> = []
  private readonly startListeners: Array<() => void> = []
  private readonly issueListeners: Array<(issue: RaisedIssue | null) => void> = []
  private readonly fixListeners: Array<(fix: FixResult) => void> = []
  private readonly loadListeners: Array<(report: SafetyReport) => void> = []

  onAwake(): void {
    this.createEvent("OnStartEvent").bind(() => this.start())
    this.createEvent("UpdateEvent").bind(() => this.update())
  }

  // ------------------------------------------------------------ public API

  /** The loaded show's id (a preset, or a dev show). */
  get presetId(): ShowId {
    return this.current
  }

  get compiled(): CompiledShow | null {
    return this.show
  }

  /** Safety report of the loaded show (after any fix). */
  get safety(): SafetyReport | null {
    return this.report
  }

  /** The issue currently raised (ring and card visible), or null. */
  get activeIssue(): RaisedIssue | null {
    return this.raised
  }

  /** The most recent fix applied since the show was loaded, or null. */
  get lastFix(): FixResult | null {
    return this.lastFixResult
  }

  get isPlaying(): boolean {
    return this.playing
  }

  get time(): number {
    return this.t
  }

  get duration(): number {
    return this.show ? this.show.duration : 0
  }

  /** Scene label for the console (Copy table, spec section 3). */
  get label(): string {
    return this.show ? sceneLabelAt(this.show, this.t) : ""
  }

  /** Elapsed and total, "0:31 / 1:12". */
  get clock(): string {
    return formatClockPair(this.t, this.duration)
  }

  compileTimeMs(id: ShowId): number {
    return this.library.get(id)?.compileMs ?? -1
  }

  checkTimeMs(id: ShowId): number {
    return this.library.get(id)?.checkMs ?? -1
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

  /** Runs right after a fix replaced the show. */
  onFix(cb: (fix: FixResult) => void): void {
    this.fixListeners.push(cb)
  }

  /** Runs after a show is loaded, with its safety report. */
  onLoad(cb: (report: SafetyReport) => void): void {
    this.loadListeners.push(cb)
  }

  /** Loads a preset at t = 0 (on the pad), original and unfixed. Plays it when `autoplay` is set. */
  load(id: PresetId, autoplay: boolean): void {
    this.loadShow(id, autoplay)
  }

  /** Loads a dev show. Only works when the DEV flag (devPresets) is on; compiles it on first use. */
  loadDev(id: DevShowId, autoplay: boolean): void {
    if (!this.devPresets) {
      print(`${TAG} ERROR: dev show ${id} needs the devPresets flag`)
      return
    }
    if (!this.library.has(id)) {
      this.compile(id, DEV_SHOWS[id].spec, DEV_SHOWS[id].options)
    }
    this.loadShow(id, autoplay)
  }

  play(): void {
    if (!this.show || this.playing) {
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
    if (!this.playing) {
      return
    }
    this.playing = false
    this.changed()
  }

  togglePlay(): void {
    if (this.playing) {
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
    this.playing = true
    this.pausedBySystem = false
    this.started()
    this.changed()
  }

  /** Jumps to a time without changing play state. Exact: evaluate() is a pure function of t. */
  seek(t: number): void {
    if (!this.show) {
      return
    }
    this.rewind(clampTime(this.show, t))
    this.changed()
  }

  /**
   * Applies the fix for the raised issue: the show and report are replaced
   * (only the affected parts were recompiled and checked again), the clock
   * keeps the same progress through the current segment, and the show plays
   * on after the resolve ripple. Returns null when the issue has no fix.
   */
  applyActiveFix(): FixResult | null {
    const raised = this.raised
    if (!raised || !this.show || !this.report || raised.shown.fix === null) {
      return null
    }
    let fix = this.pendingFix
    let ms = this.pendingFixMs
    if (!fix) {
      const t0 = getRealTimeNanos()
      fix = applyFix(this.show, this.report, raised.shown)
      ms = (getRealTimeNanos() - t0) / 1e6
    }
    if (!fix) {
      return null
    }
    const seg = fix.show.segments[raised.trigger.segmentIndex]
    this.show = fix.show
    this.report = fix.report
    this.frame = createShowFrame(fix.show)
    this.t = clampTime(fix.show, seg.t0 + raised.trigger.u * (seg.t1 - seg.t0))
    this.dirty = true
    this.lastFixResult = fix
    this.clearRaised()
    this.acknowledged.clear()
    print(
      `${TAG} fix: ${fix.change} | recompile + recheck ${ms.toFixed(1)} ms, rechecked segments ${fix.rechecked.join(",")} | ` +
        `issues ${fix.report.issues.length}, closest pass ${fix.report.closestPassM.toFixed(2)} m, duration ${fix.show.duration} s`,
    )
    for (const cb of this.fixListeners) {
      cb(fix)
    }
    // The show plays on once the green ripple has played.
    this.resumeAt = getTime() + Theme.MotionS.resolveRipple
    this.changed()
    return fix
  }

  // ------------------------------------------------------------ internals

  private start(): void {
    if (!this.swarm || !this.systemEvents) {
      print(`${TAG} ERROR: swarm or systemEvents input is not wired`)
      return
    }
    for (const id of PRESET_IDS) {
      this.compile(id, PRESETS[id], {})
    }
    this.systemEvents.onPause(() => this.onSystemPause())
    this.systemEvents.onResume(() => this.onSystemResume())
    this.systemEvents.onThrottle((level) => this.onThrottle(level))
    this.load("opening", false)
  }

  private compile(id: ShowId, spec: ShowSpec, options: CompileOptions): void {
    const t0 = getRealTimeNanos()
    const show = compileShow(spec, options)
    const t1 = getRealTimeNanos()
    const report = checkShow(show)
    const t2 = getRealTimeNanos()
    const entry = {show, report, compileMs: (t1 - t0) / 1e6, checkMs: (t2 - t1) / 1e6}
    this.library.set(id, entry)
    print(
      `${TAG} compiled ${id}: ${entry.compileMs.toFixed(1)} ms, checked ${entry.checkMs.toFixed(1)} ms ` +
        `(${report.samples} samples), ${show.duration} s, active ` +
        show.scenes.map((s) => `${s.label} ${s.activeCount}`).join(", ") +
        ` | ${describe(report)}` +
        (show.log.length ? ` | changes: ${show.log.join("; ")}` : ""),
    )
  }

  private loadShow(id: ShowId, autoplay: boolean): void {
    const entry = this.library.get(id)
    if (!entry || !this.swarm) {
      print(`${TAG} ERROR: show ${id} is not compiled`)
      return
    }
    this.current = id
    this.show = entry.show
    this.report = entry.report
    this.frame = createShowFrame(entry.show)
    this.lastFixResult = null
    this.resumeAt = -1
    this.rewind(0)
    this.playing = autoplay
    this.pausedBySystem = false
    print(`${TAG} loaded ${entry.show.title} (${entry.show.duration} s)${autoplay ? ", playing" : ""} | ${describe(entry.report)}`)
    for (const cb of this.loadListeners) {
      cb(entry.report)
    }
    if (autoplay) {
      this.started()
    }
    this.changed()
  }

  /** Moves the clock without playing through it: clears any raised issue and re-arms the issues. */
  private rewind(t: number): void {
    this.t = t
    this.dirty = true
    this.acknowledged.clear()
    this.clearRaised()
  }

  private update(): void {
    if (!this.show || !this.frame) {
      return
    }
    if (this.computeFixNextFrame) {
      this.computeFixNextFrame = false
      this.precomputeFix()
    }
    if (this.resumeAt >= 0 && getTime() >= this.resumeAt) {
      this.resumeAt = -1
      this.play()
    }
    if (this.playing) {
      const prev = this.t
      this.t += getDeltaTime()
      const hit = this.issueBetween(prev, this.t)
      if (hit) {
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
    if (!this.report) {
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
    const group = report.issues.filter((i) => sameCause(i, trigger))
    let shown = group[0]
    for (const i of group) {
      if (trigger.type === "speed" ? i.value > shown.value : i.value < shown.value) {
        shown = i
      }
    }
    for (const i of group) {
      this.acknowledged.add(i)
    }
    this.raised = {shown, trigger, group}
    this.pendingFix = null
    this.computeFixNextFrame = shown.fix !== null
    print(
      `${TAG} issue at ${this.clock}: ${shown.type} ${shown.value.toFixed(2)} (limit ${shown.limit}) in ${shown.segmentKind} ` +
        `segment ${shown.segmentIndex}, location (${shown.location.x.toFixed(1)}, ${shown.location.y.toFixed(1)}, ` +
        `${shown.location.z.toFixed(1)}) m, group of ${group.length}, fix ${shown.fix ?? "none"} -> paused`,
    )
    for (const cb of this.issueListeners) {
      cb(this.raised)
    }
  }

  /** Computes the fix while the card is up, so the press only swaps the show. */
  private precomputeFix(): void {
    const raised = this.raised
    if (!raised || !this.show || !this.report) {
      return
    }
    const t0 = getRealTimeNanos()
    this.pendingFix = applyFix(this.show, this.report, raised.shown)
    this.pendingFixMs = (getRealTimeNanos() - t0) / 1e6
    print(`${TAG} fix ready in ${this.pendingFixMs.toFixed(1)} ms: ${this.pendingFix ? this.pendingFix.change : "none"}`)
  }

  private clearRaised(): void {
    this.pendingFix = null
    this.computeFixNextFrame = false
    if (!this.raised) {
      return
    }
    this.raised = null
    for (const cb of this.issueListeners) {
      cb(null)
    }
  }

  private started(): void {
    for (const cb of this.startListeners) {
      cb()
    }
  }

  private onSystemPause(): void {
    if (this.playing) {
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

/** Same cause: same type and the same fix target (or, without a fix, the same segment). */
function sameCause(a: SafetyIssue, b: SafetyIssue): boolean {
  if (a.type !== b.type || a.fix !== b.fix) {
    return false
  }
  return a.fix !== null ? a.fixSceneIndex === b.fixSceneIndex : a.segmentIndex === b.segmentIndex
}

function lastTime(group: SafetyIssue[]): number {
  return group.reduce((m, i) => Math.max(m, i.time), -Infinity)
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
