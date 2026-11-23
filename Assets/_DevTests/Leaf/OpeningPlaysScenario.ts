// LEAF scenario "opening-plays" (spec P5 name, written in P2): the play/pause
// button starts and pauses Opening, the time advances only while playing, the
// scene label and clock follow the show, and every press plays the UI tick.

import {Scenario} from "Leaf.lspkg/Scenarios/scenario/Scenario"
import {expect} from "Leaf.lspkg/Utils/common/Expect"
import {sleep} from "Leaf.lspkg/Utils/common/Utils"
import {CONTROL, ConsoleInteractor, labelSettled, ready} from "./ConsoleRig"

@component
export class OpeningPlaysScenario extends Scenario {
  async run(): Promise<void> {
    const r = await ready()
    const hand = new ConsoleInteractor()
    if (r.player.presetId !== "opening") {
      await hand.press(CONTROL.opening)
    }
    if (r.player.isPlaying) {
      await hand.press(CONTROL.play)
    }
    const ticks0 = r.audio.tickCount
    const t0 = r.player.time

    await hand.press(CONTROL.play)
    expect(r.player.isPlaying).toBe(true)
    await sleep(2000)
    const t1 = r.player.time
    expect(t1 - t0).toBeGreaterThan(1.5)
    // Loading Opening shows "Safe · closest pass …" for 3 s first.
    await labelSettled(r)
    expect(r.sceneLabel.text).toBe(r.player.label)
    expect(r.sceneLabel.text).toBe("Takeoff")
    expect(r.timeLabel.text).toBe(r.player.clock)
    expect(r.timeLabel.text.endsWith(" / 1:18")).toBe(true)

    await hand.press(CONTROL.play)
    expect(r.player.isPlaying).toBe(false)
    const t2 = r.player.time
    await sleep(800)
    expect(r.player.time).toBe(t2)

    expect(r.audio.tickCount - ticks0).toBe(2)
    print(`[LEAF opening-plays] played ${(t2 - t0).toFixed(2)} s, label "${r.sceneLabel.text}", clock ${r.timeLabel.text}, ticks +${r.audio.tickCount - ticks0}`)
  }
}
