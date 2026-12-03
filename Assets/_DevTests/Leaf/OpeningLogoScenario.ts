// LEAF scenario "opening-logo" (P6): Opening ends with the SKYCUE mark before
// landing. In the Lens, the baked Opening has four scenes, the last hold before
// landing is the logo, the show is safe with zero issues, and playback flies
// from HELLO into the mark: the label reads "Scene 4 of 4 · Logo" and exactly
// the mark's drones are lit. Then it pauses in the middle of the logo hold and
// hides LEAF's result overlay 1 s after the run, so docs/prototype/p6-logo.png
// can be taken from the start pose (it reaches into LEAF's private
// Logger.overlay, as fix-all and ai-live do; dev only).

import {Scenario} from "Leaf.lspkg/Scenarios/scenario/Scenario"
import {expect} from "Leaf.lspkg/Utils/common/Expect"
import {Logger} from "Leaf.lspkg/Utils/common/Logger"
import {sleep} from "Leaf.lspkg/Utils/common/Utils"
import {evaluate} from "../../_Prototype/Scripts/Core/Evaluate"
import {CONTROL, ConsoleInteractor, ready} from "./ConsoleRig"

const TAG = "[LEAF opening-logo]"

@component
export class OpeningLogoScenario extends Scenario {
  async run(): Promise<void> {
    const r = await ready()
    const hand = new ConsoleInteractor()
    if (r.player.presetId !== "opening") {
      await hand.press(CONTROL.opening)
    }
    const hideOverlay = r.player.createEvent("DelayedCallbackEvent")
    hideOverlay.bind(() => {
      const overlay = (Logger as unknown as {overlay?: {root: SceneObject}}).overlay
      if (overlay) {
        overlay.root.enabled = false
      }
    })

    const show = r.player.compiled
    if (!show) {
      throw new Error("Opening is not loaded")
    }
    // Four scenes, the last one the mark, and its hold is the last segment before landing.
    expect(show.scenes.length).toBe(4)
    const logo = show.scenes[3]
    expect(logo.spec.shape).toBe("logo")
    const segs = show.segments
    const hold = segs[segs.length - 2]
    expect(segs[segs.length - 1].kind).toBe("landing")
    expect(hold.kind).toBe("hold")
    expect(hold.sceneIndex).toBe(3)

    // Safe: zero issues in the baked report the Lens hydrated.
    const report = r.player.safety
    if (!report) {
      throw new Error("Opening has no safety report")
    }
    expect(report.issues.length).toBe(0)

    // Fly from the end of HELLO into the mark in real playback.
    const into = segs[segs.length - 3]
    expect(into.kind).toBe("transition")
    r.player.seek(into.t1 - 1)
    if (!r.player.isPlaying) {
      r.player.play()
    }
    await sleep(1800)
    expect(r.player.time > hold.t0).toBe(true)
    expect(r.player.time < hold.t1).toBe(true)
    expect(r.player.label).toBe("Scene 4 of 4 · Logo")

    // Exactly the mark's drones are lit at this moment.
    const frame = evaluate(show, r.player.time)
    let lit = 0
    for (let i = 0; i < show.droneCount; i++) {
      if (frame.ledOn[i] > 0.5) {
        lit++
      }
    }
    expect(lit).toBe(logo.activeCount)

    // Hold in the middle of the logo for the screenshot.
    r.player.pause()
    r.player.seek((hold.t0 + hold.t1) / 2)
    hideOverlay.reset(1)
    print(
      `${TAG} scenes ${show.scenes.map((s) => s.label).join(", ")}; logo ${logo.spec.sizeM} m ${logo.spec.color}, ` +
        `${logo.activeCount} drones lit (${lit} in the frame), hold ${hold.t0.toFixed(1)}-${hold.t1.toFixed(1)} s, ` +
        `landing ${segs[segs.length - 1].t0.toFixed(1)}-${show.duration.toFixed(1)} s; ${report.issues.length} issues, ` +
        `closest pass ${report.closestPassM.toFixed(4)} m; paused at ${r.player.time.toFixed(2)} s, label "${r.player.label}"`,
    )
  }
}
