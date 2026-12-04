// LEAF scenario "typed-prompt" (decision after P5r: "Your idea"). Dev only.
//
// Proves the typed prompt without calling Gemini: the AI client's dev mock
// answers with a saved AI show (AiFixtures, live test 2 prompt 1), passed
// through the client's own validation. Pinches are LEAF interactors. The
// system keyboard is really requested and opens in Preview 1; LEAF cannot type
// into it (Lens Studio's injected keys do not reach it), so the scenario types
// through PromptKeyboard.devType / devDone, the same handlers the system
// calls (typing on the Mac keyboard was verified by hand, Dec 3, 2026).
//
//   chooser       Compose opens it: "Next: <sample>", Use sample, Your idea,
//                 Logos (L1); exactly 6 live targets (play, Sky, Compose and
//                 the three choices), the chips and scrub paused at 50 %, the
//                 show paused.
//                 Compose again closes it and the show plays on.
//   keyboard      Your idea requests the system keyboard (Text, Done); the card
//                 shows the hint, then the typed words as they come. Closing the
//                 keyboard (system dismiss) or Done with nothing goes back to
//                 the chooser.
//   your idea     Done sends exactly the typed text, the card shows it quoted
//                 while composing, the mocked AI show plays ("Composed by AI").
//   counter       (decision after P5t) the card counts the cleaned characters
//                 against the limit in textMuted ("0 / 280" on open, then on
//                 every keystroke); exactly 280 still shows "280 / 280"; at 281
//                 it reads "Trimmed to 280 characters" in warn, and back under
//                 the limit it counts again.
//   280 limit     A 320-character text shows the trim notice in warn while it is
//                 typed and at the moment Done is pressed (nothing is cut
//                 silently); the typing card shows the end of the 280 characters
//                 that will be sent; Done sends the first 280 (cleaned like the
//                 server), and the composing card shows its start with "…".
//
// Parameter phase: "check" (default) runs all of the above. "chooser",
// "typing" and "trimmed" only open the chooser, or the keyboard with the idea
// (or the 320-character text) typed, and leave it up for a screenshot (LEAF's result overlay hidden after 1 s, through
// its private Logger.overlay as fix-all does; dev only). Close it with Compose.

import {Scenario} from "Leaf.lspkg/Scenarios/scenario/Scenario"
import {ScenarioConfig} from "Leaf.lspkg/Scenarios/scenario/ScenarioConfig"
import {Logger} from "Leaf.lspkg/Utils/common/Logger"
import {expect} from "Leaf.lspkg/Utils/common/Expect"
import {sleep} from "Leaf.lspkg/Utils/common/Utils"
import {PROMPT_MAX_CHARS, cleanPrompt, collapsePrompt} from "../../_Prototype/Scripts/Core/ShowSpec"
import {Copy} from "../../_Prototype/Scripts/Core/Tokens"
import {SAMPLE_PROMPTS, SAMPLE_TITLES} from "../../_Prototype/Scripts/Lens/ComposeFlow"
import {PROMPT_CARD} from "../../_Prototype/Scripts/Lens/PromptCard"
import {AI_LIVE2_PROMPT1} from "./AiFixtures"
import {CONTROL, ConsoleInteractor, type ConsoleRig, ready} from "./ConsoleRig"

const TAG = "[LEAF typed-prompt]"
const IDEA = "Aurora over a calm lake: a slow wave, a ring, then the word GLOW."
/** 320 characters of the idea repeated: over the limit, cleaned to 320 (no double spaces). */
const LONG = (IDEA + " ").repeat(6).slice(0, 320)

@component
export class TypedPromptScenario extends Scenario {
  async run(config?: ScenarioConfig): Promise<void> {
    const phase = config?.get("phase") ?? "check"
    const r = await ready()
    const hand = new ConsoleInteractor()
    const flow = r.ui.compose!
    const card = r.ui.promptCard!
    if (phase === "chooser" || phase === "typing" || phase === "trimmed") {
      await hand.press(CONTROL.compose)
      if (phase !== "chooser") {
        await hand.press(CONTROL.yourIdea)
        flow.keyboard.devType(phase === "typing" ? IDEA.slice(0, 40) : LONG)
      }
      await sleep(300)
      expect(card.shownMode).toBe(phase === "chooser" ? "chooser" : "typing")
      const hide = r.player.createEvent("DelayedCallbackEvent")
      hide.bind(() => {
        const overlay = (Logger as unknown as {overlay?: {root: SceneObject}}).overlay
        if (overlay) {
          overlay.root.enabled = false
        }
      })
      hide.reset(1)
      print(`${TAG} ${phase} left up for a screenshot: "${card.text.join(" / ")}", footer "${card.footerText.text}" (${card.footerText.token}), live targets ${r.ui.liveTargets.join(", ")}`)
      return
    }
    const client = r.ui.choreographClient!
    expect(flow !== null && card !== null && client !== null).toBe(true)
    const kb = flow.keyboard
    const sent: string[] = []
    client.devMock = (prompt: string) => {
      sent.push(prompt)
      return {spec: AI_LIVE2_PROMPT1, source: "ai", model: "mock-fixture", latencyMs: 0}
    }
    try {
      if (r.player.presetId !== "opening") {
        await hand.press(CONTROL.opening)
      }
      if (!r.player.isPlaying) {
        await hand.press(CONTROL.play)
      }
      await sleep(300)
      expect(r.player.isPlaying).toBe(true)

      // 1. Compose opens the chooser: 6 live targets, chips paused and receded, show paused.
      await hand.press(CONTROL.compose)
      await sleep(250)
      expect(flow.currentStage).toBe("choosing")
      expect(card.shownMode).toBe("chooser")
      // UI polish: the chooser is a list card: COMPOSE over three rows; the Sample row's muted line is the next sample prompt, cut with …
      expect(card.text[0]).toBe(Copy.eyebrowCompose)
      expect(card.eyebrowText).toBe(Copy.eyebrowCompose)
      const sampleLine = card.text[1]
      expect(sampleLine.length).toBeGreaterThan(0)
      expect(SAMPLE_PROMPTS[flow.nextSampleIndex].startsWith(sampleLine.replace(/…$/, ""))).toBe(true)
      expect(SAMPLE_TITLES.length).toBe(SAMPLE_PROMPTS.length)
      const live = r.ui.liveTargets
      // L1: a third choice, Logos; the scrub recedes so 6 targets stay live.
      expect(live.join(",")).toBe(["PlayPause", "Sky", "Compose", CONTROL.useSample, CONTROL.yourIdea, CONTROL.logos].join(","))
      expect(r.ui.inputPausedByControl["Chip opening"] && r.ui.inputPausedByControl["Chip celebration"]).toBe(true)
      expect(r.ui.inputPausedByControl["Scrub"]).toBe(true)
      expect(r.ui.scrubRecedeLevel).toBeCloseTo(0.5, 3)
      expect(r.ui.recedeLevel).toBeCloseTo(0.5, 3)
      expect(r.ui.composeRecedeLevel).toBeCloseTo(1, 3)
      expect(r.player.isPlaying).toBe(false)

      // 2. Compose again closes it; the show plays on and the chips come back.
      await hand.press(CONTROL.compose)
      await sleep(250)
      expect(flow.currentStage).toBe("idle")
      expect(r.player.isPlaying).toBe(true)
      expect(r.ui.liveTargets.length).toBe(6)
      expect(r.ui.recedeLevel).toBeCloseTo(1, 3)

      // 3. Your idea requests the system keyboard; the card shows the hint.
      await hand.press(CONTROL.compose)
      const requests0 = kb.requestCount
      await hand.press(CONTROL.yourIdea)
      await sleep(250)
      expect(flow.currentStage).toBe("typing")
      expect(kb.requestCount).toBe(requests0 + 1)
      const systemOpened = kb.isSystemOpen
      expect(card.text[0]).toBe(Copy.yourIdea)
      expect(card.text[1]).toBe(Copy.typeHint)
      // The counter shows from the start, so the limit is known before the first key.
      const openFooter = card.footerText
      expect(openFooter.text).toBe(Copy.promptCount(0, PROMPT_MAX_CHARS))
      expect(openFooter.token).toBe("textMuted")
      // While typing, the choices are gone: play, Sky, scrub and Compose (it closes the keyboard).
      expect(r.ui.liveTargets.join(",")).toBe("PlayPause,Sky,Scrub,Compose")

      // 4. The system closes the keyboard without Done: back to the chooser.
      let backOnClose = "skipped (keyboard not shown by the system)"
      if (systemOpened) {
        ;(global as unknown as {textInputSystem: TextInputSystem}).textInputSystem.dismissKeyboard()
        await sleep(250)
        expect(flow.currentStage).toBe("choosing")
        backOnClose = "back to the chooser"
        await hand.press(CONTROL.yourIdea)
        await sleep(250)
        expect(flow.currentStage).toBe("typing")
      }

      // 5. Done with nothing typed: back to the chooser, nothing sent.
      kb.devType("   ")
      kb.devDone()
      await sleep(100)
      expect(flow.currentStage).toBe("choosing")
      expect(sent.length).toBe(0)

      // 6. Type an idea key by key; the card follows; Done sends exactly it.
      await hand.press(CONTROL.yourIdea)
      // Every keystroke updates the counter: the cleaned length (a trailing space is not counted, as it is not sent).
      let counterMisses = 0
      for (let i = 1; i <= IDEA.length; i++) {
        kb.devType(IDEA.slice(0, i))
        const f = card.footerText
        if (f.text !== Copy.promptCount(cleanPrompt(IDEA.slice(0, i)).length, PROMPT_MAX_CHARS) || f.token !== "textMuted") {
          counterMisses++
        }
        if (i % 8 === 0) {
          await sleep(16)
        }
      }
      await sleep(50)
      expect(counterMisses).toBe(0)
      const ideaFooter = card.footerText.text
      expect(ideaFooter).toBe(Copy.promptCount(IDEA.length, PROMPT_MAX_CHARS))
      // While typing the card keeps the latest words in view (the idea is longer than the typing lines).
      const typedCard = card.text[1]
      expect(typedCard).toBe(`“${Copy.promptForCard(IDEA, PROMPT_CARD.typingChars, true)}”`)
      kb.devDone()
      await sleep(50)
      const composingCard = card.text[1]
      expect(flow.currentStage === "composing" || flow.currentStage === "idle").toBe(true)
      expect(composingCard).toBe(`“${IDEA}”`)
      await this.played(r, flow)
      expect(sent.length).toBe(1)
      expect(sent[0]).toBe(IDEA)
      expect(flow.activePrompt).toBe(IDEA)
      expect(flow.lastRun!.source).toBe("typed")
      expect(flow.lastOutcome).toBe("ai")
      expect(r.player.presetId).toBe("ai")
      const firstRun = flow.lastRun!

      // 7. The limit: exactly 280 still counts; 281 shows the trim notice in warn; back under it counts again.
      const long = LONG
      expect(collapsePrompt(long).length).toBe(320)
      expect(collapsePrompt(long.slice(0, 281)).length).toBe(281)
      await hand.press(CONTROL.compose)
      await hand.press(CONTROL.yourIdea)
      kb.devType(long.slice(0, 280))
      const at280 = card.footerText
      expect(at280.text).toBe(Copy.promptCount(cleanPrompt(long.slice(0, 280)).length, PROMPT_MAX_CHARS))
      expect(at280.token).toBe("textMuted")
      kb.devType(long.slice(0, 281))
      const at281 = card.footerText
      expect(at281.text).toBe(Copy.promptTrimmed(PROMPT_MAX_CHARS))
      expect(at281.token).toBe("warn")
      kb.devType(long.slice(0, 279))
      const back = card.footerText
      expect(back.text).toBe(Copy.promptCount(cleanPrompt(long.slice(0, 279)).length, PROMPT_MAX_CHARS))
      expect(back.token).toBe("textMuted")

      // 8. 320 characters: the notice stays up until Done (nothing is cut silently); the typing card shows the end of
      // the 280 characters that will be sent; the first 280 are sent (cleaned like the server); the composing card
      // shows the start with "…".
      kb.devType(long)
      await sleep(50)
      const typingCard = card.text[1]
      expect(typingCard.startsWith("“…")).toBe(true)
      expect(typingCard).toBe(`“${Copy.promptForCard(cleanPrompt(long), PROMPT_CARD.typingCharsTrimmed, true)}”`)
      // Read right before Done: what the user sees when the text is sent.
      const atDone = card.footerText
      expect(atDone.text).toBe(Copy.promptTrimmed(PROMPT_MAX_CHARS))
      expect(atDone.token).toBe("warn")
      expect(card.shownMode).toBe("typing")
      kb.devDone()
      await sleep(50)
      const longCard = card.text[1]
      await this.played(r, flow)
      expect(sent.length).toBe(2)
      expect(sent[1]).toBe(cleanPrompt(long))
      expect(sent[1].length <= PROMPT_MAX_CHARS).toBe(true)
      expect(longCard.endsWith("…”")).toBe(true)
      expect(longCard.length <= PROMPT_CARD.promptChars + 2).toBe(true)

      print(
        `${TAG} chooser: "${Copy.nextSample(SAMPLE_TITLES[0])}", live targets ${live.length} (${live.join(", ")}), chips and scrub paused at 50 %, ` +
          `Compose closes it and the show plays on | keyboard requested, system shown ${systemOpened}, system close: ${backOnClose}, ` +
          `empty Done: back to the chooser | counter on open "${openFooter.text}" (${openFooter.token}), every keystroke ` +
          `${IDEA.length - counterMisses} of ${IDEA.length} right | your idea (${IDEA.length} chars) typing card ${typedCard}, ` +
          `footer "${ideaFooter}", sent exactly, composing card ${composingCard}, ` +
          `AI show (mock) playing ${firstRun.pressToPlayingS.toFixed(2)} s after Done | limit: 280 "${at280.text}" (${at280.token}), ` +
          `281 "${at281.text}" (${at281.token}), back to 279 "${back.text}" (${back.token}) | 320 chars: at Done "${atDone.text}" ` +
          `(${atDone.token}), sent ${sent[1].length}, typing card ${typingCard}, composing card ${longCard} | Gemini calls 0`,
      )
    } finally {
      client.devMock = null
      flow.cancel()
    }
  }

  /** Waits until the mocked AI show plays. */
  private async played(r: ConsoleRig, flow: {lastOutcome: string; isBusy: boolean}): Promise<void> {
    for (let waited = 0; waited < 15000 && (flow.isBusy || flow.lastOutcome === "composing"); waited += 50) {
      await sleep(50)
    }
    expect(flow.lastOutcome).toBe("ai")
    expect(r.player.isPlaying || r.player.activeIssue !== null).toBe(true)
  }
}
