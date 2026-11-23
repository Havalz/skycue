// SystemEvents (spec v1, sections 9 and 10, P2).
//
// One place for the device events the show must respect:
//   - System Menu: OnPauseEvent / OnResumeEvent (the Palm UI menu button). The
//     Lens keeps running while paused, but hand input goes to the system
//     overlay, so the show pauses and resumes with it.
//   - Power: SnapOS.onThrottleStateChanged (Dynamic Power Manager). The swarm
//     reduces its glow cost while the device throttles.
// Both are official Lens APIs. The throttle event is marked wearable-only, so
// it may be missing in the Lens Studio preview; that is logged, not an error.
//
// The emit* methods are public so a dev test (_DevTests/SystemSim) can drive
// the same code paths in the preview, where neither event can be triggered.

export type ThrottleLevel = 0 | 1 | 2

const TAG = "[SystemEvents]"

@component
export class SystemEvents extends BaseScriptComponent {
  private readonly pauseListeners: Array<() => void> = []
  private readonly resumeListeners: Array<() => void> = []
  private readonly throttleListeners: Array<(level: ThrottleLevel) => void> = []
  private level: ThrottleLevel = 0
  private throttleAvailable = false

  onAwake(): void {
    this.createEvent("OnPauseEvent").bind(() => this.emitPause("System Menu opened"))
    this.createEvent("OnResumeEvent").bind(() => this.emitResume("System Menu closed"))
    this.createEvent("OnStartEvent").bind(() => this.subscribeThrottle())
  }

  /** True when SnapOS.onThrottleStateChanged exists in this runtime. */
  get throttleEventAvailable(): boolean {
    return this.throttleAvailable
  }

  get throttleLevel(): ThrottleLevel {
    return this.level
  }

  onPause(cb: () => void): void {
    this.pauseListeners.push(cb)
  }

  onResume(cb: () => void): void {
    this.resumeListeners.push(cb)
  }

  /** Called with the current level right away, then on every change. */
  onThrottle(cb: (level: ThrottleLevel) => void): void {
    this.throttleListeners.push(cb)
    cb(this.level)
  }

  emitPause(reason: string): void {
    print(`${TAG} pause: ${reason}`)
    for (const cb of this.pauseListeners) {
      cb()
    }
  }

  emitResume(reason: string): void {
    print(`${TAG} resume: ${reason}`)
    for (const cb of this.resumeListeners) {
      cb()
    }
  }

  emitThrottle(level: ThrottleLevel, reason: string): void {
    if (level === this.level) {
      return
    }
    this.level = level
    print(`${TAG} throttle level ${level}: ${reason}`)
    for (const cb of this.throttleListeners) {
      cb(level)
    }
  }

  private subscribeThrottle(): void {
    try {
      const os: any = typeof SnapOS !== "undefined" ? SnapOS : undefined
      const event = os ? os.onThrottleStateChanged : undefined
      if (!event || typeof event.add !== "function") {
        print(`${TAG} SnapOS.onThrottleStateChanged is not available in this runtime (preview); throttle handling waits for a device`)
        return
      }
      event.add((state: ThrottleState) => {
        const level: ThrottleLevel = state.mode === ThrottleMode.High ? 2 : state.mode === ThrottleMode.Medium ? 1 : 0
        this.emitThrottle(level, `SnapOS throttle mode ${state.mode}, frame factor ${state.frameFactor}`)
      })
      this.throttleAvailable = true
      print(`${TAG} subscribed to SnapOS.onThrottleStateChanged`)
    } catch (e) {
      print(`${TAG} SnapOS.onThrottleStateChanged could not be subscribed: ${e}`)
    }
  }
}
