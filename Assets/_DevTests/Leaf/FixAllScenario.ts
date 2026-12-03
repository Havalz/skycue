// LEAF scenario "fix-all" (P4 review: Fix all, the move Respace, the per-frame
// compose budget). Dev only. No network and no Gemini.
//
// Loads one of the two AI shows from live test 2 (AiFixtures.ts, the same
// specs as tools/fixtures/) through ShowPlayer.compileStaged, the exact path
// a live AI show takes after the Edge Function answers, then:
//
//   compose     composes with autoplay on, as a live AI show does: the show
//               plays as soon as the compile is done, and the check and Fix
//               all go on during takeoff. Reports compose to playing, to the
//               report and to the end of the job, any "Checking…" holds,
//               frames, chunks, compute, the most chunk time in one frame
//               (our own work: must stay under 50 ms), the longest frame
//               including any engine pause between chunks (an occasional
//               pause is accepted under 100 ms, spec section 5), the longest
//               single chunk and the longest real frame.
//   before      plays into the first issue: playback stops, the card shows
//               the issue and one button, "Fix all · N" (N issue groups).
//   after       (phase "after" only) pinches Fix all with a LEAF interactor:
//               zero issues, the same card turns to "Fixed" with the total
//               cost and no button, the chime plays, the ticks go.
//
// Parameters: prompt "1" or "3"; phase "before" (leaves the open card on
// screen for a screenshot) or "after" (leaves the Fixed card, paused).

import {Scenario} from "Leaf.lspkg/Scenarios/scenario/Scenario"
import {ScenarioConfig} from "Leaf.lspkg/Scenarios/scenario/ScenarioConfig"
import {expect} from "Leaf.lspkg/Utils/common/Expect"
import {sleep} from "Leaf.lspkg/Utils/common/Utils"
import {fixedCardCopy} from "../../_Prototype/Scripts/Core/Fixes"
import {groupIssues} from "../../_Prototype/Scripts/Core/Safety"
import {Copy} from "../../_Prototype/Scripts/Core/Tokens"
import {COMPOSE_FRAME_BUDGET_MS, type StagedResult} from "../../_Prototype/Scripts/Lens/ShowPlayer"
import {AI_FIXTURES} from "./AiFixtures"
import {CONTROL, ConsoleInteractor, issueRaised, ready} from "./ConsoleRig"

const TAG = "[LEAF fix-all]"
/** Our own chunks in one frame while composing stay under this (spec section 5). */
const CHUNK_LIMIT_MS = 50
/** An occasional engine or preview pause between chunks is accepted under this, and reported (spec section 5). */
const PAUSE_LIMIT_MS = 100
/** How long to wait for the compose. The Lens preview runs this JS 20 to 140 times slower than Node, and varies run to run. */
const COMPOSE_WAIT_MS = 300000

@component
export class FixAllScenario extends Scenario {
  async run(config?: ScenarioConfig): Promise<void> {
    const promptNo = config?.get("prompt") ?? "3"
    const phase = config?.get("phase") ?? "after"
    const spec = AI_FIXTURES[promptNo]
    expect(spec !== undefined).toBe(true)

    const r = await ready()
    const hand = new ConsoleInteractor()

    // Compose: the same staged compile, check and fix preparation as a live AI show.
    let staged: StagedResult | null = null
    let playing: StagedResult | null = null
    let playingWithoutReport = false
    r.player.compileStaged(
      "ai",
      spec,
      {},
      true,
      (res) => {
        staged = res
      },
      (res) => {
        playing = res
        // Playback starts before the check: no report and no ticks yet.
        playingWithoutReport = r.player.isPlaying && r.player.safety === null && r.ui.issueTickTimes.length === 0
      },
    )
    let waited = 0
    for (; waited < COMPOSE_WAIT_MS && staged === null; waited += 50) {
      await sleep(50)
    }
    const s = staged as StagedResult | null
    if (s === null) {
      print(`${TAG} prompt ${promptNo}: compose not finished after ${(waited / 1000).toFixed(0)} s`)
    }
    expect(s !== null && s.ok).toBe(true)
    const st = s as StagedResult
    const pl = playing as StagedResult | null
    expect(pl !== null).toBe(true)
    expect(playingWithoutReport).toBe(true)
    const holds = r.player.checkHoldStats
    print(
      `${TAG} prompt ${promptNo} compose to playing ${st.playingMs.toFixed(0)} ms (${pl!.frames} frames, longest frame ` +
        `${pl!.longestFrameMs.toFixed(1)} ms), to the report ${st.checkMs.toFixed(0)} ms, to Fix all ready ${st.wallMs.toFixed(0)} ms; ` +
        `show time at the end ${r.player.time.toFixed(2)} s; "Checking…" holds ${holds.count} (${holds.totalS.toFixed(2)} s)`,
    )
    print(
      `${TAG} prompt ${promptNo} compose: ${st.frames} frames, ${st.chunks} chunks, compute ${st.computeMs.toFixed(0)} ms, ` +
        `most chunk time in a frame ${st.longestChunkSumMs.toFixed(1)} ms, longest frame ${st.longestFrameMs.toFixed(1)} ms ` +
        `(${st.longestFrameStage}; most outside the chunks ${st.longestOutsideMs.toFixed(1)} ms), longest chunk ${st.longestStepMs.toFixed(1)} ms ` +
        `(${st.longestStep}), longest real frame ${st.longestDeltaMs.toFixed(1)} ms, wall ${st.wallMs.toFixed(0)} ms, ` +
        `budget ${COMPOSE_FRAME_BUDGET_MS} ms per frame | slowest chunks: ${st.slowestStages} | compute by stage: ${st.heaviestStages}`,
    )
    expect(st.longestChunkSumMs).toBeLessThan(CHUNK_LIMIT_MS)
    expect(st.longestFrameMs).toBeLessThan(PAUSE_LIMIT_MS)
    expect(r.player.presetId).toBe("ai")

    const report = r.player.safety!
    const groups = groupIssues(report).length
    expect(report.issues.length).toBeGreaterThan(1)
    expect(groups).toBeGreaterThan(1)
    expect(report.issues.every((i) => i.fix !== null)).toBe(true)
    expect(r.ui.issueTickTimes.length).toBe(report.issues.length)
    const issues = report.issues.map((i) => `${i.type} ${i.value.toFixed(2)} @${i.time.toFixed(2)} (${i.fix})`).join(", ")

    // Play into the first issue.
    const cues0 = {...r.audio.cueCounts}
    r.player.seek(Math.max(0, report.issues[0].time - 1))
    r.player.play()
    await issueRaised(r)
    await sleep(400)
    expect(r.player.isPlaying).toBe(false)
    expect(r.safety.isShowing).toBe(true)
    expect(r.safety.fixLabel).toBe(Copy.fixAll(groups))
    const card = r.safety.cardText.join(" / ")
    print(`${TAG} prompt ${promptNo} before: ${report.issues.length} issues in ${groups} groups [${issues}] | card "${card}", button "${r.safety.fixLabel}"`)
    if (phase === "before") {
      return
    }

    const before = r.player.compiled!
    const ticks0 = r.audio.tickCount
    await hand.press(CONTROL.fix)
    const fix = r.player.lastFix!
    const after = r.player.safety!
    expect(fix !== null && fix.all !== undefined).toBe(true)
    expect(after.issues.length).toBe(0)
    expect(after.closestPassM).toBeGreaterThan(1.5)
    expect(r.audio.tickCount - ticks0).toBe(1)
    expect(r.audio.cueCounts.chime - cues0.chime).toBe(1)
    expect(r.safety.isFixedCard).toBe(true)
    expect(r.safety.fixLabel).toBe("")
    const want = [Copy.fixedHeadline, ...Copy.cardLines(fixedCardCopy(before, report.issues[0], fix))]
    expect(r.safety.cardText.join(" / ")).toBe(want.join(" / "))
    expect(r.ui.issueTickTimes.length).toBe(0)

    // Let the 600 ms ripple play, then hold the Fixed card for the screenshot.
    await sleep(700)
    r.player.pause()
    print(
      `${TAG} prompt ${promptNo} after: ${after.issues.length} issues, closest pass ${after.closestPassM.toFixed(2)} m, ` +
        `${before.duration} -> ${r.player.duration} s | card "${r.safety.cardText.join(" / ")}", no button, 0 ticks | ${fix.change}`,
    )
  }
}
