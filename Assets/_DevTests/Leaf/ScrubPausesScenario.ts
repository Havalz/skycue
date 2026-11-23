// LEAF scenario "scrub-pauses" (spec P5 name, written in P2): dragging the
// scrub slider pauses playback (isDragging), moves show time with the knob,
// and resumes playback on release from where the knob was let go, because the
// show was playing before. Released at the very end, the show stays finished
// instead of restarting (P2 bug found by this scenario).

import {Scenario} from "Leaf.lspkg/Scenarios/scenario/Scenario"
import {expect} from "Leaf.lspkg/Utils/common/Expect"
import {sleep} from "Leaf.lspkg/Utils/common/Utils"
import {CONTROL, ConsoleInteractor, ready} from "./ConsoleRig"

@component
export class ScrubPausesScenario extends Scenario {
  async run(): Promise<void> {
    const r = await ready()
    const hand = new ConsoleInteractor()
    if (!r.player.isPlaying) {
      await hand.press(CONTROL.play)
    }
    await sleep(1000)
    expect(r.player.isPlaying).toBe(true)
    const tBefore = r.player.time
    const ticks0 = r.audio.tickCount

    const drag = hand.startScrub(0.05, 1500)
    await sleep(900)
    const midScrubbing = r.ui.isScrubbing
    const midPlaying = r.player.isPlaying
    const tMid = r.player.time
    await drag
    await sleep(300)
    const tAfter = r.player.time

    expect(midScrubbing).toBe(true)
    expect(midPlaying).toBe(false)
    // The knob moved right, so show time jumped well past normal playback.
    expect(tMid - tBefore).toBeGreaterThan(3)
    expect(r.ui.isScrubbing).toBe(false)
    expect(r.player.isPlaying).toBe(true)
    // Playback resumes from the release point: no jump back toward the start.
    expect(tAfter).toBeGreaterThan(tMid)
    expect(tAfter < r.player.duration).toBe(true)
    expect(r.audio.tickCount - ticks0).toBeGreaterThan(0)

    // Overshoot to the very end and release: the show stays finished, paused.
    await hand.startScrub(0.6, 800)
    await sleep(300)
    const tEnd = r.player.time
    expect(tEnd).toBeCloseTo(r.player.duration, 2)
    expect(r.player.isPlaying).toBe(false)
    print(
      `[LEAF scrub-pauses] before ${tBefore.toFixed(2)} s, mid-drag ${tMid.toFixed(2)} s (playing ${midPlaying}), ` +
        `after release ${tAfter.toFixed(2)} s (playing true), released at end ${tEnd.toFixed(2)} s (playing ${r.player.isPlaying}), ` +
        `ticks +${r.audio.tickCount - ticks0}`,
    )
  }
}
