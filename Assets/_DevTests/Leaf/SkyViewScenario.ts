// LEAF scenario "sky-view" (spec section 13). Run it in Evening Outdoor, with
// the Preview camera at the reset pose (eye at (0, 0, 0), 173.3 cm above the
// street); every other scenario runs in Evening Room. Dev only, no network.
//
// shot "none" (the test):
//   1. Celebration on the table; Sky pressed with a pinch: a tick, the status
//      row reads "Sky view · 230 m away" and Sky is on.
//   2. The lift completes in 1.5 s with our own time under 50 ms in every
//      frame (SkyView's pose step plus the player's update). The swarm is at
//      true scale, 230 m away on the profile heading, its ground on the
//      street; the venue is gone; the drone core subtends 0.15 deg; every
//      drone's LED matches the skyline reveal. Takeoff still plays at 4x.
//   3. Celebration's issue in the sky: playback stops at it, the ring sits at
//      the real issue location (true depth, the same point as the drones),
//      about 2 deg across, the conflict tone plays from it, the leader runs
//      from the ring to the card, the card is as on the table. Respace fixes it.
//   4. Fix all in the sky: AI fixture prompt 2 ("Fix all · 3", no network)
//      composes, plays into its first issue in the sky, and one press reaches
//      Fixed with zero issues.
//   5. Sky again: "Table view", the lift reverses in 1.5 s under 50 ms, and
//      the swarm, the venue, the glow and the LEDs are exactly as on the table.
//
// Other shots set up a frame for a screenshot with direct calls (no pinches,
// so the camera can look at the sky), pause, and hide LEAF's overlay:
//   sun, logo        Opening in the sky, mid sun hold / mid logo hold
//   issue, fixed     Celebration's issue card in the sky, before / after Respace
//   liftmid          Opening's sun hold, the lift held halfway
//   table            Opening's sun hold on the table (Evening Outdoor)
//   play             Opening playing in the sky from 0:18, left running (perf trace)
//   playtable        the same on the table (the perf baseline)

import {Scenario} from "Leaf.lspkg/Scenarios/scenario/Scenario"
import {ScenarioConfig} from "Leaf.lspkg/Scenarios/scenario/ScenarioConfig"
import {Logger} from "Leaf.lspkg/Utils/common/Logger"
import {expect} from "Leaf.lspkg/Utils/common/Expect"
import {sleep} from "Leaf.lspkg/Utils/common/Utils"
import {createShowFrame, evaluate} from "../../_Prototype/Scripts/Core/Evaluate"
import {groupIssues} from "../../_Prototype/Scripts/Core/Safety"
import {Sky, angleOfSize, elevationDeg, headingOf, revealLevel} from "../../_Prototype/Scripts/Core/SiteProfile"
import {Copy} from "../../_Prototype/Scripts/Core/Tokens"
import {CM_PER_M, Venue} from "../../_Prototype/Scripts/Core/Venue"
import {AI_FIXTURES} from "./AiFixtures"
import {CONTROL, ConsoleInteractor, type ConsoleRig, type SkyRig, issueRaised, ready, skyRig} from "./ConsoleRig"

const TAG = "[LEAF sky-view]"
/** LED quantization in the renderer (6 bits) plus float noise. */
const LED_TOL = 1 / 63 + 1e-3

@component
export class SkyViewScenario extends Scenario {
  async run(config?: ScenarioConfig): Promise<void> {
    const shot = config?.get("shot") ?? "none"
    const r = await ready()
    const s = skyRig()
    expect(s.view.site.name).toBe("Preview · Evening Outdoor")
    if (shot !== "none") {
      await this.shot(shot, r, s)
      return
    }
    const hand = new ConsoleInteractor()

    // 1. Celebration on the table, then Sky.
    await hand.press(CONTROL.celebration)
    await sleep(300)
    expect(r.player.presetId).toBe("celebration")
    const ticks0 = r.audio.tickCount
    await hand.press(CONTROL.sky)
    expect(r.audio.tickCount - ticks0).toBe(1)
    expect(s.view.isSky).toBe(true)
    expect(r.ui.statusText).toBe(Copy.skyView(230))
    expect(r.ui.statusText).toBe("Sky view · 230 m away")
    expect(r.ui.liveTargets.length).toBeLessThan(7)
    const eye = s.view.eyeWorld
    print(`${TAG} eye at the press (${eye.x.toFixed(1)}, ${eye.y.toFixed(1)}, ${eye.z.toFixed(1)}) cm; status "${r.ui.statusText}"`)
    // Evening Outdoor: the eye is at the reset pose, 173.3 cm above the street (Evening Room's start pose is at y -104).
    expect(Math.abs(eye.y)).toBeLessThan(1)

    // 2. The lift.
    const up = await this.waitLift(s)
    expect(up.seconds).toBeGreaterThan(Sky.liftS - 0.1)
    expect(up.seconds).toBeLessThan(Sky.liftS + 0.15)
    expect(up.maxOwnMs).toBeLessThan(50)
    const swarmT = s.swarmObject.getTransform()
    const scale = swarmT.getWorldScale()
    expect(scale.x).toBeCloseTo(250, 3)
    expect(scale.y).toBeCloseTo(250, 3)
    const anchor = s.view.skyAnchorWorld
    const pos = swarmT.getWorldPosition()
    expect(pos.distance(anchor)).toBeLessThan(0.5)
    expect(Math.hypot(anchor.x - eye.x, anchor.z - eye.z)).toBeCloseTo(23000, 1)
    expect(headingOf(anchor.x - eye.x, anchor.z - eye.z)).toBeCloseTo(-0.3, 6)
    expect(anchor.y).toBeCloseTo(eye.y - 173.3, 3)
    // The image plane faces the eye: show +z points back at it.
    const facing = swarmT.forward
    const toEye = new vec3(eye.x - anchor.x, 0, eye.z - anchor.z).normalize()
    expect(facing.dot(toEye)).toBeGreaterThan(0.99999)
    expect(s.venue.opacity).toBe(0)
    expect(s.venue.getSceneObject().enabled).toBe(false)
    // The drone core subtends 0.15 deg at the formation center.
    const center = swarmT.getWorldTransform().multiplyPoint(new vec3(0, Venue.formationCenterAltM * CM_PER_M, 0))
    const coreDeg = angleOfSize(2 * s.swarm.coreFraction * s.swarm.dotHalfSizeCm, eye.distance(center))
    expect(coreDeg).toBeCloseTo(Sky.dotAngleDeg, 6)
    expect(s.swarm.revealWeightNow).toBe(1)
    await sleep(100)
    const rev = this.checkReveal(r, s)
    expect(rev.worst).toBeLessThan(LED_TOL)
    // Takeoff still plays at 4x in the sky.
    expect(r.player.label).toBe(Copy.takeoff)
    const t0 = r.player.time
    const w0 = getTime()
    await sleep(500)
    const rate = (r.player.time - t0) / (getTime() - w0)
    expect(rate).toBeGreaterThan(3.5)
    expect(rate).toBeLessThan(4.5)
    print(
      `${TAG} lift up: ${up.seconds.toFixed(3)} s, ${up.frames} frames, our own time at most ${up.maxOwnMs.toFixed(1)} ms ` +
        `(sky ${up.maxSkyMs.toFixed(1)} + player ${up.maxPlayerMs.toFixed(1)}) | scale ${scale.x.toFixed(3)}, anchor ` +
        `(${anchor.x.toFixed(1)}, ${anchor.y.toFixed(1)}, ${anchor.z.toFixed(1)}) cm, heading ${s.view.headingDeg.toFixed(2)} deg | ` +
        `venue ${s.venue.opacity}, core ${coreDeg.toFixed(4)} deg (half quad ${s.swarm.dotHalfSizeCm.toFixed(1)} cm) | reveal: ` +
        `${rev.hidden} hidden, ${rev.partial} rising, ${rev.lit} lit, worst LED error ${rev.worst.toFixed(4)} | takeoff ${rate.toFixed(2)}x`,
    )

    // 3. Celebration's issue in the sky.
    const report = r.player.safety!
    r.player.seek(report.issues[0].time - 2)
    if (!r.player.isPlaying) {
      r.player.play()
    }
    await issueRaised(r)
    await sleep(300)
    const issue = r.player.activeIssue!.shown
    this.checkRing(r, s, "Celebration")
    // The reveal with the formation in the air (on the pad every drone is below the skyline).
    const air = this.checkReveal(r, s)
    expect(air.worst).toBeLessThan(LED_TOL)
    expect(air.lit).toBeGreaterThan(0)
    print(`${TAG} reveal at ${r.player.time.toFixed(2)} s: ${air.hidden} hidden, ${air.partial} rising, ${air.lit} lit, worst LED error ${air.worst.toFixed(4)}`)
    expect(r.safety.cardText.join(" / ")).toBe("Too dense / 0.1 m apart / min 1.5 m")
    expect(r.safety.fixLabel).toBe("Respace")
    const live = r.ui.inputPausedByControl
    expect(live["Sky"]).toBe(false)
    expect(r.ui.liveTargets.length).toBeLessThan(7)
    await hand.press(CONTROL.fix)
    expect(r.player.safety!.issues.length).toBe(0)
    expect(r.safety.isFixedCard).toBe(true)
    expect(r.safety.cardText.join(" / ")).toBe("Fixed / Closest 1.58 m / 69 of 300 lit")
    print(`${TAG} Celebration in the sky: ${issue.type} ${issue.value.toFixed(2)} m at ${issue.time.toFixed(2)} s; Respace -> "${r.safety.cardText.join(" / ")}"`)
    await sleep(800)

    // 4. Fix all in the sky (AI fixture prompt 2, no network).
    let done = false
    r.player.compileStaged("ai", AI_FIXTURES["2"], {}, true, () => {
      done = true
    })
    for (let waited = 0; waited < 120000 && !done; waited += 50) {
      await sleep(50)
    }
    expect(done).toBe(true)
    const aiReport = r.player.safety!
    const groups = groupIssues(aiReport).length
    expect(groups).toBeGreaterThan(1)
    expect(s.view.isSky).toBe(true)
    r.player.seek(Math.max(0, aiReport.issues[0].time - 1))
    r.player.play()
    await issueRaised(r)
    await sleep(400)
    this.checkRing(r, s, "AI prompt 2")
    expect(r.safety.fixLabel).toBe(Copy.fixAll(groups))
    const aiCard = r.safety.cardText.join(" / ")
    await hand.press(CONTROL.fix)
    expect(r.player.safety!.issues.length).toBe(0)
    expect(r.safety.isFixedCard).toBe(true)
    expect(r.safety.cardText[0]).toBe("Fixed")
    print(`${TAG} Fix all in the sky: card "${aiCard}", button "${Copy.fixAll(groups)}" -> "${r.safety.cardText.join(" / ")}", 0 issues`)
    await sleep(800)

    // 5. Back to the table.
    await hand.press(CONTROL.sky)
    expect(s.view.isSky).toBe(false)
    expect(r.ui.statusText).toBe(Copy.tableView)
    const down = await this.waitLift(s)
    expect(down.seconds).toBeGreaterThan(Sky.liftS - 0.1)
    expect(down.seconds).toBeLessThan(Sky.liftS + 0.15)
    expect(down.maxOwnMs).toBeLessThan(50)
    await sleep(100)
    const lp = swarmT.getLocalPosition()
    const ls = swarmT.getLocalScale()
    const lr = swarmT.getLocalRotation()
    expect(lp.length).toBeLessThan(1e-4)
    expect(Math.abs(ls.x - 1) + Math.abs(ls.y - 1) + Math.abs(ls.z - 1)).toBeLessThan(1e-5)
    expect(Math.abs(lr.w)).toBeGreaterThan(0.999999)
    expect(s.venue.opacity).toBe(1)
    expect(s.venue.getSceneObject().enabled).toBe(true)
    expect(s.swarm.dotHalfSizeCm).toBeCloseTo(s.swarm.dotSizeCm, 6)
    expect(s.swarm.revealWeightNow).toBe(0)
    const back = this.checkReveal(r, s)
    expect(back.worst).toBeLessThan(LED_TOL)
    print(
      `${TAG} lift down: ${down.seconds.toFixed(3)} s, ${down.frames} frames, our own time at most ${down.maxOwnMs.toFixed(1)} ms | ` +
        `table pose restored, venue ${s.venue.opacity}, dot ${s.swarm.dotHalfSizeCm.toFixed(2)} cm, LEDs as evaluated (worst ${back.worst.toFixed(4)})`,
    )
  }

  /** Waits for the lift to end and returns its stats. */
  private async waitLift(s: SkyRig) {
    for (let waited = 0; waited < 4000; waited += 50) {
      const st = s.view.liftStats
      if (st && st.done && !s.view.isLifting) {
        return st
      }
      await sleep(50)
    }
    throw new Error("the lift did not finish within 4 s")
  }

  /** Each drone's drawn LED against evaluate() and the reveal by elevation from the eye. */
  private checkReveal(r: ConsoleRig, s: SkyRig): {worst: number; hidden: number; partial: number; lit: number} {
    const show = r.player.compiled!
    const frame = evaluate(show, r.player.time, createShowFrame(show))
    const toWorld = s.swarmObject.getTransform().getWorldTransform()
    const eye = s.view.eyeWorld
    const w = s.swarm.revealWeightNow
    let worst = 0
    let hidden = 0
    let partial = 0
    let lit = 0
    const n = Math.min(s.swarm.count, frame.ledOn.length)
    for (let d = 0; d < n; d++) {
      const p = toWorld.multiplyPoint(
        new vec3(frame.positions[d * 3] * CM_PER_M, frame.positions[d * 3 + 1] * CM_PER_M, frame.positions[d * 3 + 2] * CM_PER_M),
      )
      const level = revealLevel(elevationDeg(eye, p), s.view.site.skylineRevealDeg)
      const want = frame.ledOn[d] * (1 - w * (1 - level))
      worst = Math.max(worst, Math.abs(s.swarm.ledLevel(d) - want))
      if (frame.ledOn[d] > 0) {
        if (level <= 0) hidden++
        else if (level < 1) partial++
        else lit++
      }
    }
    return {worst, hidden, partial, lit}
  }

  /** The ring at the real issue location, about 2 deg across, the tone from it, the leader from it to the card. */
  private checkRing(r: ConsoleRig, s: SkyRig, what: string): void {
    const issue = r.safety.ringIssue!
    expect(r.safety.isRingOn).toBe(true)
    const truth = s.swarmObject
      .getTransform()
      .getWorldTransform()
      .multiplyPoint(new vec3(issue.location.x * CM_PER_M, issue.location.y * CM_PER_M, issue.location.z * CM_PER_M))
    const ring = r.safety.ringWorldPosition
    const eye = s.view.eyeWorld
    const dist = eye.distance(ring)
    const diameterDeg = angleOfSize(2 * r.safety.ringRadiusWorldCm, dist)
    const tone = r.audio.conflictPosition
    const toneDir = tone.sub(eye).normalize().dot(ring.sub(eye).normalize())
    const [from, to] = r.safety.leaderEnds
    expect(ring.distance(truth)).toBeLessThan(1)
    expect(dist).toBeGreaterThan(20000)
    expect(diameterDeg).toBeCloseTo(Sky.ringAngleDeg, 4)
    expect(toneDir).toBeGreaterThan(0.999999)
    expect(r.safety.isLeaderOn).toBe(true)
    expect(from.distance(ring)).toBeLessThan(r.safety.ringRadiusWorldCm * 1.4)
    expect(eye.distance(to)).toBeLessThan(150)
    print(
      `${TAG} ${what} ring: ${(ring.distance(truth)).toFixed(3)} cm from the issue's true position, ${(dist / 100).toFixed(1)} m away, ` +
        `${diameterDeg.toFixed(3)} deg across, elevation ${elevationDeg(eye, ring).toFixed(2)} deg; tone direction cos ${toneDir.toFixed(7)}; ` +
        `leader from ${(eye.distance(from) / 100).toFixed(1)} m to the card at ${(eye.distance(to) / 100).toFixed(2)} m`,
    )
  }

  /** Screenshot frames: direct calls, then pause and hide the overlay. */
  private async shot(shot: string, r: ConsoleRig, s: SkyRig): Promise<void> {
    // Hides LEAF's result overlay (as FixAllScenario does). LEAF also fades it out by itself
    // 5.5 s after the result, and any later log line shows it again: capture after 6 s.
    const hideOverlay = r.player.createEvent("DelayedCallbackEvent")
    hideOverlay.bind(() => {
      const overlay = (Logger as unknown as {overlay?: {root: SceneObject}}).overlay
      if (overlay) {
        overlay.root.enabled = false
      }
    })
    const holdMid = (index: number): number => {
      const holds = r.player.compiled!.segments.filter((g) => g.kind === "hold")
      const h = index < 0 ? holds[holds.length + index] : holds[index]
      return (h.t0 + h.t1) / 2
    }
    if (shot === "play" || shot === "playtable") {
      r.player.load("opening", false)
      await sleep(300)
      if (shot === "play") {
        s.view.toggle()
      }
      await sleep(1800)
      r.player.seek(18)
      r.player.play()
      await sleep(300)
    } else if (shot === "sun" || shot === "logo" || shot === "liftmid" || shot === "table") {
      r.player.load("opening", false)
      await sleep(300)
      r.player.seek(holdMid(shot === "logo" ? -1 : 0))
      r.player.pause()
      if (shot === "liftmid") {
        s.view.devHold(0.5)
      } else if (shot !== "table") {
        s.view.toggle()
      }
      await sleep(2000)
      r.player.pause()
    } else if (shot === "issue" || shot === "fixed") {
      r.player.load("celebration", false)
      await sleep(300)
      s.view.toggle()
      await sleep(1800)
      r.player.seek(r.player.safety!.issues[0].time - 1)
      r.player.play()
      await issueRaised(r)
      await sleep(600)
      if (shot === "fixed") {
        r.player.applyActiveFix()
        await sleep(700)
        r.player.pause()
      }
    }
    hideOverlay.reset(1)
    print(
      `${TAG} shot ${shot}: ${r.player.label} at ${r.player.time.toFixed(2)} s, lift ${s.view.lift.toFixed(2)}, ` +
        `card "${r.safety.cardText.join(" / ")}", ring ${r.safety.isRingOn}`,
    )
  }
}
