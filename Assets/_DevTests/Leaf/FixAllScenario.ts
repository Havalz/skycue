// LEAF scenario "fix-all" (P4 review: Fix all, the move Respace, the per-frame
// compose budget). Dev only. No network and no Gemini.
//
// Loads one of the three AI fixtures from live tests 2 and 3 (AiFixtures.ts, the same
// specs as tools/fixtures/) through ShowPlayer.compileStaged, the exact path
// a live AI show takes after the Edge Function answers, then:
//
//   compose     composes with autoplay on, as a live AI show does: the show
//               plays as soon as the compile is done, and the check and Fix
//               all go on during takeoff. Reports compose to playing, to the
//               report and to the end of the job, any "Checking…" holds,
//               frames, chunks, compute, our own chunk time in one frame
//               (must stay under 50 ms), the frames with a single-chunk
//               engine pause (a chunk 30 ms or more over its prediction:
//               accepted when the frame stays under 100 ms, and reported,
//               spec section 5, final), the longest frame including any
//               pause between chunks (under 100 ms), the longest single
//               chunk and the longest real frame.
//   before      plays into the first issue: playback stops, the card shows
//               the issue and one button, "Fix all · N" (N issue groups).
//   after       (phase "after" only) pinches Fix all with a LEAF interactor:
//               zero issues, the same card turns to "Fixed" with the total
//               cost and no button, the chime plays, the ticks go.
//
// Parameters: prompt "1", "2" (live test 3) or "3"; phase "before" (leaves the open card on
// screen for a screenshot), "after" (leaves the Fixed card, paused) or "air" (after, then
// pauses in the middle of the last hold with no card: a clean in-air shot, added for P5).
// Every phase hides LEAF's result overlay 1 s after the run, for screenshots (it reaches
// into LEAF's private Logger.overlay, as ai-live does; dev only).

import {Scenario} from "Leaf.lspkg/Scenarios/scenario/Scenario"
import {ScenarioConfig} from "Leaf.lspkg/Scenarios/scenario/ScenarioConfig"
import {expect} from "Leaf.lspkg/Utils/common/Expect"
import {Logger} from "Leaf.lspkg/Utils/common/Logger"
import {sleep} from "Leaf.lspkg/Utils/common/Utils"
import {fixedCardCopy} from "../../_Prototype/Scripts/Core/Fixes"
import {groupIssues} from "../../_Prototype/Scripts/Core/Safety"
import {Copy} from "../../_Prototype/Scripts/Core/Tokens"
import {
  COMPOSE_FRAME_BUDGET_MS,
  ENGINE_PAUSE_LIMIT_MS,
  OWN_CHUNK_LIMIT_MS,
  type StagedResult,
} from "../../_Prototype/Scripts/Lens/ShowPlayer"
import {AI_FIXTURES} from "./AiFixtures"
import {CONTROL, ConsoleInteractor, issueRaised, ready} from "./ConsoleRig"

const TAG = "[LEAF fix-all]"
/** Our own chunks in one frame while composing stay under this (spec section 5, final). */
const CHUNK_LIMIT_MS = OWN_CHUNK_LIMIT_MS
/** An occasional single-chunk engine pause, or a pause between chunks, is accepted under this, and reported (spec section 5, final). */
const PAUSE_LIMIT_MS = ENGINE_PAUSE_LIMIT_MS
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
    // Hide LEAF's result overlay 1 s after the run, from an event the ShowPlayer owns (it outlives the scenario).
    const hideOverlay = r.player.createEvent("DelayedCallbackEvent")
    hideOverlay.bind(() => {
      const overlay = (Logger as unknown as {overlay?: {root: SceneObject}}).overlay
      if (overlay) {
        overlay.root.enabled = false
      }
    })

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
        `most chunk time in a frame ${st.longestChunkSumMs.toFixed(1)} ms (ours ${st.longestOwnChunkSumMs.toFixed(1)} ms), ` +
        `single-chunk engine pause frames ${st.pauseFrames}` +
        (st.pauseFrames > 0 ? ` (longest ${st.longestPauseFrameMs.toFixed(1)} ms at ${st.longestPause})` : "") +
        `, longest frame ${st.longestFrameMs.toFixed(1)} ms ` +
        `(${st.longestFrameStage}; most outside the chunks ${st.longestOutsideMs.toFixed(1)} ms), longest chunk ${st.longestStepMs.toFixed(1)} ms ` +
        `(${st.longestStep}), longest real frame ${st.longestDeltaMs.toFixed(1)} ms, wall ${st.wallMs.toFixed(0)} ms, ` +
        `budget ${COMPOSE_FRAME_BUDGET_MS} ms per frame | slowest chunks: ${st.slowestStages} | compute by stage: ${st.heaviestStages}`,
    )
    // Two-frame load (decision before P5): the load and the start each stay under the limit, on different frames.
    const lt = r.player.lastLoadTiming!
    print(
      `${TAG} prompt ${promptNo} two-frame load: load ${lt.loadMs.toFixed(1)} ms (${lt.loadParts}) | start ${lt.startMs.toFixed(1)} ms ` +
        `(${lt.startParts}), ${lt.framesApart} frame(s) apart`,
    )
    expect(lt.id).toBe("ai")
    expect(lt.loadMs).toBeLessThan(CHUNK_LIMIT_MS)
    expect(lt.startMs).toBeLessThan(CHUNK_LIMIT_MS)
    expect(lt.framesApart).toBeGreaterThan(0)
    // Frame rule (spec section 5, final): our own chunks under 50 ms in every frame; a frame with a single-chunk
    // engine pause, or a pause between chunks, stays under 100 ms. Pause frames are reported above, not failed.
    expect(st.longestOwnChunkSumMs).toBeLessThan(CHUNK_LIMIT_MS)
    expect(st.longestChunkSumMs).toBeLessThan(PAUSE_LIMIT_MS)
    expect(st.longestPauseFrameMs).toBeLessThan(PAUSE_LIMIT_MS)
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
      hideOverlay.reset(1)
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
    if (phase === "air") {
      // A clean in-air frame: the middle of the last hold, paused (the seek closes the Fixed card).
      const holds = r.player.compiled!.segments.filter((g) => g.kind === "hold")
      const last = holds[holds.length - 1]
      r.player.seek((last.t0 + last.t1) / 2)
      r.player.pause()
      print(`${TAG} prompt ${promptNo} air: paused at ${r.player.time.toFixed(2)} s, Fixed card ${r.safety.isFixedCard}`)
    }
    hideOverlay.reset(1)
    print(
      `${TAG} prompt ${promptNo} after: ${after.issues.length} issues, closest pass ${after.closestPassM.toFixed(2)} m, ` +
        `${before.duration} -> ${r.player.duration} s | card "${r.safety.cardText.join(" / ")}", no button, 0 ticks | ${fix.change}`,
    )
  }
}
