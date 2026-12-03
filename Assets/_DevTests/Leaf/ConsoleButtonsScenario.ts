// LEAF scenario "console-buttons" (P2): restart returns to the pad and plays,
// the preset chips switch shows exclusively, every press ticks, and the
// console dims to 50 % after 4 s without hover during playback and comes back
// on hover.

import {Scenario} from "Leaf.lspkg/Scenarios/scenario/Scenario"
import {findInteractableByName} from "Leaf.lspkg/Interactors/InteractableUtils"
import {expect} from "Leaf.lspkg/Utils/common/Expect"
import {sleep} from "Leaf.lspkg/Utils/common/Utils"
import {Copy, Motion} from "../../_Prototype/Scripts/Core/Tokens"
import {CONTROL, ConsoleInteractor, ready} from "./ConsoleRig"

@component
export class ConsoleButtonsScenario extends Scenario {
  async run(): Promise<void> {
    const r = await ready()
    const hand = new ConsoleInteractor()
    const ticks0 = r.audio.tickCount
    let presses = 0

    // Restart: back to t = 0 and playing.
    if (!r.player.isPlaying) {
      await hand.press(CONTROL.play)
      presses++
    }
    await sleep(1500)
    const beforeRestart = r.player.time
    expect(beforeRestart).toBeGreaterThan(1)
    await hand.press(CONTROL.restart)
    presses++
    expect(r.player.isPlaying).toBe(true)
    // Back near 0:00: within 1 s of playback, which is 4 s of show time in takeoff (4x, decision after P5r).
    expect(r.player.time < Math.min(beforeRestart, Motion.padPlaybackRate * 1)).toBe(true)

    // Chips: Celebration, then back to Opening.
    await hand.press(CONTROL.celebration)
    presses++
    await sleep(300)
    expect(r.player.presetId).toBe("celebration")
    expect(r.player.isPlaying).toBe(true)
    expect(r.player.duration).toBe(84)
    expect(r.sceneLabel.text).toBe(Copy.takeoff)
    await hand.press(CONTROL.opening)
    presses++
    await sleep(300)
    expect(r.player.presetId).toBe("opening")
    expect(r.player.duration).toBe(96) // with the logo scene (P6; was 78)

    expect(r.audio.tickCount - ticks0).toBe(presses)

    // Auto-dim: no hover for 4 s during playback -> 50 %; hover -> 100 %.
    await sleep(4800)
    const dimmed = r.ui.opacityNow
    const play = findInteractableByName(CONTROL.play, undefined, true)
    if (!play) {
      throw new Error("PlayPause not found")
    }
    const hover = hand.hover(play, 1200)
    await sleep(600)
    const hovered = r.ui.opacityNow
    await hover
    expect(dimmed).toBeCloseTo(0.5, 2)
    expect(hovered).toBeCloseTo(1, 2)
    print(`[LEAF console-buttons] presses ${presses}, ticks +${r.audio.tickCount - ticks0}, dimmed ${dimmed.toFixed(2)}, on hover ${hovered.toFixed(2)}`)
  }
}
