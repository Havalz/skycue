// LEAF scenario "crossfire-slowdown" (spec P5 name, written in P3, gate G4):
// the dev show Crossfire moves a ring 80 m in 2 s. Playback stops at the
// speed issue, the card says "Too fast / 60 m/s / max 5 m/s" and offers Slow
// down, a pinch on it re-times the transition to ceil(1.5 * 80 / 5 + 0.5) =
// 25 s and clears the issue, and the card turns to "Fixed / Peak 4.8 m/s /
// show +23 s" with no button. Then, with the optimal assignment turned off,
// the separation sampler must find crossing paths. Crossfire is dev only: the
// scenario turns the player's DEV flag on for its run and off again at the
// end. Dev shows compile at runtime, one stage per frame (as AI shows do), so
// the scenario waits for each compile.

import {Scenario} from "Leaf.lspkg/Scenarios/scenario/Scenario"
import {expect} from "Leaf.lspkg/Utils/common/Expect"
import {sleep} from "Leaf.lspkg/Utils/common/Utils"
import {CONTROL, ConsoleInteractor, issueRaised, prepared, ready} from "./ConsoleRig"

@component
export class CrossfireSlowdownScenario extends Scenario {
  async run(): Promise<void> {
    const r = await ready()
    const hand = new ConsoleInteractor()
    r.player.devPresets = true
    try {
      r.player.loadDev("crossfire", false)
      await prepared(r)
      const before = r.player.safety!
      expect(before.issues.length).toBe(1)
      const issue = before.issues[0]
      expect(issue.type).toBe("speed")
      expect(issue.value).toBeCloseTo(60, 3)
      const durationBefore = r.player.duration

      r.player.seek(issue.time - 1.5)
      r.player.play()
      await issueRaised(r)
      await sleep(300)
      expect(r.player.isPlaying).toBe(false)
      expect(r.safety.cardText[0]).toBe("Too fast")
      expect(r.safety.cardText[1]).toBe("60 m/s")
      expect(r.safety.cardText[2]).toBe("max 5 m/s")
      expect(r.safety.fixLabel).toBe("Slow down")
      const card = r.safety.cardText.join(" / ")

      await hand.press(CONTROL.fix)
      const after = r.player.safety!
      const move = r.player.compiled!.segments.find((g) => g.kind === "transition")!
      expect(after.issues.length).toBe(0)
      expect(move.t1 - move.t0).toBe(25)
      expect(r.player.duration).toBe(durationBefore + 23)
      expect(r.safety.isFixedCard).toBe(true)
      expect(r.safety.cardText[0]).toBe("Fixed")
      expect(r.safety.cardText[1]).toBe("Peak 4.8 m/s")
      expect(r.safety.cardText[2]).toBe("show +23 s")
      expect(r.safety.fixLabel).toBe("")
      const fixed = r.safety.cardText.join(" / ")
      await sleep(900)
      expect(r.player.isPlaying).toBe(true)

      r.player.loadDev("crossfireNaive", false)
      await prepared(r)
      const naive = r.player.safety!
      const crossings = naive.issues.filter((i) => i.type === "density" && i.segmentKind !== "hold")
      expect(crossings.length).toBeGreaterThan(0)
      print(
        `[LEAF crossfire-slowdown] before: speed ${issue.value.toFixed(1)} m/s at ${issue.time.toFixed(2)} s, card "${card}" | ` +
          `after Slow down: 0 issues, transition 25 s, duration ${durationBefore} -> ${durationBefore + 23} s, card "${fixed}" | ` +
          `assignment off: ${crossings.length} crossing issues, closest ${naive.closestPassM.toFixed(2)} m`,
      )
    } finally {
      r.player.load("opening", false)
      r.player.devPresets = false
    }
  }
}
