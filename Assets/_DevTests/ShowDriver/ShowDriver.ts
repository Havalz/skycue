// Dev test (P2): puts the show at a fixed time for screenshots and captures.
//
// Two frames after start (so ShowPlayer has compiled), it loads a preset and
// seeks to `seekS`, paused unless `play` is set. Used for the HELLO readability
// before/after screenshots. With `frames` set (comma-separated show times), it
// holds the first one and steps to the next on every key press, for the short
// capture. Keep the object disabled.

import {ShowPlayer} from "../../_Prototype/Scripts/Lens/ShowPlayer"
import type {PresetId} from "../../_Prototype/Scripts/Core/Presets"

const TAG = "[ShowDriver]"

@component
export class ShowDriver extends BaseScriptComponent {
  @input player: ShowPlayer

  @input
  @hint("opening or celebration")
  preset: string = "opening"

  /** Show time to seek to, seconds. Opening: HELLO holds from 28 to 34 s. */
  @input seekS: number = 31

  /** Keep playing from `seekS` instead of holding the frame. */
  @input play: boolean = false

  /** Optional capture list, e.g. "0,4,8"; overrides `seekS` and steps on key press. */
  @input frames: string = ""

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
      const id = (this.preset === "celebration" ? "celebration" : "opening") as PresetId
      this.player.load(id, false)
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

  private showFrame(): void {
    const t = this.times[this.index]
    this.player.seek(t)
    print(`${TAG} frame ${this.index + 1}/${this.times.length} at ${t} s: "${this.player.label}"`)
  }
}
