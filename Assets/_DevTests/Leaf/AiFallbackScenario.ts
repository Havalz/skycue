// LEAF scenario "ai-fallback" (spec P4, gate G5, the forced-failure half):
// Compose must never leave the user without a show. With the console's DEV
// flag on, Compose calls a function name that does not exist on Snap Cloud,
// so the real call fails on the server (an HTTP error status, not a local
// exception). The scenario pinches Compose, then "Use sample" on the chooser
// (LEAF interactors) while Celebration is loaded and checks:
//
//   while composing  status "Composing…", the first sample prompt on the
//                    prompt card, the show paused, every control with input
//                    paused (they keep their look)
//   after the fail   Opening loaded and playing, the card says "AI
//                    unavailable / playing Opening", the controls take input
//                    again, and the card fades after 3 s
//
// The live call to the deployed function is the other half of G5 and is not
// run here. The DEV flag is turned off again at the end.

import {Scenario} from "Leaf.lspkg/Scenarios/scenario/Scenario"
import {expect} from "Leaf.lspkg/Utils/common/Expect"
import {sleep} from "Leaf.lspkg/Utils/common/Utils"
import {Copy} from "../../_Prototype/Scripts/Core/Tokens"
import {SAMPLE_PROMPTS} from "../../_Prototype/Scripts/Lens/ComposeFlow"
import {CONTROL, ConsoleInteractor, ready} from "./ConsoleRig"

@component
export class AiFallbackScenario extends Scenario {
  async run(): Promise<void> {
    const r = await ready()
    const hand = new ConsoleInteractor()
    const flow = r.ui.compose!
    const card = r.ui.promptCard!
    expect(flow !== null && card !== null).toBe(true)
    r.ui.devForceAiFailure = true
    try {
      await hand.press(CONTROL.celebration)
      expect(r.player.presetId).toBe("celebration")
      const expectedPrompt = SAMPLE_PROMPTS[flow.nextSampleIndex]

      // Watch the composing state every frame while the press and the failed call run.
      const seen = {busy: false, allPaused: false, composing: false, paused: false, prompt: ""}
      let watching = true
      const watch = (async () => {
        while (watching) {
          if (flow.isBusy) {
            seen.busy = true
            const inputs = r.ui.inputPausedByControl
            seen.allPaused = seen.allPaused || (Object.keys(inputs).length === 6 && Object.values(inputs).every((v) => v))
            seen.composing = seen.composing || r.ui.statusText === Copy.composing
            seen.paused = seen.paused || !r.player.isPlaying
            if (card.isVisible && card.text[1].length > 0) {
              seen.prompt = card.text[1]
            }
          }
          await sleep(16)
        }
      })()

      await hand.press(CONTROL.compose)
      expect(flow.currentStage).toBe("choosing")
      const t0 = getTime()
      await hand.press(CONTROL.useSample)
      for (let waited = 0; waited < 25000 && flow.lastOutcome !== "fallback"; waited += 50) {
        await sleep(50)
      }
      const failedAfterS = getTime() - t0
      watching = false
      await watch

      expect(flow.lastOutcome).toBe("fallback")
      // The failure must come from the server (the call left the Lens and the
      // missing function was refused), not from a local exception or the timer.
      expect(/^Functions(Http|Relay)Error \d{3}: /.test(flow.lastFailure)).toBe(true)
      expect(seen.busy).toBe(true)
      expect(seen.allPaused).toBe(true)
      expect(seen.composing).toBe(true)
      expect(seen.paused).toBe(true)
      expect(seen.prompt).toBe(`“${expectedPrompt}”`)

      // Fallback: Opening plays, the card says why, the controls take input again.
      await sleep(200)
      expect(r.player.presetId).toBe("opening")
      expect(r.player.isPlaying).toBe(true)
      expect(card.isVisible).toBe(true)
      expect(card.text[0]).toBe("AI unavailable")
      expect(card.text[1]).toBe("playing Opening")
      expect(r.ui.isBusy).toBe(false)
      expect(Object.values(r.ui.inputPausedByControl).some((v) => v)).toBe(false)
      const message = card.text.join(" / ")

      // The card fades after 3 s.
      await sleep(3600)
      expect(card.isVisible).toBe(false)
      print(
        `[LEAF ai-fallback] Compose pressed on Celebration: busy, 6 controls input-paused, status "${Copy.composing}", ` +
          `show paused, prompt card "${seen.prompt}" | real call failed after ${failedAfterS.toFixed(2)} s (${flow.lastFailure}) | ` +
          `Opening playing, card "${message}", controls live; card gone after 3 s`,
      )
    } finally {
      r.ui.devForceAiFailure = false
    }
  }
}
