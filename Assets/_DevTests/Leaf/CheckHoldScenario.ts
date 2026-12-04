// LEAF scenario "check-hold" (decision after the P4 review: play while
// checking). Dev only. No network and no Gemini.
//
// Composes the live test 2 prompt 3 show (AiFixtures.ts) through
// ShowPlayer.compileStaged with autoplay, the path a live AI show takes. The
// show starts playing as soon as the compile is done; the scenario then jumps
// to just before the show's first issue (36.00 s), far ahead of the safety
// check, which runs in show order during playback. Expected:
//
//   hold     playback stops before the unchecked part, the status row reads
//            "Checking…" (in warn), the show is paused, and it is held short
//            of the issue (no card, no ticks: the report is not ready).
//   issue    once the check has moved past it and the report is ready,
//            playback goes on and stops exactly at the first issue with its
//            card and "Fix all · 6"; the track has its 6 ticks.
//   fix      a pinch on Fix all (applied when ready if Fix all is still being
//            prepared) clears every issue: the card says "Fixed".

import {Scenario} from "Leaf.lspkg/Scenarios/scenario/Scenario"
import {expect} from "Leaf.lspkg/Utils/common/Expect"
import {sleep} from "Leaf.lspkg/Utils/common/Utils"
import {Copy} from "../../_Prototype/Scripts/Core/Tokens"
import {type StagedResult} from "../../_Prototype/Scripts/Lens/ShowPlayer"
import {AI_FIXTURES} from "./AiFixtures"
import {CONTROL, ConsoleInteractor, ready} from "./ConsoleRig"

const TAG = "[LEAF check-hold]"
/** Prompt 3's first issue (speed into "2"), from the core tests. */
const FIRST_ISSUE_S = 36
/** Where the scenario jumps when the show starts playing. */
const JUMP_TO_S = FIRST_ISSUE_S - 1
const WAIT_MS = 300000

@component
export class CheckHoldScenario extends Scenario {
  async run(): Promise<void> {
    const r = await ready()
    const hand = new ConsoleInteractor()

    let staged: StagedResult | null = null
    let jumped = false
    r.player.compileStaged(
      "ai",
      AI_FIXTURES["3"],
      {},
      true,
      (res) => {
        staged = res
      },
      () => {
        // Playing, check not done: jump ahead of it.
        r.player.seek(JUMP_TO_S)
        jumped = true
      },
    )

    // Hold: "Checking…", paused short of the issue, no card and no ticks yet.
    let waited = 0
    for (; waited < WAIT_MS && !r.player.isWaitingForCheck && staged === null; waited += 20) {
      await sleep(20)
    }
    expect(jumped).toBe(true)
    expect(r.player.isWaitingForCheck).toBe(true)
    await sleep(100)
    // UI polish: "Checking…" is the pill's state now, in warn, not a row-1 status.
    const status = r.ui.pillState.text
    const heldAt = r.player.time
    print(
      `${TAG} held at ${heldAt.toFixed(3)} s with "${status}", playing ${r.player.isPlaying}, report ` +
        `${r.player.safety ? "ready" : "not ready"}, ticks ${r.ui.issueTickTimes.length}, card ${r.safety.isShowing}`,
    )
    expect(status).toBe(Copy.checking)
    expect(r.ui.pillState.token).toBe("warn")
    expect(r.player.isPlaying).toBe(false)
    expect(heldAt).toBeLessThan(FIRST_ISSUE_S)
    expect(r.safety.isShowing).toBe(false)

    // Issue: the card at exactly the first issue once the report is ready.
    for (waited = 0; waited < WAIT_MS && !r.player.activeIssue; waited += 50) {
      await sleep(50)
    }
    const raised = r.player.activeIssue
    expect(raised !== null).toBe(true)
    const report = r.player.safety!
    expect(report !== null).toBe(true)
    expect(raised!.trigger).toBe(report.issues[0])
    expect(Math.abs(r.player.time - report.issues[0].time)).toBeLessThan(1e-6)
    expect(r.player.isPlaying).toBe(false)
    await sleep(300)
    expect(r.safety.isShowing).toBe(true)
    expect(r.safety.fixLabel).toBe(Copy.fixAll(6))
    expect(r.ui.issueTickTimes.length).toBe(report.issues.length)
    const holds = r.player.checkHoldStats
    print(
      `${TAG} card at ${r.player.time.toFixed(2)} s (first issue ${report.issues[0].type} ${report.issues[0].value.toFixed(2)} ` +
        `@${report.issues[0].time.toFixed(2)} s): "${r.safety.cardText.join(" / ")}", button "${r.safety.fixLabel}", ` +
        `${r.ui.issueTickTimes.length} ticks | holds ${holds.count}, ${holds.totalS.toFixed(2)} s | Fix all ` +
        `${staged === null ? "still being prepared" : "ready"}`,
    )

    // Fix: applied when ready.
    await hand.press(CONTROL.fix)
    for (waited = 0; waited < WAIT_MS && !r.player.lastFix; waited += 50) {
      await sleep(50)
    }
    expect(r.player.lastFix !== null).toBe(true)
    expect(r.player.safety!.issues.length).toBe(0)
    expect(r.safety.isFixedCard).toBe(true)
    expect(r.safety.cardText[0]).toBe(Copy.fixedHeadline)
    const s = staged as StagedResult | null
    print(
      `${TAG} fixed: "${r.safety.cardText.join(" / ")}" | compose to playing ${s ? s.playingMs.toFixed(0) : "?"} ms, report ` +
        `${s ? s.checkMs.toFixed(0) : "?"} ms, job ${s ? s.wallMs.toFixed(0) : "?"} ms, longest frame ` +
        `${s ? s.longestFrameMs.toFixed(1) : "?"} ms (most chunk time in a frame ${s ? s.longestChunkSumMs.toFixed(1) : "?"} ms, ` +
        `ours ${s ? s.longestOwnChunkSumMs.toFixed(1) : "?"} ms, single-chunk engine pause frames ${s ? s.pauseFrames : "?"}, ` +
        `most outside the chunks ${s ? s.longestOutsideMs.toFixed(1) : "?"} ms)`,
    )
    await sleep(700)
    r.player.pause()
  }
}
