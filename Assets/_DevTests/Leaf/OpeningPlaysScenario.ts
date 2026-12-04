// LEAF scenario "opening-plays" (spec P5 name, written in P2): the play/pause
// button starts and pauses Opening, the time advances only while playing, the
// scene label and clock follow the show, and every press plays the UI tick.

import {Scenario} from "Leaf.lspkg/Scenarios/scenario/Scenario"
import {expect} from "Leaf.lspkg/Utils/common/Expect"
import {sleep} from "Leaf.lspkg/Utils/common/Utils"
import {Copy, Motion} from "../../_Prototype/Scripts/Core/Tokens"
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
    // Takeoff plays at 4x (decision after P5r): about 1 s of playback is 4 s of show time.
    const real0 = getTime()
    const show0 = r.player.time
    await sleep(1000)
    const rate = (r.player.time - show0) / (getTime() - real0)
    expect(r.player.label).toBe(Copy.takeoff)
    expect(rate).toBeGreaterThan(Motion.padPlaybackRate * 0.85)
    expect(rate).toBeLessThan(Motion.padPlaybackRate * 1.15)
    // The clock shows real show time: it ran about 4 s while 1 s passed.
    // UI polish: elapsed at the scrub's left end, the total at its right end.
    expect(r.ui.clockText).toBe(r.player.clock)
    expect(r.ui.clockText.endsWith(" / 1:36")).toBe(true) // 96 s with the logo scene (P6; was 1:18)
    expect(r.timeLabel.text).toBe(r.player.clockEnds.elapsed)
    const t1 = r.player.time
    expect(t1 - t0).toBeGreaterThan(3)
    // UI polish: the eyebrow reads "OPENING · 4×" over the title "Takeoff"; the safe verdict stays on the pill.
    await labelSettled(r)
    expect(r.ui.eyebrow).toBe(Copy.eyebrow("OPENING", Copy.eyebrowPad))
    expect(r.sceneLabel.text).toBe(r.ui.eyebrow)
    expect(r.ui.title).toBe(Copy.titleTakeoff)
    expect(r.ui.pillState.text.startsWith("Safe · ")).toBe(true)
    expect(r.ui.pillState.token).toBe("safe")

    await hand.press(CONTROL.play)
    expect(r.player.isPlaying).toBe(false)
    const t2 = r.player.time
    await sleep(800)
    expect(r.player.time).toBe(t2)

    expect(r.audio.tickCount - ticks0).toBe(2)
    print(
      `[LEAF opening-plays] takeoff rate ${rate.toFixed(2)}x of real time, played ${(t2 - t0).toFixed(2)} s of show time, ` +
        `eyebrow "${r.ui.eyebrow}", title "${r.ui.title}", pill "${r.ui.pillState.text}", clock ${r.ui.clockText}, ticks +${r.audio.tickCount - ticks0}`,
    )
  }
}
