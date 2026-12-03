// FitCheck: P1 dev test for gate G6 (spec v1, sections 4 and 11; P1b update).
//
// Measures, from the live camera, the frustum angles (atan(x / depth),
// atan(y / depth) in camera space) of:
//   - every venue feature: outline and grid, launch pad, stage block, audience
//     arc, and the label plaque in front of the near edge,
//   - the show volume (40 cm wide, up to the 100 m altitude cap = 40 cm high),
//   - the console zone (spec section 4, P1b): about 18 x 8 cm, in front of the
//     venue's near edge, a few cm below the venue plane, facing the eye. The
//     console itself is built in P2.
// It logs whether venue + show fit the measured camera view (32.3 x 36.6
// degrees in the Specs preview; 32 x 37 is kept as a reference), the gaze pitch
// window that keeps them inside, whether the console zone covers any venue
// feature (its top must stay below every feature it overlaps sideways), and
// whether the console zone is fully inside the view. It re-reports whenever the
// camera turns, so rotating the preview camera checks other gazes.
//
// It also draws the show volume, the console zone and a 32 x 37 degree frame
// fixed to the camera, so screenshots show the gate.
//
// Dev only. Lives under _DevTests and stays disabled outside fit checks.

import {createChildSceneObjectWithParentLayer} from "UIKit.lspkg/Scripts/Utility/SceneUtilities"

import {Venue, padOutline, toCm} from "../../_Prototype/Scripts/Core/Venue"
import * as Theme from "../../_Prototype/Scripts/Lens/SkycueTheme"
import {START_VIEWPOINT_LOCAL, StagePlacement} from "../../_Prototype/Scripts/Lens/StagePlacement"
import {P, PLAQUE_HEIGHT_CAPS, RibbonMesh, plaqueFrame} from "../../_Prototype/Scripts/Lens/VenueBlueprint"

const TAG = "[FitCheck]"

/** The narrow view the spec asks everything to fit in, degrees. */
export const VIEW_W_DEG = 32
export const VIEW_H_DEG = 37

/** The start gaze the fit window is reported around, degrees (negative = down). */
export const START_GAZE_PITCH_DEG = -12

const RAD = Math.PI / 180

type Group = {name: string; points: vec3[]}
type Extent = {hMin: number; hMax: number; vMin: number; vMax: number}

@component
export class FitCheck extends BaseScriptComponent {
  /** StagePlacement on StageRoot. */
  @input placement: StagePlacement
  /** The scene camera (Camera Object). */
  @input cameraObject: SceneObject
  /** Additive vertex-color line material (BlueprintLine.mat). */
  @input lineMaterial: Material
  @input drawOverlay: boolean = true
  /** Distance of the camera-fixed 32 x 37 frame, cm. */
  @input frameDistanceCm: number = 100

  /** Console zone width and height (along its face), cm. Spec: about 18 x 8. */
  @input consoleWidthCm: number = 21
  @input consoleHeightCm: number = 9.5
  /** Horizontal distance from the venue's near edge to the zone's top edge, toward the user, cm. */
  @input consoleFrontCm: number = 4
  /** Depth of the zone's top edge below the venue plane, cm. Spec: "a few cm". */
  @input consoleDropCm: number = 3
  /** Lean back from vertical, degrees. Negative = face the start viewpoint. */
  @input consoleTiltDeg: number = -1
  /** Sideways shift of the console, cm (ConsoleUI CONSOLE_ZONE.shiftXCm: -2 since P4 part 2). */
  @input consoleShiftXCm: number = -2

  private stage: Transform | null = null
  private cam: Transform | null = null
  private camera: Camera | null = null
  private features: Group[] = []
  private show: Group = {name: "show", points: []}
  private console: Group = {name: "console", points: []}
  private consoleTiltUsed = 0
  private lastForward: vec3 | null = null

  onAwake(): void {
    this.createEvent("OnStartEvent").bind(() => this.placement.onPlaced(() => this.setup()))
  }

  private setup(): void {
    this.stage = this.placement.getSceneObject().getTransform()
    this.cam = this.cameraObject.getTransform()
    this.camera = this.cameraObject.getComponent("Component.Camera") as Camera
    const v = (p: P) => new vec3(p.x, p.y, p.z)

    const hw = toCm(Venue.widthM / 2)
    const hd = toCm(Venue.depthM / 2)
    const outline: P[] = [
      {x: -hw, y: 0, z: -hd},
      {x: hw, y: 0, z: -hd},
      {x: hw, y: 0, z: hd},
      {x: -hw, y: 0, z: hd},
    ]
    const o = padOutline()
    const pad: P[] = [
      {x: toCm(o.minX), y: 0, z: toCm(o.minZ)},
      {x: toCm(o.maxX), y: 0, z: toCm(o.minZ)},
      {x: toCm(o.maxX), y: 0, z: toCm(o.maxZ)},
      {x: toCm(o.minX), y: 0, z: toCm(o.maxZ)},
    ]
    const s = Venue.stage
    const stage: P[] = []
    for (const x of [-s.widthM / 2, s.widthM / 2]) {
      for (const z of [s.centerZM - s.depthM / 2, s.centerZM + s.depthM / 2]) {
        for (const y of [0, s.heightM]) {
          stage.push({x: toCm(x), y: toCm(y), z: toCm(z)})
        }
      }
    }
    const a = Venue.audience
    const arc: P[] = []
    for (let i = 0; i <= 24; i++) {
      const th = (-a.halfAngleDeg + (2 * a.halfAngleDeg * i) / 24) * RAD
      arc.push({x: toCm(a.radiusM * Math.sin(th)), y: 0, z: toCm(a.centerZM + a.radiusM * Math.cos(th))})
    }
    const pf = plaqueFrame()
    const plaqueH = PLAQUE_HEIGHT_CAPS * pf.capCm
    const plaque: vec3[] = []
    for (const x of [-hw, hw]) {
      for (const h of [0, plaqueH]) {
        plaque.push(pf.origin.add(pf.right.uniformScale(x)).add(pf.up.uniformScale(h)))
      }
    }
    this.features = [
      {name: "outline", points: outline.map(v)},
      {name: "pad", points: pad.map(v)},
      {name: "stage", points: stage.map(v)},
      {name: "audience", points: arc.map(v)},
      {name: "plaque", points: plaque},
    ]

    const sw = toCm(Venue.showVolume.widthM / 2)
    const sh = toCm(Venue.showVolume.heightM)
    const zi = toCm(Venue.imagePlaneZM)
    const showPts: P[] = [
      {x: -sw, y: 0, z: zi},
      {x: sw, y: 0, z: zi},
      {x: sw, y: sh, z: zi},
      {x: -sw, y: sh, z: zi},
    ]
    this.show = {name: "show", points: showPts.map(v)}

    // Console zone: top edge in front of the near edge (shifted sideways like the console), below the plane.
    const top = new vec3(this.consoleShiftXCm, -this.consoleDropCm, hd + this.consoleFrontCm)
    const eye = new vec3(START_VIEWPOINT_LOCAL.x, START_VIEWPOINT_LOCAL.y, START_VIEWPOINT_LOCAL.z)
    const toEye = eye.sub(top)
    const tilt = this.consoleTiltDeg >= 0 ? this.consoleTiltDeg * RAD : Math.atan2(toEye.y, toEye.z)
    this.consoleTiltUsed = tilt / RAD
    // Down the face of a panel that leans back by `tilt`: down and toward the user.
    const down = new vec3(0, -Math.cos(tilt), Math.sin(tilt))
    const bottom = top.add(down.uniformScale(this.consoleHeightCm))
    const half = new vec3(this.consoleWidthCm / 2, 0, 0)
    this.console = {name: "console", points: [top.sub(half), top.add(half), bottom.add(half), bottom.sub(half)]}

    if (this.drawOverlay) {
      this.drawStageOverlay(showPts, this.console.points)
      this.drawViewFrame()
    }
    this.createEvent("UpdateEvent").bind(() => this.tick())
  }

  private drawStageOverlay(show: P[], consolePts: vec3[]): void {
    const ribbons = new RibbonMesh(START_VIEWPOINT_LOCAL)
    ribbons.polyline(show, 0.15, Theme.light("mint", 0.7), true)
    ribbons.polyline(
      consolePts.map((p) => ({x: p.x, y: p.y, z: p.z})),
      0.15,
      Theme.light("violet", 0.8),
      true,
    )
    const obj = createChildSceneObjectWithParentLayer("FitCheckStageOverlay", this.placement.getSceneObject())
    const rmv = obj.createComponent("Component.RenderMeshVisual") as RenderMeshVisual
    rmv.mesh = ribbons.finish()
    rmv.mainMaterial = this.lineMaterial
  }

  private drawViewFrame(): void {
    const d = this.frameDistanceCm
    const x = d * Math.tan((VIEW_W_DEG / 2) * RAD)
    const y = d * Math.tan((VIEW_H_DEG / 2) * RAD)
    const ribbons = new RibbonMesh({x: 0, y: 0, z: 0})
    const color = Theme.light("cue", 0.8)
    ribbons.polyline(
      [
        {x: -x, y: -y, z: -d},
        {x: x, y: -y, z: -d},
        {x: x, y: y, z: -d},
        {x: -x, y: y, z: -d},
      ],
      0.2,
      color,
      true,
    )
    ribbons.segment({x: -1.5, y: 0, z: -d}, {x: 1.5, y: 0, z: -d}, 0.15, color)
    ribbons.segment({x: 0, y: -1.5, z: -d}, {x: 0, y: 1.5, z: -d}, 0.15, color)
    const obj = createChildSceneObjectWithParentLayer("FitCheckViewFrame", this.cameraObject)
    const rmv = obj.createComponent("Component.RenderMeshVisual") as RenderMeshVisual
    rmv.mesh = ribbons.finish()
    rmv.mainMaterial = this.lineMaterial
  }

  /** Re-reports whenever the camera turns by more than about 0.3 degrees. */
  private tick(): void {
    const fwd = this.cam!.back
    if (this.lastForward && this.lastForward.dot(fwd) > Math.cos(0.3 * RAD)) {
      return
    }
    this.lastForward = fwd
    this.report(fwd)
  }

  private extent(g: Group): Extent {
    const stageToWorld = this.stage!.getWorldTransform()
    const worldToCam = this.cam!.getInvertedWorldTransform()
    const e: Extent = {hMin: 1e9, hMax: -1e9, vMin: 1e9, vMax: -1e9}
    for (const p of g.points) {
      const q = worldToCam.multiplyPoint(stageToWorld.multiplyPoint(p))
      const depth = Math.max(1e-3, -q.z)
      const h = Math.atan(q.x / depth) / RAD
      const v = Math.atan(q.y / depth) / RAD
      e.hMin = Math.min(e.hMin, h)
      e.hMax = Math.max(e.hMax, h)
      e.vMin = Math.min(e.vMin, v)
      e.vMax = Math.max(e.vMax, v)
    }
    return e
  }

  private report(fwd: vec3): void {
    const pitch = Math.asin(Math.max(-1, Math.min(1, fwd.y))) / RAD
    const vfov = this.camera ? this.camera.fov / RAD : NaN
    const aspect = this.camera ? this.camera.aspect : NaN
    const hfov = (2 * Math.atan(Math.tan((vfov / 2) * RAD) * aspect)) / RAD

    // Venue + show volume against the view.
    const fe = this.features.map((g) => ({name: g.name, e: this.extent(g)}))
    const venue = union(fe.map((f) => f.e))
    const show = this.extent(this.show)
    const all = union([venue, show])
    // Gaze pitch window that keeps venue + show inside (exact for x = 0 points):
    // looking d degrees further down moves everything d degrees up in the view.
    const g0 = START_GAZE_PITCH_DEG
    const win = (e: Extent, halfV: number) => {
      const lo = pitch + e.vMax - halfV
      const hi = pitch + e.vMin + halfV
      return `${lo.toFixed(1)}..${hi.toFixed(1)} (around ${g0}: -${(g0 - lo).toFixed(1)}/+${(hi - g0).toFixed(1)})`
    }
    const venueNoPlaque = union(fe.filter((f) => f.name !== "plaque").map((f) => f.e))
    print(
      `${TAG} FIT gaze pitch ${pitch.toFixed(1)} | camera fov ${hfov.toFixed(1)} x ${vfov.toFixed(1)} | ` +
        fe.map((f) => `${f.name} ${fmt(f.e)}`).join(" | ") +
        ` | show ${fmt(show)} | venue+show ${fmt(all)} span ${(all.hMax - all.hMin).toFixed(1)} x ${(all.vMax - all.vMin).toFixed(1)}` +
        ` | fits camera fov: ${insideFov(all, hfov, vfov) ? "YES" : "NO"} | window ${win(all, vfov / 2)}` +
        ` | without plaque ${win(union([venueNoPlaque, show]), vfov / 2)}` +
        ` | ref ${VIEW_W_DEG}x${VIEW_H_DEG}: fits ${fits(all) ? "YES" : "NO"}, window ${win(all, VIEW_H_DEG / 2)}`,
    )

    // Console zone: covers no venue feature, and is it inside the view at this gaze.
    const c = this.extent(this.console)
    let minClear = 1e9
    let minName = "none"
    for (const f of fe) {
      const sideways = f.e.hMax > c.hMin && f.e.hMin < c.hMax
      if (!sideways) {
        continue
      }
      const clear = f.e.vMin - c.vMax
      if (clear < minClear) {
        minClear = clear
        minName = f.name
      }
    }
    const lowestFeature = venue.vMin
    print(
      `${TAG} CONSOLE zone ${this.consoleWidthCm} x ${this.consoleHeightCm} cm, shifted ${this.consoleShiftXCm} cm, top edge ${this.consoleFrontCm} cm in front of the near edge ` +
        `and ${this.consoleDropCm} cm below the plane, tilt ${this.consoleTiltUsed.toFixed(1)} | gaze pitch ${pitch.toFixed(1)} | ` +
        `zone ${fmt(c)} | lowest venue feature v ${lowestFeature.toFixed(1)} | clearance below ${minName} ${minClear.toFixed(1)} deg | ` +
        `covers a venue feature: ${minClear < 0 ? "YES" : "NO"} | fully inside camera fov: ${insideFov(c, hfov, vfov) ? "YES" : "NO"} | ` +
        `fully visible for gaze ${(pitch + c.vMax - vfov / 2).toFixed(1)}..${(pitch + c.vMin + vfov / 2).toFixed(1)} | ` +
        `ref ${VIEW_W_DEG}x${VIEW_H_DEG}: ${fits(c) ? "YES" : "NO"}`,
    )
  }
}

function union(list: Extent[]): Extent {
  const u: Extent = {hMin: 1e9, hMax: -1e9, vMin: 1e9, vMax: -1e9}
  for (const e of list) {
    u.hMin = Math.min(u.hMin, e.hMin)
    u.hMax = Math.max(u.hMax, e.hMax)
    u.vMin = Math.min(u.vMin, e.vMin)
    u.vMax = Math.max(u.vMax, e.vMax)
  }
  return u
}

function fmt(e: Extent): string {
  return `h[${e.hMin.toFixed(1)},${e.hMax.toFixed(1)}] v[${e.vMin.toFixed(1)},${e.vMax.toFixed(1)}]`
}

function fits(e: Extent): boolean {
  return insideFov(e, VIEW_W_DEG, VIEW_H_DEG)
}

function insideFov(e: Extent, w: number, h: number): boolean {
  return e.hMin >= -w / 2 && e.hMax <= w / 2 && e.vMin >= -h / 2 && e.vMax <= h / 2
}
