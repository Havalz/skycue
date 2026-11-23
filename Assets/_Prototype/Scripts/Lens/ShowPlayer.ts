// ShowPlayer (spec v1, section 10, P2).
//
// Owns the compiled presets and the show clock. Every frame it evaluates the
// show at the current time (Core/Evaluate, a pure function of t) and hands the
// result to the SwarmRenderer. Scrubbing is exact because nothing depends on
// earlier frames.
//
// It pauses while the System Menu is open and resumes after, and lowers the
// swarm's glow cost while the device throttles (SystemEvents). At High
// throttle it also draws the swarm every second frame; the clock keeps real
// time either way.
//
// Both presets are compiled once at start so a chip press switches instantly;
// compile times are logged for the P2 benchmark.

import {type CompiledShow, compileShow} from "../Core/Compiler"
import {type ShowFrame, clampTime, createShowFrame, evaluate, formatClock, sceneLabelAt} from "../Core/Evaluate"
import {PRESETS, PRESET_IDS, type PresetId} from "../Core/Presets"
import {PowerMode, SwarmRenderer} from "./SwarmRenderer"
import {SystemEvents, type ThrottleLevel} from "./SystemEvents"

const TAG = "[ShowPlayer]"

@component
export class ShowPlayer extends BaseScriptComponent {
  @input swarm: SwarmRenderer
  @input systemEvents: SystemEvents

  private readonly shows = new Map<PresetId, CompiledShow>()
  private readonly compileMs = new Map<PresetId, number>()
  private current: PresetId = "opening"
  private show: CompiledShow | null = null
  private frame: ShowFrame | null = null
  private t = 0
  private playing = false
  private dirty = true
  private pausedBySystem = false
  private throttle: ThrottleLevel = 0
  private frameCount = 0
  private readonly changeListeners: Array<() => void> = []

  onAwake(): void {
    this.createEvent("OnStartEvent").bind(() => this.start())
    this.createEvent("UpdateEvent").bind(() => this.update())
  }

  // ------------------------------------------------------------ public API

  get presetId(): PresetId {
    return this.current
  }

  get compiled(): CompiledShow | null {
    return this.show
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

  get clock(): string {
    return formatClock(this.t)
  }

  compileTimeMs(id: PresetId): number {
    return this.compileMs.get(id) ?? -1
  }

  /** Runs whenever play state, preset or time jumps (not every playback frame). */
  onChange(cb: () => void): void {
    this.changeListeners.push(cb)
  }

  /** Loads a preset at t = 0 (on the pad). Plays it when `autoplay` is set. */
  load(id: PresetId, autoplay: boolean): void {
    const show = this.shows.get(id)
    if (!show || !this.swarm) {
      print(`${TAG} ERROR: preset ${id} is not compiled`)
      return
    }
    this.current = id
    this.show = show
    this.frame = createShowFrame(show)
    this.t = 0
    this.playing = autoplay
    this.pausedBySystem = false
    this.dirty = true
    print(`${TAG} loaded ${show.title} (${show.duration} s)${autoplay ? ", playing" : ""}`)
    this.changed()
  }

  play(): void {
    if (!this.show || this.playing) {
      return
    }
    if (this.t >= this.show.duration) {
      this.t = 0
      this.dirty = true
    }
    this.playing = true
    this.pausedBySystem = false
    this.changed()
  }

  pause(): void {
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
    this.t = 0
    this.dirty = true
    this.playing = true
    this.pausedBySystem = false
    this.changed()
  }

  /** Jumps to a time without changing play state. Exact: evaluate() is a pure function of t. */
  seek(t: number): void {
    if (!this.show) {
      return
    }
    this.t = clampTime(this.show, t)
    this.dirty = true
    this.changed()
  }

  // ------------------------------------------------------------ internals

  private start(): void {
    if (!this.swarm || !this.systemEvents) {
      print(`${TAG} ERROR: swarm or systemEvents input is not wired`)
      return
    }
    for (const id of PRESET_IDS) {
      const t0 = getRealTimeNanos()
      const show = compileShow(PRESETS[id])
      const ms = (getRealTimeNanos() - t0) / 1e6
      this.shows.set(id, show)
      this.compileMs.set(id, ms)
      print(
        `${TAG} compiled ${show.title}: ${ms.toFixed(1)} ms, ${show.duration} s, active ` +
          show.scenes.map((s) => `${s.label} ${s.activeCount}`).join(", ") +
          (show.log.length ? ` | changes: ${show.log.join("; ")}` : ""),
      )
    }
    this.systemEvents.onPause(() => this.onSystemPause())
    this.systemEvents.onResume(() => this.onSystemResume())
    this.systemEvents.onThrottle((level) => this.onThrottle(level))
    this.load("opening", false)
  }

  private update(): void {
    if (!this.show || !this.frame) {
      return
    }
    if (this.playing) {
      this.t += getDeltaTime()
      if (this.t >= this.show.duration) {
        this.t = this.show.duration
        this.playing = false
        print(`${TAG} ${this.show.title} finished`)
        this.changed()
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
