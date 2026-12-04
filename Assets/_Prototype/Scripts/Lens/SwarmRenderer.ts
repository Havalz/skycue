// SwarmRenderer (spec v1, section 10, P1).
//
// Draws the drone swarm as glowing, camera-facing dots with the DroneGlow
// material: one SceneObject per drone, each with a 4-vertex quad mesh (its own
// color and twinkle data) and the shared material, moved by its transform.
//
// Why one object per drone: the P1 benchmark (docs/prototype/p1-benchmark.json)
// compared this against one dynamic MeshBuilder mesh. With every drone moving
// every frame, objects were about 3x cheaper in Lens CPU at N = 300 and held the
// frame rate at N = 500, because MeshBuilder has no bulk vertex write. The mesh
// renderer was removed in P1b.
//
// Per-drone data lives in vertex attributes: color rgb = drone color, color a =
// LED level (0 off .. 1 on), uv1 = twinkle phase and frequency. Twinkle and the
// billboard run on the GPU; the CPU only writes positions (and, rarely, colors).
//
// Positions are in cm, in the Swarm object's local space (StageRoot axes:
// +x right, +y up, +z toward the user). Core show math stays in meters;
// applyFrame() converts with Core/Venue toCm.
//
// P2: the glow shape (core radius, halo strength and falloff) is set from this
// component's inputs, so it can be tuned in the scene without editing the
// material. Per-drone colors and LED levels are written only when they change
// by more than one quantization step, because MeshBuilder has no bulk vertex
// write (about 25 us per drone).
//
// Sky view (spec section 13): SkyView moves this object to true scale in the
// sky and drives two inputs. setDotHalfSizeCm sets the glow quad's half size
// in world cm (the shader ignores object scale), so the core keeps a constant
// visual angle; setReveal dims each drone by its direction from the eye: by
// the site mask in the preview profile (S4: hidden behind the preview's
// modeled objects), else below the skyline reveal angle. The LED level drawn
// is evaluate()'s level times the reveal; the show itself is never changed.
// The conflict ring is SafetyView's and is never masked.

import {createChildSceneObjectWithParentLayer} from "UIKit.lspkg/Scripts/Utility/SceneUtilities"

import {OPEN_SITE, type SiteProfile, revealedLed, skyVisibility} from "../Core/SiteProfile"
import {DEFAULT_SHOW_COLOR, Motion, smoothstep} from "../Core/Tokens"
import {CM_PER_M, PAD_DRONE_COUNT, padPositions, toCm} from "../Core/Venue"
import * as Theme from "./SkycueTheme"

const TAG = "[SwarmRenderer]"

/** Vertex layout: corner uv, twinkle, color. Positions sit at the object origin. */
const LAYOUT = [
  {name: "position", components: 3},
  {name: "texture0", components: 2},
  {name: "texture1", components: 2},
  {name: "color", components: 4},
]
const STRIDE = 11
const CORNERS = [
  [0, 0],
  [1, 0],
  [1, 1],
  [0, 1],
]

/** Quantization steps for color and LED writes (6 bits per channel). */
const Q = 63

/** Packed-color marker for a drone parked on the pad, outside a smaller show. */
const PARKED = -2

/** Device power modes (SnapOS ThrottleMode None / Medium / High). */
export enum PowerMode {
  Full = 0,
  Medium = 1,
  High = 2,
}

/** Glow reductions per power mode: quad size and halo scale; twinkle is off when throttled. */
const POWER_SCALE: Record<PowerMode, {dot: number; halo: number}> = {
  [PowerMode.Full]: {dot: 1, halo: 1},
  [PowerMode.Medium]: {dot: 0.8, halo: 0.8},
  [PowerMode.High]: {dot: 0.65, halo: 0.6},
}

/** Seeded PRNG (mulberry32), so twinkle phases are the same on every run. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Fills one interleaved quad vertex of drone `d` into `out`. The quad sits at the origin. */
function writeVertex(out: number[], corner: number, rgba: Float32Array, twinkle: Float32Array, d: number): void {
  out[0] = 0
  out[1] = 0
  out[2] = 0
  out[3] = CORNERS[corner][0]
  out[4] = CORNERS[corner][1]
  out[5] = twinkle[d * 2]
  out[6] = twinkle[d * 2 + 1]
  out[7] = rgba[d * 4]
  out[8] = rgba[d * 4 + 1]
  out[9] = rgba[d * 4 + 2]
  out[10] = rgba[d * 4 + 3]
}

@component
export class SwarmRenderer extends BaseScriptComponent {
  /** DroneGlow material (Assets/_Prototype/Materials/DroneGlow.mat). */
  @input material: Material

  /** Drone count. 300 = one per launch pad slot. */
  @input("int") droneCount: number = PAD_DRONE_COUNT

  // Glow tuned in P2 so a 2 m-spaced formation (0.8 cm here) reads from the
  // start pose: the quad is wider than the spacing, so neighboring halos join
  // into a soft stroke while each core stays a distinct point (was 0.35 / 0.28
  // / 0.35 / 2.5 in P1; see docs/prototype/p2-hello-before.png and -after.png).

  /** Half size of each glow quad, cm. */
  @input dotSizeCm: number = 0.55

  /** Radius of the bright LED core, as a fraction of the quad half size. */
  @input coreRadius: number = 0.3

  /** Peak brightness of the soft halo around the core. */
  @input haloStrength: number = 0.55

  /** Halo falloff exponent toward the quad edge. Higher is tighter. */
  @input haloFalloff: number = 1.6

  private xyz = new Float32Array(0)
  private rgba = new Float32Array(0)
  private twinkle = new Float32Array(0)
  private n = 0
  private buildMs = 0
  private readonly objects: SceneObject[] = []
  private readonly transforms: Transform[] = []
  private readonly builders: MeshBuilder[] = []
  private readonly scratch: number[] = new Array(STRIDE).fill(0)
  private readonly pos = new vec3(0, 0, 0)
  /** Last written color + LED per drone, packed 6 bits per channel. */
  private packed = new Int32Array(0)
  private power = PowerMode.Full
  /** Sky view (spec section 13): quad half size set by SkyView in world cm, or -1 for dotSizeCm. */
  private dotOverrideCm = -1
  /** Sky view reveal: weight (0 off), the eye in show meters, the show heading, and the site (mask or reveal angle). */
  private revealWeight = 0
  private revealEyeX = 0
  private revealEyeY = 0
  private revealEyeZ = 0
  private revealHeading = 0
  private revealSite: SiteProfile = OPEN_SITE
  /** Box of the drones drawn in the last applyFrame (LED level after the reveal > 0), Swarm-local cm. */
  private readonly drawnMin = new vec3(0, 0, 0)
  private readonly drawnMax = new vec3(0, 0, 0)
  private drawnN = 0

  onAwake(): void {
    const t0 = getRealTimeNanos()
    this.n = Math.max(1, Math.floor(this.droneCount))
    this.xyz = new Float32Array(this.n * 3)
    this.rgba = new Float32Array(this.n * 4)
    this.twinkle = new Float32Array(this.n * 2)

    // Start on the launch pad, LEDs on, default warm white.
    const pad = padPositions(this.n)
    const warm = Theme.color(DEFAULT_SHOW_COLOR)
    const rand = mulberry32(0x5c1c0e)
    for (let d = 0; d < this.n; d++) {
      this.xyz[d * 3] = toCm(pad[d].x)
      this.xyz[d * 3 + 1] = toCm(pad[d].y)
      this.xyz[d * 3 + 2] = toCm(pad[d].z)
      this.rgba[d * 4] = warm.x
      this.rgba[d * 4 + 1] = warm.y
      this.rgba[d * 4 + 2] = warm.z
      this.rgba[d * 4 + 3] = 1
      this.twinkle[d * 2] = rand()
      this.twinkle[d * 2 + 1] = Motion.twinkleHzMin + (Motion.twinkleHzMax - Motion.twinkleHzMin) * rand()
    }

    this.packed = new Int32Array(this.n).fill(-1)
    const pass = this.material.mainPass as any
    pass.coreRadius = this.coreRadius
    pass.haloFalloff = this.haloFalloff
    this.applyPowerMode()
    pass.powerOn = 0
    print(
      `${TAG} glow: dot ${this.dotSizeCm} cm, core ${this.coreRadius}, halo ${this.haloStrength}, falloff ${this.haloFalloff}`,
    )

    this.build()
    this.buildMs = (getRealTimeNanos() - t0) / 1e6
    print(`${TAG} ${this.n} drones, built in ${this.buildMs.toFixed(1)} ms`)

    this.powerOn()
  }

  get count(): number {
    return this.n
  }

  get buildTimeMs(): number {
    return this.buildMs
  }

  /** A copy of the current positions, cm, xyz per drone. */
  positionsCm(): Float32Array {
    return new Float32Array(this.xyz)
  }

  /** Moves every drone. `xyz` holds count * 3 values in cm, Swarm-local. */
  setPositions(xyz: Float32Array): void {
    this.xyz.set(xyz)
    this.applyPositions()
  }

  /** Recolors every drone. `rgba` holds count * 4 values: color rgb, LED level a. */
  setColors(rgba: Float32Array): void {
    this.rgba.set(rgba)
    for (let d = 0; d < this.n; d++) {
      this.fillQuad(this.builders[d], d, false)
      this.builders[d].updateMesh()
    }
  }

  /**
   * Draws one evaluated show frame. Positions are show-space meters (xyz per
   * drone), colors 0..1 rgb per drone, LED levels 0..1 per drone. Positions are
   * written every call; colors only for drones whose quantized value changed.
   * A frame with fewer drones than the swarm (the 40-drone Crossfire dev show)
   * leaves the extra drones parked on their pad slots with LEDs off.
   * Returns how many drones got a color write.
   */
  applyFrame(positionsM: Float32Array, colors: Float32Array, led: Float32Array): number {
    const m = Math.min(this.n, Math.floor(led.length))
    const p = this.pos
    for (let d = 0; d < m; d++) {
      p.x = positionsM[d * 3] * CM_PER_M
      p.y = positionsM[d * 3 + 1] * CM_PER_M
      p.z = positionsM[d * 3 + 2] * CM_PER_M
      this.transforms[d].setLocalPosition(p)
    }
    let writes = 0
    let bx0 = Infinity
    let by0 = Infinity
    let bz0 = Infinity
    let bx1 = -Infinity
    let by1 = -Infinity
    let bz1 = -Infinity
    let drawn = 0
    for (let d = 0; d < this.n; d++) {
      const inShow = d < m
      if (!inShow && this.packed[d] === PARKED) {
        continue
      }
      if (!inShow) {
        p.x = this.xyz[d * 3]
        p.y = this.xyz[d * 3 + 1]
        p.z = this.xyz[d * 3 + 2]
        this.transforms[d].setLocalPosition(p)
      }
      const r = inShow ? Math.round(colors[d * 3] * Q) : 0
      const g = inShow ? Math.round(colors[d * 3 + 1] * Q) : 0
      const b = inShow ? Math.round(colors[d * 3 + 2] * Q) : 0
      let level = inShow ? led[d] : 0
      if (inShow && this.revealWeight > 0 && level > 0) {
        // Sky view (spec section 13): by direction from the eye, the site mask or the skyline reveal angle.
        // Show frame: a yaw of the world with show -z ahead of the eye, so azimuth = heading + show azimuth.
        const dx = positionsM[d * 3] - this.revealEyeX
        const dy = positionsM[d * 3 + 1] - this.revealEyeY
        const dz = positionsM[d * 3 + 2] - this.revealEyeZ
        const elev = (Math.atan2(dy, Math.sqrt(dx * dx + dz * dz)) * 180) / Math.PI
        const az = this.revealHeading + (Math.atan2(dx, -dz) * 180) / Math.PI
        level = revealedLed(level, skyVisibility(this.revealSite, az, elev), this.revealWeight)
      }
      const l = Math.round(level * Q)
      if (inShow && l > 0) {
        const x = positionsM[d * 3] * CM_PER_M
        const y = positionsM[d * 3 + 1] * CM_PER_M
        const z = positionsM[d * 3 + 2] * CM_PER_M
        bx0 = Math.min(bx0, x)
        by0 = Math.min(by0, y)
        bz0 = Math.min(bz0, z)
        bx1 = Math.max(bx1, x)
        by1 = Math.max(by1, y)
        bz1 = Math.max(bz1, z)
        drawn++
      }
      const key = inShow ? r | (g << 6) | (b << 12) | (l << 18) : PARKED
      if (key === this.packed[d]) {
        continue
      }
      this.packed[d] = key
      this.rgba[d * 4] = r / Q
      this.rgba[d * 4 + 1] = g / Q
      this.rgba[d * 4 + 2] = b / Q
      this.rgba[d * 4 + 3] = l / Q
      this.fillQuad(this.builders[d], d, false)
      this.builders[d].updateMesh()
      writes++
    }
    this.drawnN = drawn
    if (drawn > 0) {
      this.drawnMin.x = bx0
      this.drawnMin.y = by0
      this.drawnMin.z = bz0
      this.drawnMax.x = bx1
      this.drawnMax.y = by1
      this.drawnMax.z = bz1
    }
    return writes
  }

  /** How many drones the last frame drew (LED level after the skyline reveal above 0). */
  get drawnCount(): number {
    return this.drawnN
  }

  /** The box of the drawn drones, Swarm-local cm (valid when drawnCount > 0). Read only. */
  get drawnBoxMin(): vec3 {
    return this.drawnMin
  }

  get drawnBoxMax(): vec3 {
    return this.drawnMax
  }

  /** Drone d's world position, cm (tests read this). */
  droneWorld(d: number): vec3 {
    return this.transforms[d].getWorldPosition()
  }

  /**
   * Sky view: the quad half size in world cm (SkyView keeps the core at a
   * constant visual angle), or a negative value for the table size dotSizeCm.
   */
  setDotHalfSizeCm(cm: number): void {
    if (cm === this.dotOverrideCm) {
      return
    }
    this.dotOverrideCm = cm
    this.applyPowerMode()
  }

  /** The quad half size in use now, world cm, before the power-mode scale (tests read this). */
  get dotHalfSizeCm(): number {
    return this.dotOverrideCm > 0 ? this.dotOverrideCm : this.dotSizeCm
  }

  /**
   * Sky view reveal for the next applyFrame: each lit drone's LED is scaled by
   * skyVisibility() of its direction from the eye (given in show meters) at
   * `weight` (0 = off, the table; 1 = the sky): the site's mask when it has one
   * (the preview profile), else its skyline reveal angle. Show positions are
   * meters in a frame that is a uniform scale and yaw of the world with show -z
   * pointing away from the eye along `headingDeg`, so elevations are the same
   * as in the world and azimuths are offset by the heading. Only valid while
   * the swarm has its sky rotation (phase 2 and at rest); phase 1 has weight 0.
   */
  setReveal(eyeShowM: vec3, headingDeg: number, site: SiteProfile, weight: number): void {
    this.revealEyeX = eyeShowM.x
    this.revealEyeY = eyeShowM.y
    this.revealEyeZ = eyeShowM.z
    this.revealHeading = headingDeg
    this.revealSite = site
    this.revealWeight = weight
  }

  get revealWeightNow(): number {
    return this.revealWeight
  }

  /** The LED level drone d was last drawn with, 0..1 (quantized; tests read this). */
  ledLevel(d: number): number {
    return this.rgba[d * 4 + 3]
  }

  /** The material's core radius, as a fraction of the quad half size. */
  get coreFraction(): number {
    return this.coreRadius
  }

  /** Reduces glow cost when the device throttles: smaller quads, softer halo, no twinkle. */
  setPowerMode(mode: PowerMode): void {
    if (mode === this.power) {
      return
    }
    this.power = mode
    this.applyPowerMode()
    print(`${TAG} power mode ${PowerMode[mode]}`)
  }

  get powerMode(): PowerMode {
    return this.power
  }

  private applyPowerMode(): void {
    const pass = this.material.mainPass as any
    const k = POWER_SCALE[this.power]
    pass.dotSize = (this.dotOverrideCm > 0 ? this.dotOverrideCm : this.dotSizeCm) * k.dot
    pass.haloStrength = this.haloStrength * k.halo
    pass.twinkleAmp = this.power === PowerMode.Full ? Motion.twinkleAmplitude : 0
  }

  /** One child object per drone, each with its own quad and the shared material. */
  private build(): void {
    const host = this.getSceneObject()
    for (let d = 0; d < this.n; d++) {
      const obj = createChildSceneObjectWithParentLayer("Drone_" + d, host)
      const builder = new MeshBuilder(LAYOUT)
      builder.topology = MeshTopology.Triangles
      builder.indexType = MeshIndexType.UInt16
      this.fillQuad(builder, d, true)
      builder.appendIndices([0, 1, 2, 0, 2, 3])
      const rmv = obj.createComponent("Component.RenderMeshVisual") as RenderMeshVisual
      rmv.mesh = builder.getMesh()
      rmv.mainMaterial = this.material
      builder.updateMesh()
      this.objects.push(obj)
      this.transforms.push(obj.getTransform())
      this.builders.push(builder)
    }
    this.applyPositions()
  }

  private fillQuad(builder: MeshBuilder, d: number, append: boolean): void {
    const s = this.scratch
    for (let k = 0; k < 4; k++) {
      writeVertex(s, k, this.rgba, this.twinkle, d)
      if (append) {
        builder.appendVerticesInterleaved(s)
      } else {
        builder.setVertexInterleaved(k, s)
      }
    }
  }

  private applyPositions(): void {
    const p = this.pos
    const xyz = this.xyz
    for (let d = 0; d < this.n; d++) {
      p.x = xyz[d * 3]
      p.y = xyz[d * 3 + 1]
      p.z = xyz[d * 3 + 2]
      this.transforms[d].setLocalPosition(p)
    }
  }

  /** Drone power-on: LEDs fade in over the theme duration with smoothstep. */
  private powerOn(): void {
    const pass = this.material.mainPass as any
    const duration = Theme.MotionS.dronePowerOn
    let start = -1
    const ev = this.createEvent("UpdateEvent")
    ev.bind(() => {
      const now = getTime()
      if (start < 0) {
        start = now
      }
      const t = (now - start) / duration
      pass.powerOn = smoothstep(t)
      if (t >= 1) {
        ev.enabled = false
      }
    })
  }
}
