// LEAF scenario "ai-live" (spec P4, gate G5, the live half). Dev only.
//
// Presses Compose with a LEAF interactor and lets the real call reach the
// deployed `choreograph` Edge Function (Snapchat sign-in, Gemini, server
// validation), then reports what the G5 table needs:
//
//   press to playing    ComposeFlow's own clock (the "Composed by AI · x s" value)
//   latency             client round trip, and the server's own latencyMs
//   validation          changes the Lens validator made to the server's spec (0 = unchanged)
//   safety              the verdict of the runtime compile and check
//
// Parameters:
//   prompt  "1", "2" or "3": the sample prompt to send (spec section 8)
//   mode    "live" (expects an AI show) or "fail" (DEV flag on: a missing
//           function name, expects Opening and the fallback card)
//
// The scenario leaves the result on screen for a screenshot: a safe AI show
// paused in the middle of its last hold; an AI show with an issue paused at
// that issue with its card open; the fallback card held for 60 s (the real
// message, only kept on screen longer). Each run is one real network call.

import {Scenario} from "Leaf.lspkg/Scenarios/scenario/Scenario"
import {ScenarioConfig} from "Leaf.lspkg/Scenarios/scenario/ScenarioConfig"
import {expect} from "Leaf.lspkg/Utils/common/Expect"
import {sleep} from "Leaf.lspkg/Utils/common/Utils"
import {Copy} from "../../_Prototype/Scripts/Core/Tokens"
import {SAMPLE_PROMPTS} from "../../_Prototype/Scripts/Lens/ComposeFlow"
import {CONTROL, ConsoleInteractor, ready} from "./ConsoleRig"

const TAG = "[LEAF ai-live]"

@component
export class AiLiveScenario extends Scenario {
  async run(config?: ScenarioConfig): Promise<void> {
    const promptNo = parseInt(config?.get("prompt") ?? "1", 10)
    const mode = config?.get("mode") ?? "live"
    expect(promptNo >= 1 && promptNo <= SAMPLE_PROMPTS.length).toBe(true)

    const r = await ready()
    const hand = new ConsoleInteractor()
    const flow = r.ui.compose!
    const card = r.ui.promptCard!
    expect(flow !== null && card !== null).toBe(true)

    // Each press takes the next prompt; the Lens was just reset, so press
    // through to the wanted one without calling (only the last press calls).
    ;(flow as unknown as {index: number}).index = promptNo - 2
    r.ui.devForceAiFailure = mode === "fail"
    try {
      await hand.press(CONTROL.compose)
      expect(flow.activePrompt).toBe(SAMPLE_PROMPTS[promptNo - 1])
      const sawComposing = r.ui.statusText === Copy.composing
      for (let waited = 0; waited < 30000 && flow.isBusy; waited += 50) {
        await sleep(50)
      }
      const run = flow.lastRun!
      const res = run.result
      const outcome = flow.lastOutcome
      const head =
        `${TAG} prompt ${promptNo} (${SAMPLE_PROMPTS[promptNo - 1].length} chars), mode ${mode}: outcome ${outcome}, ` +
        `composing status seen ${sawComposing}, press to playing ${run.pressToPlayingS.toFixed(2)} s`

      if (mode === "fail") {
        print(`${head} | ${flow.lastFailure}`)
        expect(outcome).toBe("fallback")
        expect(/^Functions(Http|Relay)Error \d{3}: /.test(flow.lastFailure)).toBe(true)
        await sleep(200)
        expect(r.player.presetId).toBe("opening")
        expect(r.player.isPlaying).toBe(true)
        expect(card.text.join(" / ")).toBe("AI unavailable / playing Opening")
        card.hideAfter(60)
        print(`${TAG} fallback card "${card.text.join(" / ")}", Opening playing; card held 60 s for the screenshot`)
        return
      }

      if (outcome !== "ai") {
        print(`${head} | FELL BACK: ${flow.lastFailure}`)
        card.hideAfter(60)
      }
      expect(outcome).toBe("ai")
      // The show plays before its check is done (decision after the P4 review): wait for the whole staged job.
      for (let waited = 0; waited < 300000 && run.staged === null; waited += 50) {
        await sleep(50)
      }
      expect(run.staged !== null).toBe(true)
      expect(r.player.presetId).toBe("ai")
      const playingAfterCheck = r.player.isPlaying || r.player.activeIssue !== null
      const spec = res!.spec!
      const staged = run.staged!
      const report = staged.report!
      const show = r.player.compiled!
      const scenes = spec.scenes
        .map((s) => `${s.shape === "text" ? `text "${s.text}"` : s.shape} ${s.color} ${s.sizeM} m h${s.holdS} t${s.transitionS}`)
        .join("; ")
      const clamps = show.log
      const verdict =
        report.issues.length === 0
          ? `safe, closest pass ${report.closestPassM.toFixed(2)} m`
          : `${report.issues.length} issues: ` +
            report.issues.map((i) => `${i.type} ${i.value.toFixed(2)} (limit ${i.limit}) @${i.time.toFixed(2)} s`).join(", ")
      print(
        `${head} | client round trip ${res!.latencyMs.toFixed(0)} ms, server ${res!.serverLatencyMs} ms, model ${res!.model} | ` +
          `Lens validator changes ${res!.changes.length}${res!.changes.length ? ` [${res!.changes.join("; ")}]` : ""} | ` +
          `"${spec.title}", ${spec.scenes.length} scenes: ${scenes} | ` +
          `compiled ${show.duration.toFixed(1)} s (takeoff ${show.takeoffS} s, landing ${show.landingS} s), ` +
          `staged ${staged.frames} frames, longest frame ${staged.longestFrameMs.toFixed(1)} ms (${staged.longestFrameStage}), ` +
          `longest chunk ${staged.longestStepMs.toFixed(1)} ms, longest real frame ${staged.longestDeltaMs.toFixed(1)} ms, ` +
          `compute ${staged.computeMs.toFixed(0)} ms, playing after ${staged.playingMs.toFixed(0)} ms, report after ` +
          `${staged.checkMs.toFixed(0)} ms, wall ${staged.wallMs.toFixed(0)} ms | ` +
          `compile log ${clamps.length}${clamps.length ? ` [${clamps.join("; ")}]` : ""} | safety: ${verdict}`,
      )
      // Playing, or already stopped at an issue it reached during the check.
      expect(playingAfterCheck).toBe(true)

      // Leave a frame worth a screenshot.
      if (report.issues.length > 0) {
        const first = report.issues[0]
        r.player.seek(Math.max(0, first.time - 0.6))
        r.player.play()
        for (let waited = 0; waited < 5000 && !r.player.activeIssue; waited += 50) {
          await sleep(50)
        }
        print(`${TAG} paused at the issue: ${r.player.activeIssue ? "card open" : "NOT RAISED"} at ${r.player.time.toFixed(2)} s`)
      } else {
        const holds = show.segments.filter((s) => s.kind === "hold")
        const last = holds[holds.length - 1]
        r.player.seek((last.t0 + last.t1) / 2)
        r.player.pause()
        await sleep(300)
        print(`${TAG} paused for the screenshot at ${r.player.time.toFixed(2)} s: "${r.ui.statusText}"`)
      }
    } finally {
      r.ui.devForceAiFailure = false
    }
  }
}
