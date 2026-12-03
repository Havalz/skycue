// LEAF scenario "celebration-conflict-respace" (spec P5 name, written in P3,
// updated for the P3 review, gate G4): Celebration's "2027" is too dense. The
// scrub track shows one tick per issue before playback reaches it. Playback
// stops at the issue, the ring, card and conflict tone appear, the card says
// "Too dense / 0.1 m apart / min 1.5 m" and offers Respace, and the chips and
// Compose recede to 50 % with input paused. A pinch on Respace clears every
// issue; the same card turns to "Fixed / Closest 1.58 m / 69 of 300 lit" with
// no button, the chime plays, the ticks go, the chips and Compose return, and
// the show plays on. A scrub hides the Fixed card.
//
// To save 50 s, the scenario seeks to 2 s before the issue (the same call the
// scrub slider makes) and lets playback run into it.

import {Scenario} from "Leaf.lspkg/Scenarios/scenario/Scenario"
import {expect} from "Leaf.lspkg/Utils/common/Expect"
import {sleep} from "Leaf.lspkg/Utils/common/Utils"
import {CONTROL, ConsoleInteractor, issueRaised, ready} from "./ConsoleRig"

@component
export class CelebrationConflictRespaceScenario extends Scenario {
  async run(): Promise<void> {
    const r = await ready()
    const hand = new ConsoleInteractor()
    await hand.press(CONTROL.celebration)
    expect(r.player.presetId).toBe("celebration")
    // Two-frame load (decision before P5): the chip's load and the start each stay under 50 ms, on different frames.
    const lt = r.player.lastLoadTiming!
    print(
      `[LEAF celebration-conflict-respace] two-frame load: load ${lt.loadMs.toFixed(1)} ms (${lt.loadParts}) | start ` +
        `${lt.startMs.toFixed(1)} ms (${lt.startParts}), ${lt.framesApart} frame(s) apart`,
    )
    expect(lt.id).toBe("celebration")
    expect(lt.loadMs).toBeLessThan(50)
    expect(lt.startMs).toBeLessThan(50)
    expect(lt.startMs).toBeGreaterThan(-1)
    expect(lt.framesApart).toBeGreaterThan(0)
    const before = r.player.safety!
    expect(before.issues.length).toBeGreaterThan(0)
    expect(before.issues.every((i) => i.type === "density" && i.fix === "respace")).toBe(true)
    const worstBefore = before.issues.reduce((m, i) => Math.min(m, i.value), Infinity)
    // Issue ticks on the scrub track, one per issue, before playback reaches them.
    expect(r.ui.issueTickTimes.length).toBe(before.issues.length)
    expect(r.ui.issueTickTimes.every((t, i) => Math.abs(t - before.issues[i].time) < 1e-6)).toBe(true)
    const ticks = r.ui.issueTickTimes.map((t) => t.toFixed(2)).join(", ")

    const cues0 = {...r.audio.cueCounts}
    r.player.seek(before.issues[0].time - 2)
    if (!r.player.isPlaying) {
      r.player.play()
    }
    await issueRaised(r)
    await sleep(300)
    const raised = r.player.activeIssue!
    expect(r.player.isPlaying).toBe(false)
    expect(r.player.time).toBeCloseTo(raised.trigger.time, 3)
    expect(r.safety.isShowing).toBe(true)
    expect(r.safety.cardText[0]).toBe("Too dense")
    expect(r.safety.cardText[1]).toBe("0.1 m apart")
    expect(r.safety.cardText[2]).toBe("min 1.5 m")
    expect(r.safety.fixLabel).toBe("Respace")
    expect(r.audio.cueCounts.conflict - cues0.conflict).toBe(1)
    const card = r.safety.cardText.join(" / ")
    // Chips and Compose recede with input paused; play, restart and scrub stay live.
    const live = r.ui.inputPausedByControl
    expect(r.ui.recedeLevel).toBeCloseTo(0.5, 3)
    expect(live["Chip opening"] && live["Chip celebration"] && live["Compose"]).toBe(true)
    expect(live["PlayPause"] || live["Restart"] || live["Scrub"]).toBe(false)

    const ticks0 = r.audio.tickCount
    await hand.press(CONTROL.fix)
    const after = r.player.safety!
    expect(r.player.activeIssue === null).toBe(true)
    expect(after.issues.length).toBe(0)
    expect(after.closestPassM).toBeGreaterThan(1.5)
    expect(r.player.lastFix!.change.startsWith("Respace scene 3 (2027)")).toBe(true)
    expect(r.audio.tickCount - ticks0).toBe(1)
    expect(r.audio.cueCounts.chime - cues0.chime).toBe(1)
    expect(r.safety.fixCount).toBeGreaterThan(0)
    // The same card turns to Fixed with the result and its cost, and no button.
    expect(r.safety.isFixedCard).toBe(true)
    expect(r.safety.cardText[0]).toBe("Fixed")
    expect(r.safety.cardText[1]).toBe("Closest 1.58 m")
    expect(r.safety.cardText[2]).toBe("69 of 300 lit")
    expect(r.safety.fixLabel).toBe("")
    const fixed = r.safety.cardText.join(" / ")
    expect(r.ui.issueTickTimes.length).toBe(0)

    // The show plays on once the 600 ms ripple has played; the Fixed card stays.
    await sleep(900)
    expect(r.player.isPlaying).toBe(true)
    expect(r.safety.isShowing).toBe(false)
    expect(r.safety.isFixedCard).toBe(true)
    expect(r.ui.recedeLevel).toBe(1)
    const back = r.ui.inputPausedByControl
    expect(back["Chip opening"] || back["Chip celebration"] || back["Compose"]).toBe(false)
    // A scrub hides it.
    r.player.seek(r.player.time - 1)
    expect(r.safety.isFixedCard).toBe(false)
    print(
      `[LEAF celebration-conflict-respace] before: ${before.issues.length} density issues, worst ${worstBefore.toFixed(2)} m, ` +
        `ticks at ${ticks} s, card "${card}", paused at ${raised.trigger.time.toFixed(2)} s, chips and Compose at ` +
        `${(0.5 * 100).toFixed(0)} % with input paused | ${r.player.lastFix!.change} | after: ${after.issues.length} issues, ` +
        `closest pass ${after.closestPassM.toFixed(2)} m, card "${fixed}", no button, 0 ticks; hidden on scrub`,
    )
  }
}
