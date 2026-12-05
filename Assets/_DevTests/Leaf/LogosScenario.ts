// LEAF scenario "logos" (L1: client logos as the finale). Dev only.
//
// Runs with a mocked logo library (LogoLibrary.devMock = LogoFixtures: the two
// files of docs/prototype/logos), so there is no network; the AI client's dev
// mock counts calls and must stay at 0 (no Gemini). Pinches are LEAF
// interactors.
//
//   chooser     Compose: Use sample, Your idea, Logos; 6 live targets (play,
//               Sky, Compose, the three choices); chips and scrub at 50 %.
//   list        Logos: "Loading logos…", then two tiles newest first: peaks
//               (dot preview of its drone points, name in text) and badge
//               (no dots, muted); live targets Sky, two tiles and Back; play,
//               scrub, chips and Compose at 50 %.
//   cache       Back returns to the chooser; Logos again lists without
//               downloading again (session cache).
//   rejected    badge: "Logo rejected / has a transform" on the card, then
//               the tiles again after 3 s.
//   pick        peaks on Celebration: "Logo · peaks" while it compiles, then
//               it plays with "Logo · peaks · N drones", N = the new logo
//               scene's lit drones (a scene added before landing).
//   check       the safety check ends with issues (Fix all · 2, as in Node);
//               playback raises the usual card, Fix all clears them (Fixed),
//               the logo scene still draws peaks.
//   unavailable a listing that fails: "Logos unavailable / the show plays on",
//               the chooser closes and the show plays on.
//
// Parameter phase: "check" (default) runs all of the above. "chooser" and
// "list" leave the chooser or the Logos card up for a screenshot; "loading"
// lists, then shows the loading placeholders again and leaves them up (the
// mocked listing takes 4 ms, too short to capture; UI polish). "finale"
// applies peaks to Opening, fixes its issue, and pauses in the logo hold for
// the table screenshot; "finale-sky" does the same, then turns Sky view on
// (run it in Evening Outdoor). LEAF's result overlay hides after 1 s in the
// screenshot phases.

import {Scenario} from "Leaf.lspkg/Scenarios/scenario/Scenario"
import {ScenarioConfig} from "Leaf.lspkg/Scenarios/scenario/ScenarioConfig"
import {Logger} from "Leaf.lspkg/Utils/common/Logger"
import {expect} from "Leaf.lspkg/Utils/common/Expect"
import {sleep} from "Leaf.lspkg/Utils/common/Utils"
import {groupIssues} from "../../_Prototype/Scripts/Core/Safety"
import {tileReason} from "../../_Prototype/Scripts/Core/SvgLogo"
import {Copy} from "../../_Prototype/Scripts/Core/Tokens"
import {CHOOSER_NAMES, LOGO_CARD_NAMES} from "../../_Prototype/Scripts/Lens/PromptCard"
import {LOGO_FIXTURE_FILES} from "./LogoFixtures"
import {CONTROL, ConsoleInteractor, type ConsoleRig, issueRaised, ready} from "./ConsoleRig"

const TAG = "[LEAF logos]"
/** The preview runs Core 20 to 140 times slower than Node: a logo show compiles, checks and fixes within this. */
const COMPILE_WAIT_MS = 300000

@component
export class LogosScenario extends Scenario {
  async run(config?: ScenarioConfig): Promise<void> {
    const phase = config?.get("phase") ?? "check"
    const r = await ready()
    const hand = new ConsoleInteractor()
    const flow = r.ui.compose!
    const card = r.ui.promptCard!
    const library = r.ui.logoLibrary!
    const client = r.ui.choreographClient!
    expect(flow !== null && card !== null && library !== null && client !== null).toBe(true)
    let geminiCalls = 0
    client.devMock = () => {
      geminiCalls++
      return null
    }
    library.devMock = LOGO_FIXTURE_FILES
    const hideOverlay = (): void => {
      const e = r.player.createEvent("DelayedCallbackEvent")
      e.bind(() => {
        const overlay = (Logger as unknown as {overlay?: {root: SceneObject}}).overlay
        if (overlay) {
          overlay.root.enabled = false
        }
      })
      e.reset(1)
    }
    let leaveUp = false
    try {
      if (phase === "chooser" || phase === "list" || phase === "loading") {
        await hand.press(CONTROL.compose)
        if (phase !== "chooser") {
          await hand.press(CHOOSER_NAMES.logos)
          await this.listed(card)
        }
        if (phase === "loading") {
          card.showLogos("loading", [])
          expect(card.logoCardState).toBe("loading")
        }
        await sleep(400)
        leaveUp = true
        hideOverlay()
        print(`${TAG} ${phase} left up for a screenshot: "${card.text.join(" / ")}", tiles ${JSON.stringify(card.logoTiles)}, live targets ${r.ui.liveTargets.join(", ")}`)
        return
      }
      if (phase === "finale" || phase === "finale-sky") {
        await this.finale(r, hand, phase === "finale-sky")
        leaveUp = true
        hideOverlay()
        return
      }
      await this.check(r, hand)
      expect(geminiCalls).toBe(0)
      print(`${TAG} Gemini calls ${geminiCalls}, network calls 0 (mocked library)`)
    } finally {
      client.devMock = null
      if (!leaveUp) {
        library.devMock = null
        flow.cancel()
      }
    }
  }

  private async check(r: ConsoleRig, hand: ConsoleInteractor): Promise<void> {
    const flow = r.ui.compose!
    const card = r.ui.promptCard!
    const library = r.ui.logoLibrary!
    if (r.player.presetId !== "celebration") {
      await hand.press(CONTROL.celebration)
    }
    await sleep(300)
    if (!r.player.isPlaying) {
      await hand.press(CONTROL.play)
    }
    await sleep(300)
    expect(r.player.isPlaying).toBe(true)

    // 1. Chooser: three choices, 6 live targets, chips and scrub receded, show paused.
    await hand.press(CONTROL.compose)
    await sleep(300)
    expect(flow.currentStage).toBe("choosing")
    const chooserLive = r.ui.liveTargets.join(",")
    expect(chooserLive).toBe(["PlayPause", "Sky", "Compose", CHOOSER_NAMES.useSample, CHOOSER_NAMES.yourIdea, CHOOSER_NAMES.logos].join(","))
    expect(r.ui.recedeLevel).toBeCloseTo(0.5, 3)
    expect(r.ui.scrubRecedeLevel).toBeCloseTo(0.5, 3)
    expect(r.ui.playRecedeLevel).toBeCloseTo(1, 3)
    expect(r.ui.composeRecedeLevel).toBeCloseTo(1, 3)
    expect(r.player.isPlaying).toBe(false)

    // 2. Logos: loading, then two tiles newest first, with previews; Sky, tiles and Back live.
    const stats0 = library.stats
    await hand.press(CHOOSER_NAMES.logos)
    expect(flow.currentStage).toBe("logos")
    await this.listed(card)
    await sleep(300)
    const tiles = card.logoTiles
    expect(tiles.length).toBe(2)
    expect(tiles[0].id).toBe("peaks.svg")
    expect(tiles[0].name).toBe("peaks")
    expect(tiles[0].token).toBe("text")
    expect(tiles[0].dots).toBeGreaterThan(20)
    expect(tiles[1].id).toBe("badge.svg")
    expect(tiles[1].dots).toBe(0)
    // UI polish: a rejected tile shows a warn "Rejected" badge over its one-line reason, no name.
    expect(tiles[1].token).toBe("warn")
    expect(tiles[1].name).toBe("")
    // The tile shows a short label ("transform"), whole; the card shows the full reason on tap (step 4).
    expect(tiles[1].reason).toBe(tileReason("has a transform"))
    expect(tiles[1].reason).toBe("transform")
    expect(card.text[0]).toBe(Copy.eyebrowLogos)
    expect(card.eyebrowText).toBe(Copy.eyebrowLogos)
    const listLive = r.ui.liveTargets
    expect(listLive.join(",")).toBe(["Sky", LOGO_CARD_NAMES.tile(0), LOGO_CARD_NAMES.tile(1), LOGO_CARD_NAMES.back].join(","))
    expect(listLive.length).toBeLessThan(7)
    expect(r.ui.playRecedeLevel).toBeCloseTo(0.5, 3)
    expect(r.ui.scrubRecedeLevel).toBeCloseTo(0.5, 3)
    expect(r.ui.composeRecedeLevel).toBeCloseTo(0.5, 3)
    expect(r.ui.recedeLevel).toBeCloseTo(0.5, 3)
    const stats1 = library.stats
    expect(stats1.downloads - stats0.downloads).toBe(stats0.cached === 0 ? 2 : 0)

    // 3. Back, then Logos again: listed again, nothing downloaded again (session cache).
    await hand.press(LOGO_CARD_NAMES.back)
    await sleep(250)
    expect(flow.currentStage).toBe("choosing")
    expect(card.shownMode).toBe("chooser")
    await hand.press(CHOOSER_NAMES.logos)
    await this.listed(card)
    const stats2 = library.stats
    expect(stats2.lists).toBe(stats1.lists + 1)
    expect(stats2.downloads).toBe(stats1.downloads)

    // 4. The rejected file: its reason on the card, then the tiles again.
    const ticks0 = r.audio.tickCount
    await hand.press(LOGO_CARD_NAMES.tile(1))
    await sleep(250)
    expect(r.audio.tickCount - ticks0).toBe(1)
    expect(card.shownMode).toBe("message")
    const rejected = card.text.join(" / ")
    expect(rejected).toBe(Copy.cardLines(Copy.logoRejected("has a transform")).join(" / "))
    expect(flow.lastOutcome).toBe("logo rejected")
    await sleep(3400)
    expect(card.shownMode).toBe("logos")
    expect(flow.currentStage).toBe("logos")

    // 5. Pick peaks: it becomes the finale of Celebration (a logo scene before landing), compiled like an AI show.
    await hand.press(LOGO_CARD_NAMES.tile(0))
    await sleep(100)
    const pending = r.ui.statusText
    expect(pending).toBe(Copy.logoPending("peaks"))
    for (let waited = 0; waited < COMPILE_WAIT_MS && flow.isBusy; waited += 100) {
      await sleep(100)
    }
    expect(flow.lastOutcome).toBe("logo")
    expect(r.player.presetId).toBe("logo")
    const run = flow.lastLogo!
    expect(run.applied.how).toBe("appended")
    const show = r.player.compiled!
    const scene = show.scenes[run.applied.sceneIndex]
    expect(scene.spec.logoId).toBe("peaks.svg")
    expect(run.drones).toBe(scene.activeCount)
    expect(run.status).toBe(Copy.logoStatus("peaks", scene.activeCount))
    await sleep(100)
    const shownStatus = r.ui.statusText
    expect(shownStatus).toBe(run.status)

    // 6. The check: Fix all, the usual card, Fixed.
    for (let waited = 0; waited < COMPILE_WAIT_MS && (r.player.isPreparing || r.player.safety === null); waited += 100) {
      await sleep(100)
    }
    const report = r.player.safety!
    const groups = groupIssues(report).length
    expect(report.issues.length).toBeGreaterThan(0)
    expect(groups).toBeGreaterThan(1)
    expect(r.ui.issueTickTimes.length).toBe(report.issues.length)
    r.player.seek(Math.max(0, report.issues[0].time - 1))
    r.player.play()
    await issueRaised(r)
    await sleep(400)
    expect(r.safety.isShowing).toBe(true)
    expect(r.safety.fixLabel).toBe(Copy.fixAll(groups))
    const issueCard = r.safety.cardText.join(" / ")
    await hand.press(CONTROL.fix)
    for (let waited = 0; waited < COMPILE_WAIT_MS && !r.safety.isFixedCard && !r.player.isPartlyFixed; waited += 100) {
      await sleep(100)
    }
    const after = r.player.safety!
    const headline = r.safety.cardText[0]
    expect(headline === Copy.fixedHeadline || headline === "Partly fixed").toBe(true)
    expect(r.player.compiled!.scenes[run.applied.sceneIndex].spec.logoId).toBe("peaks.svg")
    const fixedCard = r.safety.cardText.join(" / ")
    await sleep(700)

    // 7. Unavailable: the listing fails, the card says so, the show plays on.
    library.devMock = "fail"
    if (r.safety.isShowing) {
      await sleep(3500)
    }
    if (!r.player.isPlaying) {
      r.player.play()
    }
    await sleep(200)
    await hand.press(CONTROL.compose)
    await hand.press(CHOOSER_NAMES.logos)
    for (let waited = 0; waited < 5000 && flow.currentStage === "logos"; waited += 50) {
      await sleep(50)
    }
    await sleep(200)
    expect(flow.lastOutcome).toBe("logos unavailable")
    expect(flow.currentStage).toBe("idle")
    const unavailable = card.text.join(" / ")
    expect(unavailable).toBe(Copy.cardLines(Copy.logosUnavailable).join(" / "))
    expect(r.player.isPlaying).toBe(true)
    expect(r.ui.liveTargets.length).toBe(6)
    library.devMock = null

    print(
      `${TAG} chooser live ${chooserLive} | list: ${tiles.map((t) => `${t.id} "${t.name}" ${t.token} ${t.dots} dots`).join(", ")}; ` +
        `live ${listLive.join(",")} (${listLive.length}); downloads ${stats1.downloads - stats0.downloads}, cached on reopen (lists ${stats2.lists}, ` +
        `downloads ${stats2.downloads}) | rejected card "${rejected}" | pick: pending "${pending}", playing "${shownStatus}" ` +
        `(${run.applied.change}) | check: ${report.issues.length} issues in ${groups} groups, card "${issueCard}" -> "${fixedCard}", ` +
        `closest ${after.closestPassM.toFixed(2)} m, ${after.issues.length} left | unavailable card "${unavailable}", show plays on`,
    )
  }

  /** Opening + peaks, its issue fixed, paused in the logo hold (the table and sky screenshots). */
  private async finale(r: ConsoleRig, hand: ConsoleInteractor, sky: boolean): Promise<void> {
    const flow = r.ui.compose!
    if (r.player.presetId !== "opening") {
      await hand.press(CONTROL.opening)
      await sleep(300)
    }
    await hand.press(CONTROL.compose)
    await hand.press(CHOOSER_NAMES.logos)
    await this.listed(r.ui.promptCard!)
    await hand.press(LOGO_CARD_NAMES.tile(0))
    for (let waited = 0; waited < COMPILE_WAIT_MS && (flow.isBusy || r.player.isPreparing || r.player.safety === null); waited += 100) {
      await sleep(100)
    }
    expect(r.player.presetId).toBe("logo")
    const run = flow.lastLogo!
    let report = r.player.safety!
    if (report.issues.length > 0) {
      r.player.seek(Math.max(0, report.issues[0].time - 1))
      r.player.play()
      await issueRaised(r)
      await sleep(400)
      await hand.press(CONTROL.fix)
      for (let waited = 0; waited < COMPILE_WAIT_MS && !r.safety.isFixedCard && !r.player.isPartlyFixed; waited += 100) {
        await sleep(100)
      }
      report = r.player.safety!
    }
    const show = r.player.compiled!
    const hold = show.segments.find((g) => g.kind === "hold" && g.sceneIndex === run.applied.sceneIndex)!
    r.player.seek((hold.t0 + hold.t1) / 2)
    r.player.pause()
    if (sky) {
      await hand.press(CONTROL.sky)
      await sleep(2600)
    }
    await sleep(300)
    print(
      `${TAG} finale${sky ? " (Sky)" : ""}: Opening + peaks, ${run.applied.how} scene ${run.applied.sceneIndex + 1}, ` +
        `${show.scenes[run.applied.sceneIndex].activeCount} drones, paused at ${r.player.time.toFixed(2)} s; ${report.issues.length} issues left, ` +
        `closest ${report.closestPassM.toFixed(2)} m; status "${r.ui.statusText}"`,
    )
  }

  /** Waits until the Logos card shows its tiles. */
  private async listed(card: {logoCardState: string}): Promise<void> {
    for (let waited = 0; waited < 8000 && card.logoCardState !== "list"; waited += 50) {
      await sleep(50)
    }
    expect(card.logoCardState).toBe("list")
  }
}
