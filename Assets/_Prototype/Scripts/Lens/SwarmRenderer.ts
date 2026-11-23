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
// +x right, +y up, +z toward the user). Core show math stays in meters; the
// player converts with Core/Venue toCm.

import {createChildSceneObjectWithParentLayer} from "UIKit.lspkg/Scripts/Utility/SceneUtilities"

import {DEFAULT_SHOW_COLOR, Motion, smoothstep} from "../Core/Tokens"
import {PAD_DRONE_COUNT, padPositions, toCm} from "../Core/Venue"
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

  /** Half size of each glow quad, cm. */
  @input dotSizeCm: number = 0.35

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

    const pass = this.material.mainPass as any
    pass.dotSize = this.dotSizeCm
    pass.twinkleAmp = Motion.twinkleAmplitude
    pass.powerOn = 0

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
