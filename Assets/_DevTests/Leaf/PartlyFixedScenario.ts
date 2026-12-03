// LEAF scenario "partly-fixed" (decision after the P4 review: never say
// "Fixed" unless the show has zero issues). Dev only.
//
// Crossfire with the optimal assignment turned off crosses its own paths on
// purpose; scaling the rings inside the geofence cannot clear that, and
// turning drones off does not either, so Fix all leaves issues (a known
// limit, also in the core tests). Expected after the pinch:
//
//   card     "Partly fixed" (in warn), then "N issues left" and the worst
//            value left, no button; not the Fixed card
//   ring     on, at the worst issue left; no chime and no ripple
//   play     the show plays on, and the issues left do not stop it again,
//            even after a scrub back before them
//   ticks    one per issue left
//   load     loading another show clears the card and the ring (phase
//            "check"; phase "screenshot" leaves the card on screen instead)

import {Scenario} from "Leaf.lspkg/Scenarios/scenario/Scenario"
import {ScenarioConfig} from "Leaf.lspkg/Scenarios/scenario/ScenarioConfig"
import {expect} from "Leaf.lspkg/Utils/common/Expect"
import {sleep} from "Leaf.lspkg/Utils/common/Utils"
import {worstIssue} from "../../_Prototype/Scripts/Core/Fixes"
import {groupIssues} from "../../_Prototype/Scripts/Core/Safety"
import {Copy} from "../../_Prototype/Scripts/Core/Tokens"
import {CONTROL, ConsoleInteractor, issueRaised, prepared, ready} from "./ConsoleRig"

const TAG = "[LEAF partly-fixed]"

@component
export class PartlyFixedScenario extends Scenario {
  async run(config?: ScenarioConfig): Promise<void> {
    const phase = config?.get("phase") ?? "check"
    const r = await ready()
    const hand = new ConsoleInteractor()
    r.player.devPresets = true
    try {
      r.player.loadDev("crossfireNaive", false)
      await prepared(r, 120000)
      const before = r.player.safety!
      const groups = groupIssues(before).length
      expect(groups).toBeGreaterThan(1)

      r.player.seek(Math.max(0, before.issues[0].time - 1))
      r.player.play()
      await issueRaised(r)
      await sleep(300)
      expect(r.safety.fixLabel).toBe(Copy.fixAll(groups))
      const cardBefore = r.safety.cardText.join(" / ")
      const chime0 = r.audio.cueCounts.chime

      await hand.press(CONTROL.fix)
      for (let waited = 0; waited < 120000 && !r.player.lastFix; waited += 50) {
        await sleep(50)
      }
      const fix = r.player.lastFix!
      const after = r.player.safety!
      const worst = worstIssue(after)
      expect(after.issues.length).toBeGreaterThan(0)
      expect(worst !== null).toBe(true)
      expect(r.player.isPartlyFixed).toBe(true)
      expect(r.safety.isPartlyFixedCard).toBe(true)
      expect(r.safety.isFixedCard).toBe(false)
      expect(r.safety.cardText[0]).toBe(Copy.partlyFixedHeadline)
      expect(r.safety.cardText.slice(1).join(" · ")).toBe(Copy.partlyFixed(after.issues.length, Copy.issueValue(worst!.type, worst!.value, worst!.limit)))
      expect(r.safety.fixLabel).toBe("")
      expect(r.safety.isRingOn).toBe(true)
      expect(r.safety.ringIssue).toBe(worst)
      expect(r.audio.cueCounts.chime).toBe(chime0)
      expect(r.ui.issueTickTimes.length).toBe(after.issues.length)
      const card = r.safety.cardText.join(" / ")

      // Plays on after the fix.
      await sleep(900)
      expect(r.player.isPlaying).toBe(true)

      // The issues left do not stop playback again, even after a scrub back before the worst one.
      r.player.seek(Math.max(0, worst!.time - 0.5))
      r.player.play()
      await sleep(1200)
      expect(r.player.activeIssue === null).toBe(true)
      expect(r.player.time).toBeGreaterThan(worst!.time)
      expect(r.safety.isPartlyFixedCard).toBe(true)
      print(
        `${TAG} before "${cardBefore}", button "${Copy.fixAll(groups)}" | after: ${after.issues.length} issues left, card "${card}", ` +
          `no button, ring on the worst (${worst!.type} ${worst!.value.toFixed(2)} @${worst!.time.toFixed(2)} s), no chime, ` +
          `${r.ui.issueTickTimes.length} ticks, played past it without stopping | ${fix.change}`,
      )

      if (phase === "screenshot") {
        // Leave the card on screen, paused near the worst issue.
        r.player.seek(Math.max(0, worst!.time - 0.2))
        r.player.pause()
        await sleep(300)
        return
      }
      // Loading another show clears the card and the ring.
      r.player.load("opening", false)
      await sleep(400)
      expect(r.safety.isPartlyFixedCard).toBe(false)
      expect(r.safety.isRingOn).toBe(false)
      expect(r.player.isPartlyFixed).toBe(false)
      print(`${TAG} Opening loaded: Partly fixed card and ring cleared`)
    } finally {
      r.player.devPresets = false
    }
  }
}
