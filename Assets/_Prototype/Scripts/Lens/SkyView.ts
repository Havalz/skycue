// SkyView (spec section 13, Sky view; survey in docs/prototype/SKY_VIEW_PLAN.md).
//
// The Sky button on the console lifts the swarm from the table to true scale
// in the sky, and back. Nothing about the show changes: evaluate(), the
// safety check and every number stay as they are, and the show keeps playing
// in show time. Only the Swarm object's transform, the glow size and the LED
// levels the renderer draws change.
//
//   Site profile  Core/SiteProfile: "Preview · Evening Outdoor" in Lens
//                 Studio (heading +0.5 deg, 175 m, S4 site mask; S5 moved it
//                 from -0.3 deg, 230 m), "Open site" on a device (the user's
//                 facing, 230 m, no skyline).
//   Lift          2.0 s in two phases, smoothstep in each (S2, Core liftPose).
//                 Phase 1 (rise, 1.0 s): the swarm stays near (3 m at the end)
//                 while its direction turns to the sky anchor's and its angular
//                 size grows to the sky's. Phase 2 (push out, 1.0 s): it slides
//                 out along the same view rays to the profile distance, scale
//                 in proportion to distance, so the image does not change. The
//                 venue fades out in the first 0.5 s. Pressing again reverses
//                 from where it is, on the same path.
//   Sky pose      The image plane faces the eye at the profile distance and
//                 heading; the show's ground is the street (the profile's
//                 eyeHeightM below the eye at the press).
//   Glow          The bright core blends from its table visual angle to a
//                 constant 0.15 deg at the formation center's distance.
//   Reveal        By each drone's direction from the eye (SwarmRenderer.
//                 setReveal): in the preview profile the S4 site mask hides it
//                 behind the preview's modeled objects (soft 0.3 deg edge on
//                 the sky side); on a device it fades in over 0.5 deg above the
//                 skyline reveal angle. Only in phase 2, over its first half,
//                 so it is complete while the swarm is still nearer than the
//                 rooftops (22.9 m at 175 m vs 38 m). The conflict ring is
//                 never masked.
//
// The pose is set in LateUpdate, after every Update (the player's draw and
// SafetyView's pulse) and before rendering; listeners (SafetyView's ring,
// leader and tone) follow in the same pass, so they are drawn with the same
// swarm transform as the drones in every frame and in both eyes.

import {
  Sky,
  type SiteProfile,
  blendedSize,
  headingDirection,
  headingOf,
  liftEase,
  liftPose,
  liftRevealWeight,
  pickSiteProfile,
  skyAnchor,
  stepLift,
  venueOpacity,
} from "../Core/SiteProfile"
import {CM_PER_M, Venue} from "../Core/Venue"
import {ShowPlayer} from "./ShowPlayer"
import {SwarmRenderer} from "./SwarmRenderer"
import {VenueBlueprint} from "./VenueBlueprint"

const TAG = "[SkyView]"
/** World cm per real meter at true scale. */
const SKY_CM_PER_M = 100

/** One lift (up or down): how long it took and our own time per frame (the frame rule, spec section 5). */
export interface LiftStats {
  toSky: boolean
  /** Frames from the press to the end of the lift. */
  frames: number
  /** Seconds from the press to the end of the lift (lens time). */
  seconds: number
  /** Our own time in one frame: SkyView's pose step (with its listeners) plus the player's update. */
  maxOwnMs: number
  maxSkyMs: number
  maxPlayerMs: number
  done: boolean
}

@component
export class SkyView extends BaseScriptComponent {
  @input player: ShowPlayer
  @input swarm: SwarmRenderer
  @input venue: VenueBlueprint
  /** The camera: the eye and, for "Open site", the facing at the press. */
  @input camera: SceneObject

  private profile: SiteProfile = pickSiteProfile(true)
  /** Linear lift parameter: 0 on the table, 1 in the sky. */
  private p = 0
  private target = 0
  private applied = -1
  private holdP = -1

  private swarmT: Transform | null = null
  private tableLocalPos = vec3.zero()
  private tableLocalRot = quat.quatIdentity()
  private tableLocalScale = vec3.one()

  private eye = vec3.zero()
  private heading = 0
  private skyPos = vec3.zero()
  private skyRot = quat.quatIdentity()
  private tableCenterDistCm = 100

  private stats: LiftStats | null = null
  private liftStart = 0
  private frameSkyMs = 0
  private steppedThisFrame = false

  private readonly toggleListeners: Array<(toSky: boolean) => void> = []
  private readonly poseListeners: Array<() => void> = []
  private readonly liftEndListeners: Array<(toSky: boolean) => void> = []

  onAwake(): void {
    this.profile = pickSiteProfile(global.deviceInfoSystem.isEditor())
    if (!this.player || !this.swarm || !this.venue || !this.camera) {
      print(`${TAG} ERROR: an input is not wired (player, swarm, venue, camera)`)
      return
    }
    this.swarmT = this.swarm.getSceneObject().getTransform()
    this.tableLocalPos = this.swarmT.getLocalPosition()
    this.tableLocalRot = this.swarmT.getLocalRotation()
    this.tableLocalScale = this.swarmT.getLocalScale()
    this.createEvent("UpdateEvent").bind(() => this.step())
    this.createEvent("LateUpdateEvent").bind(() => this.late())
    print(
      `${TAG} site "${this.profile.name}": heading ${this.profile.headingDeg === null ? "user facing" : `${this.profile.headingDeg} deg`}, ` +
        `${this.profile.audienceDistanceM} m, ` +
        (this.profile.siteMask
          ? `site mask ${this.profile.siteMask.cols} x ${this.profile.siteMask.rows} at ${this.profile.siteMask.pxPerDeg} px/deg`
          : `reveal ${this.profile.skylineRevealDeg} deg`) +
        `, eye ${this.profile.eyeHeightM} m; ` +
        `lift ${Sky.liftS} s in two phases (near ${Sky.nearM} m)`,
    )
  }

  // ------------------------------------------------------------ public API

  get site(): SiteProfile {
    return this.profile
  }

  /** True once Sky is pressed (the swarm is in the sky or on its way); false on the table or on the way back. */
  get isSky(): boolean {
    return this.target === 1
  }

  /** The linear lift parameter, 0 table .. 1 sky. */
  get lift(): number {
    return this.p
  }

  /** The eased lift progress u (smoothstep of the lift parameter). */
  get progress(): number {
    return liftEase(this.p)
  }

  get isLifting(): boolean {
    return this.p !== this.target
  }

  /** The eye at the last press to the sky, world cm. */
  get eyeWorld(): vec3 {
    return this.eye
  }

  /** The heading used at the last press to the sky, degrees. */
  get headingDeg(): number {
    return this.heading
  }

  /** The skyline reveal weight in use, 0 (table, phase 1) .. 1 (from half of phase 2). */
  get revealWeight(): number {
    return liftRevealWeight(this.p)
  }

  /** The swarm origin's distance from the eye now, world cm. */
  get swarmDistanceCm(): number {
    return this.swarmT ? this.eye.distance(this.swarmT.getWorldPosition()) : 0
  }

  /** The sky show origin (venue center on the street), world cm. */
  get skyAnchorWorld(): vec3 {
    return this.skyPos
  }

  /** The last lift's stats (null before the first press). */
  get liftStats(): LiftStats | null {
    return this.stats
  }

  /** A point in Swarm-local cm as it sits on the table (lift 0), world cm. */
  tableWorldPoint(localCm: vec3): vec3 {
    const parent = this.swarm.getSceneObject().getParent()
    const local = mat4.compose(this.tableLocalPos, this.tableLocalRot, this.tableLocalScale)
    const m = parent ? parent.getTransform().getWorldTransform().mult(local) : local
    return m.multiplyPoint(localCm)
  }

  /** Runs once when a lift reaches its end (in LateUpdate, inside the frame rule's measured time). */
  onLiftEnd(cb: (toSky: boolean) => void): void {
    this.liftEndListeners.push(cb)
  }

  onToggle(cb: (toSky: boolean) => void): void {
    this.toggleListeners.push(cb)
  }

  /** Runs after each change of the swarm pose, in LateUpdate, before rendering. */
  onPose(cb: () => void): void {
    this.poseListeners.push(cb)
  }

  /** The Sky button: to the sky, or back to the table, from wherever the lift is. */
  toggle(): void {
    if (!this.swarmT) {
      return
    }
    const toSky = this.target === 0
    if (toSky && this.p === 0) {
      this.captureSkyPose()
    }
    this.target = toSky ? 1 : 0
    this.holdP = -1
    this.liftStart = getTime()
    this.stats = {toSky, frames: 0, seconds: 0, maxOwnMs: 0, maxSkyMs: 0, maxPlayerMs: 0, done: false}
    print(
      `${TAG} ${toSky ? "to the sky" : "back to the table"} from lift ${this.p.toFixed(3)}` +
        (toSky
          ? `: heading ${this.heading.toFixed(1)} deg, anchor (${this.skyPos.x.toFixed(0)}, ${this.skyPos.y.toFixed(1)}, ` +
            `${this.skyPos.z.toFixed(0)}) cm, eye (${this.eye.x.toFixed(1)}, ${this.eye.y.toFixed(1)}, ${this.eye.z.toFixed(1)})`
          : ""),
    )
    for (const cb of this.toggleListeners) {
      cb(toSky)
    }
  }

  /**
   * DEV (screenshots): holds the lift at parameter p (0..1), or releases the
   * hold with a negative value. Captures the sky pose first if needed.
   */
  devHold(p: number): void {
    if (p >= 0 && this.p === 0 && this.target === 0) {
      this.captureSkyPose()
    }
    this.holdP = p < 0 ? -1 : Math.min(1, p)
    if (this.holdP >= 0) {
      this.p = this.holdP
      this.target = this.holdP > 0 ? 1 : 0
    }
  }

  // ------------------------------------------------------------ lift

  private captureSkyPose(): void {
    const cam = this.camera.getTransform()
    this.eye = cam.getWorldPosition()
    let heading = this.profile.headingDeg
    if (heading === null) {
      const back = cam.back
      heading = Math.abs(back.x) + Math.abs(back.z) > 1e-4 ? headingOf(back.x, back.z) : 0
    }
    this.heading = heading
    const a = skyAnchor(this.eye, heading, this.profile.audienceDistanceM * SKY_CM_PER_M, this.profile.eyeHeightM * SKY_CM_PER_M)
    this.skyPos = new vec3(a.x, a.y, a.z)
    const d = headingDirection(heading)
    // Show +z points back at the eye; the image plane faces it.
    this.skyRot = quat.lookAt(new vec3(-d.x, 0, -d.z), vec3.up())
    const center = this.tableWorldPoint(new vec3(0, Venue.formationCenterAltM * CM_PER_M, 0))
    this.tableCenterDistCm = this.eye.distance(center)
  }

  private step(): void {
    const t0 = getRealTimeNanos()
    this.steppedThisFrame = false
    if (this.holdP >= 0) {
      this.p = this.holdP
    } else if (this.p !== this.target) {
      this.p = stepLift(this.p, this.target, getDeltaTime())
      this.steppedThisFrame = true
    }
    this.frameSkyMs = (getRealTimeNanos() - t0) / 1e6
  }

  private late(): void {
    const t0 = getRealTimeNanos()
    const lifting = this.applied !== this.p
    if (lifting) {
      this.apply(this.p)
      this.applied = this.p
    }
    const st = this.stats
    const counted = !!st && !st.done && (lifting || this.steppedThisFrame)
    const ended = counted && this.p === this.target
    if (ended) {
      // Lift-end listeners (the sky swell) run inside the measured time.
      for (const cb of this.liftEndListeners) {
        cb((st as LiftStats).toSky)
      }
    }
    const skyMs = this.frameSkyMs + (getRealTimeNanos() - t0) / 1e6
    if (st && counted) {
      const playerMs = this.player.lastUpdateMs
      st.frames++
      st.maxSkyMs = Math.max(st.maxSkyMs, skyMs)
      st.maxPlayerMs = Math.max(st.maxPlayerMs, playerMs)
      st.maxOwnMs = Math.max(st.maxOwnMs, skyMs + playerMs)
      if (ended) {
        st.done = true
        st.seconds = getTime() - this.liftStart
        print(
          `${TAG} lift ${st.toSky ? "up" : "down"} done in ${st.seconds.toFixed(3)} s, ${st.frames} frames; our own time per frame ` +
            `at most ${st.maxOwnMs.toFixed(1)} ms (sky ${st.maxSkyMs.toFixed(1)} + player ${st.maxPlayerMs.toFixed(1)}); ` +
            `dot half size ${this.swarm.dotHalfSizeCm.toFixed(2)} cm, venue ${this.venue.opacity.toFixed(2)}`,
        )
      }
    }
  }

  private apply(p: number): void {
    const t = this.swarmT as Transform
    this.venue.setOpacity(venueOpacity(p))
    if (p <= 0) {
      // Exactly the authored table pose, the table glow and no reveal.
      t.setLocalPosition(this.tableLocalPos)
      t.setLocalRotation(this.tableLocalRot)
      t.setLocalScale(this.tableLocalScale)
      this.swarm.setDotHalfSizeCm(-1)
      this.swarm.setReveal(vec3.zero(), this.heading, this.profile, 0)
      this.player.redraw()
      this.notifyPose()
      return
    }
    const u = liftEase(p)
    const tablePos = this.tableWorldPoint(vec3.zero())
    const parent = this.swarm.getSceneObject().getParent()
    const parentT = parent ? parent.getTransform() : null
    const tableRot = parentT ? parentT.getWorldRotation().multiply(this.tableLocalRot) : this.tableLocalRot
    const tableScale = (parentT ? parentT.getWorldScale().x : 1) * this.tableLocalScale.x
    const pose = liftPose(this.eye, tablePos, tableScale, this.skyPos, SKY_CM_PER_M / CM_PER_M, Sky.nearM * SKY_CM_PER_M, p)
    const pos = pose.position
    const scale = pose.scale
    t.setWorldPosition(new vec3(pos.x, pos.y, pos.z))
    // The rotation turns to the sky pose in phase 1; phase 2 only pushes out along the view rays.
    t.setWorldRotation(quat.slerp(tableRot, this.skyRot, pose.rise))
    t.setWorldScale(new vec3(scale, scale, scale))

    // Glow: the core's visual angle blends from the table's to Sky.dotAngleDeg, at the formation center's distance.
    const centerY = pos.y + Venue.formationCenterAltM * CM_PER_M * scale
    const nowDist = this.eye.distance(new vec3(pos.x, centerY, pos.z))
    const core = this.swarm.coreFraction
    const tableCore = 2 * core * this.swarm.dotSizeCm
    const coreNow = blendedSize(tableCore, this.tableCenterDistCm, Sky.dotAngleDeg, nowDist, u)
    this.swarm.setDotHalfSizeCm(coreNow / (2 * core))

    // Reveal by direction from the eye, in show meters (the site mask or the reveal angle): phase 2 only, over its first half.
    const eyeLocal = t.getInvertedWorldTransform().multiplyPoint(this.eye)
    this.swarm.setReveal(eyeLocal.uniformScale(1 / CM_PER_M), this.heading, this.profile, liftRevealWeight(p))
    this.player.redraw()
    this.notifyPose()
  }

  private notifyPose(): void {
    for (let i = 0; i < this.poseListeners.length; i++) {
      this.poseListeners[i]()
    }
  }
}
