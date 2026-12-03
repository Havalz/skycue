// VenueBlueprint (spec v1, section 10, P1).
//
// Procedural line art for the sample venue, a placeholder until Haval models the
// final venue: outline, faint 10 m grid, launch pad, dashed audience arc at the
// near edge, a simple stage block, a "10 m" scale bar and the label
// "Sample venue · 100 × 75 m".
//
// Additive display: lines are light only, in the `blueprint` token at 35 to 45 %
// intensity. Nothing is dark. All lines are one MeshBuilder mesh (one draw call).
// Each line is a thin ribbon turned to face the start viewpoint, so lines that
// run across the view stay visible at the low look-down angle of a table model.

import {createChildSceneObjectWithParentLayer} from "UIKit.lspkg/Scripts/Utility/SceneUtilities"

import {Intensity} from "../Core/Tokens"
import {CM_PER_M, Venue, padOutline, toCm} from "../Core/Venue"
import * as Theme from "./SkycueTheme"
import {START_VIEWPOINT_LOCAL} from "./StagePlacement"

const TAG = "[VenueBlueprint]"

/** Label copy (spec P1). */
export const VENUE_LABEL = "Sample venue · 100 × 75 m"
export const SCALE_BAR_LABEL = "10 m"

/** Line widths, cm. */
const WIDTH = {
  outline: 0.16,
  grid: 0.06,
  pad: 0.1,
  audience: 0.12,
  stage: 0.1,
  scaleBar: 0.12,
}

/** Line intensities within the 35 to 45 % blueprint range. */
const LEVEL = {
  outline: Intensity.blueprintMax,
  grid: Intensity.blueprintMin,
  pad: 0.4,
  audience: 0.4,
  stage: 0.4,
  scaleBar: Intensity.blueprintMax,
}

/** The plaque strip sits just in front of the near edge, lying back toward the eye. */
const PLAQUE_GAP_CM = 1.2
const PLAQUE_LIFT_CM = 0.1

export type P = {x: number; y: number; z: number}

/** The plaque strip in front of the near edge that holds the label and the scale bar. */
export type PlaqueFrame = {origin: vec3; right: vec3; up: vec3; tiltDeg: number; capCm: number}

/** Height of the plaque text's line box, in cap heights (Rethink Sans line box over cap). */
export const PLAQUE_HEIGHT_CAPS = Theme.FONT_LINE_BOX_EM / Theme.FONT_CAP_TO_EM

/**
 * Plaque frame in front of the near edge: origin, right and up axes (venue
 * local, cm). The plaque lies back so its face points at the start viewpoint.
 * Text sits on the origin line and rises along `up`. Also used by the fit check.
 */
export function plaqueFrame(): PlaqueFrame {
  const z = toCm(Venue.depthM / 2) + PLAQUE_GAP_CM
  const origin = new vec3(0, PLAQUE_LIFT_CM, z)
  const eye = new vec3(START_VIEWPOINT_LOCAL.x, START_VIEWPOINT_LOCAL.y, START_VIEWPOINT_LOCAL.z)
  const toEye = eye.sub(origin)
  const tilt = Math.atan2(toEye.y, toEye.z)
  const up = new vec3(0, Math.cos(tilt), -Math.sin(tilt))
  // Label cap height by visual angle (0.68 deg) at the plaque's real distance from the start pose.
  const capCm = Theme.capCm("label", toEye.length)
  return {origin, right: new vec3(1, 0, 0), up, tiltDeg: (tilt * 180) / Math.PI, capCm}
}

/** One-mesh line art: viewer-facing ribbons with vertex color. Also used by dev overlays. */
export class RibbonMesh {
  private readonly builder: MeshBuilder
  private vertexCount = 0
  private readonly viewer: vec3

  constructor(viewer: P) {
    this.viewer = new vec3(viewer.x, viewer.y, viewer.z)
    this.builder = new MeshBuilder([
      {name: "position", components: 3},
      {name: "texture0", components: 2},
      {name: "color", components: 4},
    ])
    this.builder.topology = MeshTopology.Triangles
    this.builder.indexType = MeshIndexType.UInt16
  }

  get segments(): number {
    return this.vertexCount / 4
  }

  /** One straight segment from a to b (cm, venue local), width in cm. */
  segment(a: P, b: P, width: number, color: vec4): void {
    const va = new vec3(a.x, a.y, a.z)
    const vb = new vec3(b.x, b.y, b.z)
    const d = vb.sub(va)
    if (d.length < 1e-5) {
      return
    }
    const mid = va.add(vb).uniformScale(0.5)
    let w = d.cross(this.viewer.sub(mid))
    if (w.length < 1e-5) {
      w = d.cross(vec3.up())
    }
    w = w.normalize().uniformScale(width / 2)
    const c = [color.x, color.y, color.z, color.w]
    const base = this.vertexCount
    const verts: number[] = []
    const corners = [va.sub(w), va.add(w), vb.add(w), vb.sub(w)]
    const uvs = [
      [0, 0],
      [0, 1],
      [1, 1],
      [1, 0],
    ]
    for (let i = 0; i < 4; i++) {
      verts.push(corners[i].x, corners[i].y, corners[i].z, uvs[i][0], uvs[i][1], c[0], c[1], c[2], c[3])
    }
    this.builder.appendVerticesInterleaved(verts)
    this.builder.appendIndices([base, base + 1, base + 2, base, base + 2, base + 3])
    this.vertexCount += 4
  }

  /** A polyline through points. */
  polyline(points: P[], width: number, color: vec4, closed: boolean = false): void {
    for (let i = 0; i + 1 < points.length; i++) {
      this.segment(points[i], points[i + 1], width, color)
    }
    if (closed && points.length > 2) {
      this.segment(points[points.length - 1], points[0], width, color)
    }
  }

  finish(): RenderMesh {
    this.builder.updateMesh()
    return this.builder.getMesh()
  }
}

@component
export class VenueBlueprint extends BaseScriptComponent {
  /** Additive vertex-color line material (BlueprintLine.mat). */
  @input lineMaterial: Material
  /** UI font (Rethink Sans), for the label and the scale bar. */
  @input font: Font

  /** Sky view fade: the venue's own clone of the line material, its authored color and the plaque texts. */
  private material: Material | null = null
  private baseColor = new vec4(1, 1, 1, 1)
  private readonly fadeColor = new vec4(1, 1, 1, 1)
  private readonly texts: Text[] = []
  private opacityNow = 1

  /** The venue's opacity, 0..1 (tests read this). */
  get opacity(): number {
    return this.opacityNow
  }

  /**
   * Fades the miniature venue (Sky view, spec section 13): the lines by
   * intensity (additive), the texts by opacity. At 0 the object is disabled.
   */
  setOpacity(k: number): void {
    const v = Math.max(0, Math.min(1, k))
    if (v === this.opacityNow) {
      return
    }
    this.opacityNow = v
    const obj = this.getSceneObject()
    if (v <= 0) {
      obj.enabled = false
      return
    }
    if (!obj.enabled) {
      obj.enabled = true
    }
    if (this.material) {
      const c = this.fadeColor
      c.x = this.baseColor.x * v
      c.y = this.baseColor.y * v
      c.z = this.baseColor.z * v
      c.w = this.baseColor.w
      this.material.mainPass.baseColor = c
    }
    for (const t of this.texts) {
      t.textFill.color = Theme.color("textMuted", v)
    }
  }

  onAwake(): void {
    Theme.useFont(this.font)
    const t0 = getRealTimeNanos()
    const mesh = new RibbonMesh(START_VIEWPOINT_LOCAL)
    this.drawOutlineAndGrid(mesh)
    this.drawPad(mesh)
    this.drawStage(mesh)
    this.drawAudienceArc(mesh)
    const plaque = plaqueFrame()
    this.drawScaleBar(mesh, plaque)

    const rmv = this.getSceneObject().createComponent("Component.RenderMeshVisual") as RenderMeshVisual
    rmv.mesh = mesh.finish()
    // Its own clone, so the Sky view fade never touches the shared material.
    this.material = this.lineMaterial.clone()
    this.baseColor = this.material.mainPass.baseColor
    rmv.mainMaterial = this.material

    this.addPlaqueText(plaque)
    const ms = (getRealTimeNanos() - t0) / 1e6
    print(`${TAG} built ${mesh.segments} line segments + label in ${ms.toFixed(1)} ms`)
  }

  private drawOutlineAndGrid(mesh: RibbonMesh): void {
    const hw = toCm(Venue.widthM / 2)
    const hd = toCm(Venue.depthM / 2)
    const outline = Theme.light("blueprint", LEVEL.outline)
    mesh.polyline(
      [
        {x: -hw, y: 0, z: -hd},
        {x: hw, y: 0, z: -hd},
        {x: hw, y: 0, z: hd},
        {x: -hw, y: 0, z: hd},
      ],
      WIDTH.outline,
      outline,
      true,
    )
    const grid = Theme.light("blueprint", LEVEL.grid)
    const step = Venue.gridM
    for (let xm = -Venue.widthM / 2 + step; xm < Venue.widthM / 2 - 1e-6; xm += step) {
      mesh.segment({x: toCm(xm), y: 0, z: -hd}, {x: toCm(xm), y: 0, z: hd}, WIDTH.grid, grid)
    }
    // Grid rows are centered on the venue center (z = 0), every 10 m.
    for (let zm = -Math.floor(Venue.depthM / 2 / step) * step; zm <= Venue.depthM / 2 - 1e-6; zm += step) {
      if (Math.abs(Math.abs(zm) - Venue.depthM / 2) < 1e-6) {
        continue
      }
      mesh.segment({x: -hw, y: 0, z: toCm(zm)}, {x: hw, y: 0, z: toCm(zm)}, WIDTH.grid, grid)
    }
  }

  private drawPad(mesh: RibbonMesh): void {
    const o = padOutline()
    const c = Theme.light("blueprint", LEVEL.pad)
    mesh.polyline(
      [
        {x: toCm(o.minX), y: 0, z: toCm(o.minZ)},
        {x: toCm(o.maxX), y: 0, z: toCm(o.minZ)},
        {x: toCm(o.maxX), y: 0, z: toCm(o.maxZ)},
        {x: toCm(o.minX), y: 0, z: toCm(o.maxZ)},
      ],
      WIDTH.pad,
      c,
      true,
    )
  }

  private drawStage(mesh: RibbonMesh): void {
    const s = Venue.stage
    const x0 = toCm(-s.widthM / 2)
    const x1 = toCm(s.widthM / 2)
    const z0 = toCm(s.centerZM - s.depthM / 2)
    const z1 = toCm(s.centerZM + s.depthM / 2)
    const h = toCm(s.heightM)
    const c = Theme.light("blueprint", LEVEL.stage)
    const bottom = [
      {x: x0, y: 0, z: z0},
      {x: x1, y: 0, z: z0},
      {x: x1, y: 0, z: z1},
      {x: x0, y: 0, z: z1},
    ]
    const top = bottom.map((p) => ({x: p.x, y: h, z: p.z}))
    mesh.polyline(bottom, WIDTH.stage, c, true)
    mesh.polyline(top, WIDTH.stage, c, true)
    for (let i = 0; i < 4; i++) {
      mesh.segment(bottom[i], top[i], WIDTH.stage, c)
    }
  }

  private drawAudienceArc(mesh: RibbonMesh): void {
    const a = Venue.audience
    const c = Theme.light("blueprint", LEVEL.audience)
    const half = (a.halfAngleDeg * Math.PI) / 180
    const arcLen = a.radiusM * 2 * half
    const period = a.dashM + a.gapM
    const dashes = Math.floor((arcLen + a.gapM) / period)
    // Center the dash pattern on the arc.
    const used = dashes * period - a.gapM
    const startLen = (arcLen - used) / 2
    const pointAt = (len: number): P => {
      const theta = -half + len / a.radiusM
      return {x: toCm(a.radiusM * Math.sin(theta)), y: 0, z: toCm(a.centerZM + a.radiusM * Math.cos(theta))}
    }
    const SUB = 3
    for (let i = 0; i < dashes; i++) {
      const l0 = startLen + i * period
      const pts: P[] = []
      for (let k = 0; k <= SUB; k++) {
        pts.push(pointAt(l0 + (a.dashM * k) / SUB))
      }
      mesh.polyline(pts, WIDTH.audience, c)
    }
  }

  private drawScaleBar(mesh: RibbonMesh, plaque: {origin: vec3; right: vec3; up: vec3; capCm: number}): void {
    // 10 m bar, ending 4 cm short of the venue's right edge to leave room for "10 m".
    const lenCm = 10 * CM_PER_M
    const rightEdge = toCm(Venue.widthM / 2)
    const x1 = rightEdge - 4.2
    const x0 = x1 - lenCm
    const yMid = plaque.capCm / 2
    const tick = plaque.capCm * 0.7
    const at = (x: number, y: number): P => {
      const p = plaque.origin.add(plaque.right.uniformScale(x)).add(plaque.up.uniformScale(y))
      return {x: p.x, y: p.y, z: p.z}
    }
    const c = Theme.light("blueprint", LEVEL.scaleBar)
    mesh.segment(at(x0, yMid), at(x1, yMid), WIDTH.scaleBar, c)
    mesh.segment(at(x0, yMid - tick / 2), at(x0, yMid + tick / 2), WIDTH.scaleBar, c)
    mesh.segment(at(x1, yMid - tick / 2), at(x1, yMid + tick / 2), WIDTH.scaleBar, c)
  }

  private addPlaqueText(plaque: {origin: vec3; tiltDeg: number; capCm: number}): void {
    const rot = quat.angleAxis((-plaque.tiltDeg * Math.PI) / 180, vec3.right())
    const leftEdge = toCm(-Venue.widthM / 2)
    const rightEdge = toCm(Venue.widthM / 2)
    this.plaqueText("VenueLabel", VENUE_LABEL, plaque, rot, leftEdge, "left")
    this.plaqueText("ScaleBarLabel", SCALE_BAR_LABEL, plaque, rot, rightEdge, "right")
  }

  private plaqueText(
    name: string,
    str: string,
    plaque: {origin: vec3; capCm: number},
    rot: quat,
    x: number,
    align: "left" | "right",
  ): Text {
    const obj = createChildSceneObjectWithParentLayer(name, this.getSceneObject())
    const tr = obj.getTransform()
    tr.setLocalPosition(new vec3(x, plaque.origin.y, plaque.origin.z))
    tr.setLocalRotation(rot)
    const t = obj.createComponent("Component.Text") as Text
    Theme.styleText(t, "label", "textMuted")
    t.size = Theme.textSizeForCap(plaque.capCm)
    t.text = str
    this.texts.push(t)
    t.horizontalOverflow = HorizontalOverflow.Overflow
    t.verticalOverflow = VerticalOverflow.Overflow
    t.verticalAlignment = VerticalAlignment.Bottom
    if (align === "left") {
      t.horizontalAlignment = HorizontalAlignment.Left
      t.layoutRect = Rect.create(0, 30, 0, plaque.capCm * 2)
    } else {
      t.horizontalAlignment = HorizontalAlignment.Right
      t.layoutRect = Rect.create(-30, 0, 0, plaque.capCm * 2)
    }
    return t
  }
}
