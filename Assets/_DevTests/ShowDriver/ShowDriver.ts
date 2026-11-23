// Dev test (P2, P3): puts the show at a fixed time for screenshots and captures.
//
// Two frames after start (so ShowPlayer has compiled), it loads a show and
// seeks to `seekS`, paused unless `play` is set. Used for the HELLO readability
// before/after screenshots. With `frames` set (comma-separated show times), it
// holds the first one and steps to the next on every key press, for the short
// capture. P3: `preset` may also be a dev show (crossfire, crossfireNaive; this
// turns the player's DEV flag on), and with `fixAfterS` >= 0 it applies the fix
// that many seconds after an issue is raised, then pauses `holdAfterFixS`
// seconds later, for the before/after safety screenshots. Keep the object
// disabled.

import {type DevShowId, ShowPlayer} from "../../_Prototype/Scripts/Lens/ShowPlayer"
import type {PresetId} from "../../_Prototype/Scripts/Core/Presets"

const TAG = "[ShowDriver]"

@component
export class ShowDriver extends BaseScriptComponent {
  @input player: ShowPlayer

  @input
  @hint("opening, celebration, crossfire or crossfireNaive")
  preset: string = "opening"

  /** Show time to seek to, seconds. Opening: HELLO holds from 28 to 34 s. */
  @input seekS: number = 31

  /** Keep playing from `seekS` instead of holding the frame. */
  @input play: boolean = false

  /** Optional capture list, e.g. "0,4,8"; overrides `seekS` and steps on key press. */
  @input frames: string = ""

  /** Applies the fix this many seconds after an issue is raised (-1: never). */
  @input fixAfterS: number = -1

  /** Pauses this many seconds after the fix (-1: let it play on). */
  @input holdAfterFixS: number = -1

  private times: number[] = []
  private index = 0

  onAwake(): void {
    let frames = 0
    const ev = this.createEvent("UpdateEvent")
    ev.bind(() => {
      if (++frames < 2) {
        return
      }
      ev.enabled = false
      const id = this.preset
      if (id === "crossfire" || id === "crossfireNaive") {
        this.player.devPresets = true
        this.player.loadDev(id as DevShowId, false)
      } else {
        this.player.load((id === "celebration" ? "celebration" : "opening") as PresetId, false)
      }
      if (this.fixAfterS >= 0) {
        this.armFix()
      }
      this.times = this.frames
        .split(",")
        .map((x) => parseFloat(x))
        .filter((x) => !isNaN(x))
      if (this.times.length > 0) {
        this.showFrame()
        this.createEvent("KeyPressEvent").bind(() => {
          this.index = Math.min(this.index + 1, this.times.length - 1)
          this.showFrame()
        })
        return
      }
      this.player.seek(this.seekS)
      if (this.play) {
        this.player.play()
      }
      print(`${TAG} ${id} at ${this.player.clock} (${this.seekS} s): "${this.player.label}"${this.play ? ", playing" : ", held"}`)
    })
  }

  private armFix(): void {
    const fixEv = this.createEvent("DelayedCallbackEvent")
    const holdEv = this.createEvent("DelayedCallbackEvent")
    fixEv.bind(() => {
      const fix = this.player.applyActiveFix()
      print(`${TAG} fix applied at ${this.player.clock}: ${fix ? fix.change : "none"}`)
      if (fix && this.holdAfterFixS >= 0) {
        holdEv.reset(this.holdAfterFixS)
      }
    })
    holdEv.bind(() => {
      this.player.pause()
      print(`${TAG} held after fix at ${this.player.clock}: "${this.player.label}"`)
    })
    this.player.onIssue((issue) => {
      if (issue) {
        fixEv.reset(this.fixAfterS)
      }
    })
  }

  private showFrame(): void {
    const t = this.times[this.index]
    this.player.seek(t)
    print(`${TAG} frame ${this.index + 1}/${this.times.length} at ${t} s: "${this.player.label}"`)
  }
}
