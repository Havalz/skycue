// LEAF scenario "celebration-conflict-respace" (spec P5 name, written in P3,
// gate G4): Celebration's "2027" is too dense. Playback stops at the issue,
// the ring, card and conflict tone appear, the card offers Respace, a pinch
// on Respace clears every issue, the status says "Fixed · closest pass …",
// the chime plays and the show plays on.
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
    const before = r.player.safety!
    expect(before.issues.length).toBeGreaterThan(0)
    expect(before.issues.every((i) => i.type === "density" && i.fix === "respace")).toBe(true)
    const worstBefore = before.issues.reduce((m, i) => Math.min(m, i.value), Infinity)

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
    expect(r.safety.cardText[2]).toBe("(min 1.5 m)")
    expect(r.safety.fixLabel).toBe("Respace")
    expect(r.audio.cueCounts.conflict - cues0.conflict).toBe(1)
    const card = r.safety.cardText.join(" / ")

    const ticks0 = r.audio.tickCount
    await hand.press(CONTROL.fix)
    const after = r.player.safety!
    expect(r.player.activeIssue === null).toBe(true)
    expect(after.issues.length).toBe(0)
    expect(after.closestPassM).toBeGreaterThan(1.5)
    expect(r.player.lastFix!.change.startsWith("Respace scene 3 (2027)")).toBe(true)
    expect(r.ui.statusText.startsWith("Fixed · closest pass ")).toBe(true)
    expect(r.audio.tickCount - ticks0).toBe(1)
    expect(r.audio.cueCounts.chime - cues0.chime).toBe(1)
    expect(r.safety.fixCount).toBeGreaterThan(0)

    // The show plays on once the 600 ms ripple has played.
    await sleep(900)
    expect(r.player.isPlaying).toBe(true)
    expect(r.safety.isShowing).toBe(false)
    print(
      `[LEAF celebration-conflict-respace] before: ${before.issues.length} density issues, worst ${worstBefore.toFixed(2)} m, ` +
        `card "${card}", paused at ${raised.trigger.time.toFixed(2)} s | ${r.player.lastFix!.change} | ` +
        `after: ${after.issues.length} issues, closest pass ${after.closestPassM.toFixed(2)} m, status "${r.ui.statusText}"`,
    )
  }
}
