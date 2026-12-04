// LEAF scenario "console-buttons" (P2; Sky view replaced Restart, spec
// section 13): play at the end of a show restarts it from the pad,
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

    // Play at the end of a show restarts it (Restart became Sky, spec section 13).
    r.player.seek(r.player.duration)
    r.player.pause()
    await sleep(200)
    expect(r.player.time).toBe(r.player.duration)
    expect(r.player.isPlaying).toBe(false)
    await hand.press(CONTROL.play)
    presses++
    expect(r.player.isPlaying).toBe(true)
    // Back near 0:00: within 1 s of playback, which is 4 s of show time in takeoff (4x, decision after P5r).
    expect(r.player.time < Motion.padPlaybackRate * 1).toBe(true)

    // Chips: Celebration, then back to Opening.
    await hand.press(CONTROL.celebration)
    presses++
    await sleep(300)
    expect(r.player.presetId).toBe("celebration")
    expect(r.player.isPlaying).toBe(true)
    expect(r.player.duration).toBe(84)
    expect(r.player.label).toBe(Copy.takeoff)
    expect(r.ui.title).toBe(Copy.titleTakeoff)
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
