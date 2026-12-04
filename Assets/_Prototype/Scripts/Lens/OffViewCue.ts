// OffViewCue (spec section 13, S2): a small chevron at the edge of the view
// that points at the show when none of it is in view, and the sky swell.
//
//   Chevron  When the box of the drones drawn this frame (LED level after the
//            skyline reveal above 0, SwarmRenderer.drawnBox*) is fully outside
//            the camera's view, a small chevron sits just inside the matching
//            edge: up when the show is in the sky above the view, down when
//            the table is below it (left and right the same way). It slides
//            along that edge toward the box center. It is drawn in `cue`,
//            fades in over the UI fade (180 ms, smoothstep), and starts fading
//            out in the first frame any part of the box enters the view. With
//            no drone drawn there is nothing to point at, so it stays hidden.
//            It is line art only: no collider, not a target.
//   Swell    When the lift to Sky view ends, the show-start swell plays from
//            the formation center in the sky (AudioCues.playSwellFrom).
//
// The box is projected in the camera frame each LateUpdate. This object sits
// below SkyView in the hierarchy, so it sees the swarm pose of the same frame.

import {createChildSceneObjectWithParentLayer} from "UIKit.lspkg/Scripts/Utility/SceneUtilities"

import {smoothstep} from "../Core/Tokens"
import {CM_PER_M, Venue} from "../Core/Venue"
import {AudioCues} from "./AudioCues"
import * as Theme from "./SkycueTheme"
import {SkyView} from "./SkyView"
import {SwarmRenderer} from "./SwarmRenderer"
import {RibbonMesh} from "./VenueBlueprint"

const TAG = "[OffViewCue]"
const DEG = Math.PI / 180

/** Which edge of the view the chevron sits on. */
export type CueEdge = "up" | "down" | "left" | "right"

/** Chevron roll about the view axis, degrees: the art points up. */
const ROLL: Record<CueEdge, number> = {up: 0, down: 180, left: 90, right: -90}

@component
export class OffViewCue extends BaseScriptComponent {
  @input sky: SkyView
  @input swarm: SwarmRenderer
  /** The camera (its view angles and pose). */
  @input camera: Camera
  @input audio: AudioCues
  /** Additive vertex-color line material (BlueprintLine.mat); cloned for the fade. */
  @input lineMaterial: Material

  /** Depth of the chevron along the view axis, cm (about 114 cm from the eye near the edge; inside the 60 to 160 cm band). */
  @input distanceCm: number = 110
  /** Chevron width, cm (about 1.25 deg at 110 cm). */
  @input widthCm: number = 2.4
  /** Chevron stroke, cm. */
  @input strokeCm: number = 0.25
  /** How far inside the view edge the chevron's center sits, degrees. */
  @input edgeInsetDeg: number = 2.5

  private chevron: SceneObject | null = null
  private chevronT: Transform | null = null
  private material: Material | null = null
  private baseColor = new vec4(1, 1, 1, 1)
  private tintNow = new vec4(1, 1, 1, 1)
  private readonly fadeColor = new vec4(1, 1, 1, 1)
  /** Linear fade parameter 0..1 (eased with smoothstep when drawn). */
  private f = 0
  private outside = false
  private edgeNow: CueEdge = "up"
  private lastLevel = -1
  private readonly corner = new vec3(0, 0, 0)
  private readonly local = new vec3(0, 0, 0)

  onAwake(): void {
    if (!this.sky || !this.swarm || !this.camera || !this.audio || !this.lineMaterial) {
      print(`${TAG} ERROR: an input is not wired (sky, swarm, camera, audio, lineMaterial)`)
      return
    }
    this.build()
    this.sky.onLiftEnd((toSky) => {
      if (toSky) {
        const center = this.swarm
          .getSceneObject()
          .getTransform()
          .getWorldTransform()
          .multiplyPoint(new vec3(0, Venue.formationCenterAltM * CM_PER_M, 0))
        this.audio.playSwellFrom(center)
        print(`${TAG} sky swell from the formation center, ${(this.sky.eyeWorld.distance(center) / 100).toFixed(1)} m away`)
      }
    })
    this.createEvent("LateUpdateEvent").bind(() => this.late())
  }

  // ------------------------------------------------------------ test API

  /** True while the drawn show's box is fully outside the view. */
  get isShowOutside(): boolean {
    return this.outside
  }

  /** The chevron's edge (the last one it pointed at). */
  get edge(): CueEdge {
    return this.edgeNow
  }

  /** The chevron's drawn level, 0..1 (smoothstep of the fade). */
  get level(): number {
    return smoothstep(this.f)
  }

  get isVisible(): boolean {
    return !!this.chevron && this.chevron.enabled && this.level > 0
  }

  /** The chevron's world position, cm. */
  get worldPosition(): vec3 {
    return this.chevronT ? this.chevronT.getWorldPosition() : vec3.zero()
  }

  /** The chevron's vertex color (the cue token), before the fade. */
  get tint(): vec4 {
    return this.tintNow
  }

  // ------------------------------------------------------------ build

  private build(): void {
    const obj = createChildSceneObjectWithParentLayer("Chevron", this.getSceneObject())
    // Art in the local XY plane, facing +Z (toward the eye when the object takes the camera's rotation).
    const mesh = new RibbonMesh({x: 0, y: 0, z: 100})
    const hw = this.widthCm / 2
    const hh = this.widthCm / 4
    const c = Theme.light("cue", 1)
    this.tintNow = c
    mesh.polyline(
      [
        {x: -hw, y: -hh, z: 0},
        {x: 0, y: hh, z: 0},
        {x: hw, y: -hh, z: 0},
      ],
      this.strokeCm,
      c,
    )
    const rmv = obj.createComponent("Component.RenderMeshVisual") as RenderMeshVisual
    rmv.mesh = mesh.finish()
    this.material = this.lineMaterial.clone()
    // The cue color is in the vertex colors; the fade scales the material's own base color (as VenueBlueprint).
    this.baseColor = this.material.mainPass.baseColor
    rmv.mainMaterial = this.material
    obj.enabled = false
    this.chevron = obj
    this.chevronT = obj.getTransform()
  }

  // ------------------------------------------------------------ per frame

  private late(): void {
    if (!this.chevron || !this.chevronT || !this.material) {
      return
    }
    const camT = this.camera.getSceneObject().getTransform()
    const camPos = camT.getWorldPosition()
    const camRot = camT.getWorldRotation()
    const toCam = camRot.invert()
    const halfV = this.camera.fov / 2 / DEG
    const halfH = Math.atan(Math.tan((this.camera.fov / 2)) * this.camera.aspect) / DEG

    // The drawn drones' box in view angles: tangent-plane angles of its 8 corners.
    let outside = false
    let edge: CueEdge = this.edgeNow
    let cx = 0
    let cy = 0
    if (this.swarm.drawnCount > 0) {
      const toWorld = this.swarm.getSceneObject().getTransform().getWorldTransform()
      const lo = this.swarm.drawnBoxMin
      const hi = this.swarm.drawnBoxMax
      let ax0 = Infinity
      let ax1 = -Infinity
      let ay0 = Infinity
      let ay1 = -Infinity
      for (let i = 0; i < 8; i++) {
        this.corner.x = i & 1 ? hi.x : lo.x
        this.corner.y = i & 2 ? hi.y : lo.y
        this.corner.z = i & 4 ? hi.z : lo.z
        const v = toCam.multiplyVec3(toWorld.multiplyPoint(this.corner).sub(camPos))
        const ax = Math.atan2(v.x, -v.z) / DEG
        const ay = Math.atan2(v.y, -v.z) / DEG
        ax0 = Math.min(ax0, ax)
        ax1 = Math.max(ax1, ax)
        ay0 = Math.min(ay0, ay)
        ay1 = Math.max(ay1, ay)
      }
      // How far the box is beyond each edge (positive = fully beyond it); the largest wins.
      const beyond: Array<[CueEdge, number]> = [
        ["up", ay0 - halfV],
        ["down", -halfV - ay1],
        ["right", ax0 - halfH],
        ["left", -halfH - ax1],
      ]
      let best = 0
      for (const [e, amount] of beyond) {
        if (amount > best) {
          best = amount
          edge = e
          outside = true
        }
      }
      cx = (ax0 + ax1) / 2
      cy = (ay0 + ay1) / 2
    }
    if (outside !== this.outside) {
      print(`${TAG} show ${outside ? `outside the view (${edge})` : "in view or not drawn"}`)
    }
    this.outside = outside

    // Fade: in over the UI fade while outside; out from the first frame any part is in view.
    const step = getDeltaTime() / Theme.MotionS.uiFade
    this.f = outside ? Math.min(1, this.f + step) : Math.max(0, this.f - step)
    const k = smoothstep(this.f)
    if (k <= 0) {
      if (this.chevron.enabled) {
        this.chevron.enabled = false
      }
      this.lastLevel = 0
      return
    }
    if (outside) {
      this.edgeNow = edge
    }

    // Just inside the matching edge, slid toward the box center along it.
    const e = this.edgeNow
    let h: number
    let v: number
    if (e === "up" || e === "down") {
      const lim = halfH - this.edgeInsetDeg
      h = Math.max(-lim, Math.min(lim, cx))
      v = (e === "up" ? 1 : -1) * (halfV - this.edgeInsetDeg)
    } else {
      const lim = halfV - this.edgeInsetDeg
      v = Math.max(-lim, Math.min(lim, cy))
      h = (e === "right" ? 1 : -1) * (halfH - this.edgeInsetDeg)
    }
    const l = this.local
    l.x = Math.tan(h * DEG) * this.distanceCm
    l.y = Math.tan(v * DEG) * this.distanceCm
    l.z = -this.distanceCm
    this.chevronT.setWorldPosition(camPos.add(camRot.multiplyVec3(l)))
    this.chevronT.setWorldRotation(camRot.multiply(quat.angleAxis(ROLL[e] * DEG, vec3.forward())))
    if (!this.chevron.enabled) {
      this.chevron.enabled = true
    }
    if (k !== this.lastLevel) {
      const c = this.fadeColor
      c.x = this.baseColor.x * k
      c.y = this.baseColor.y * k
      c.z = this.baseColor.z * k
      c.w = this.baseColor.w
      this.material.mainPass.baseColor = c
      this.lastLevel = k
    }
  }
}
