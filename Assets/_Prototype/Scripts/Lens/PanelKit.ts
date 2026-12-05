// PanelKit (UI polish): the parts every SKYCUE panel shares, so the console
// and every card look like one system.
//
//   - panelChrome: the UIKit Frame's own corner radius (Layout.panelRadiusCm)
//     and a faint `cue` hairline (Intensity.hairline) drawn with UIKit's public
//     RoundedRectangleVisual over the Frame's plate. UIKit's Frame has no
//     border-color API, so the hairline is a separate border-only visual; the
//     package itself is never changed.
//   - roundRect: a token-colored UIKit RoundedRectangleVisual (fill, border or both).
//   - StatusPill: a capsule in a token at low intensity, a dot and a short
//     text in the same token, right-aligned at its anchor and sized to the text.
//   - iconGlyph: an original SVG icon drawn to a texture once and tinted from a
//     token (one size for every icon on a button: Layout.iconCm).
//   - quadMesh: a square quad facing +Z.
//
// Everything here is presentation: colors come from tokens, sizes from Layout,
// widths from the Core label metrics (labelWidthCm).

import {createChildSceneObjectWithParentLayer} from "UIKit.lspkg/Scripts/Utility/SceneUtilities"
import {
  RoundedRectangleVisual,
  type RoundedRectangleVisualParameters,
} from "UIKit.lspkg/Scripts/Visuals/RoundedRectangle/RoundedRectangleVisual"
import {type Frame} from "UIKit.lspkg/Scripts/Components/Frame/Frame"
import {type Button} from "UIKit.lspkg/Scripts/Components/Button/Button"
import {type ElementContent} from "UIKit.lspkg/Scripts/Components/Content/ElementContent"
import {type GradientParameters} from "UIKit.lspkg/Scripts/Visuals/RoundedRectangle/RoundedRectangle"

import {labelWidthCm} from "../Core/LabelWidth"
import {Intensity, Layout, type TokenColorName, smoothstep} from "../Core/Tokens"
import * as Theme from "./SkycueTheme"

/** A flat UIKit gradient in one token color at an intensity (the shape UIKit's own Primary gradients use). */
function flatGradient(token: TokenColorName, intensity: number): GradientParameters {
  const c = Theme.light(token, intensity)
  return {
    type: "Linear",
    start: new vec2(-1, 0),
    end: new vec2(1, 0),
    stop0: {enabled: true, color: c, percent: 0},
    stop1: {enabled: true, color: c, percent: 0.5},
    stop2: {enabled: true, color: c, percent: 1},
  }
}

/**
 * Primary look (U2) for Play and the safety card's fix button, through UIKit's own APIs only: the
 * button visual's per-state fill and border gradients in `cue` (idle, hover brighter, pressed dimmer),
 * and ElementContent's text color override in the `text` token at full intensity. UIKit's System 3
 * Primary is a grey fill with #CCCCCC text, which reads as disabled next to the Secondary buttons.
 * Call after `button.initialize()`. Returns false (and logs) if the visual is not a RoundedRectangleVisual.
 */
export function primaryStyle(button: Button, content: ElementContent, name: string): boolean {
  content.useTextColorOverride = true
  content.textColorOverride = Theme.color("text")
  const visual = button.visual
  if (!(visual instanceof RoundedRectangleVisual)) {
    print(`[PanelKit] ERROR: ${name}: the button visual is not a RoundedRectangleVisual; primary fill not applied`)
    return false
  }
  visual.defaultGradient = flatGradient("cue", Intensity.primaryFill)
  visual.hoveredGradient = flatGradient("cue", Intensity.primaryFillHover)
  visual.triggeredGradient = flatGradient("cue", Intensity.primaryFillPressed)
  visual.borderDefaultGradient = flatGradient("cue", Intensity.primaryBorder)
  visual.borderHoveredGradient = flatGradient("cue", Intensity.primaryBorderHover)
  visual.borderTriggeredGradient = flatGradient("cue", Intensity.primaryBorderPressed)
  return true
}

/** The hairline sits just in front of the Frame's plate and behind the content (lifted 0.6 cm). */
const HAIRLINE_Z = 0.15

/**
 * Gives a fixed Frame the shared panel look: the shared corner radius and the
 * cue hairline around its outer edge. Call from the Frame's onInitialized
 * (fixedFrame's onReady). `widthCm` x `heightCm` is the panel's outer size.
 */
export function panelChrome(panel: SceneObject, frame: Frame, widthCm: number, heightCm: number): RoundedRectangleVisual {
  frame.cornerRadius = Layout.panelRadiusCm
  const obj = createChildSceneObjectWithParentLayer("PanelHairline", panel)
  obj.getTransform().setLocalPosition(new vec3(0, 0, HAIRLINE_Z))
  return roundRect(obj, widthCm, heightCm, Layout.panelRadiusCm, null, {
    token: "cue",
    opacity: Intensity.hairline,
    sizeCm: Layout.hairlineCm,
  })
}

/**
 * A UIKit RoundedRectangleVisual in token colors: an optional fill (token at
 * an opacity, which on the additive display is its brightness) and an
 * optional solid border. Transparent blending, so a border-only rectangle
 * shows nothing but its border.
 */
export function roundRect(
  obj: SceneObject,
  widthCm: number,
  heightCm: number,
  radiusCm: number,
  fill: {token: TokenColorName; opacity: number} | null,
  border: {token: TokenColorName; opacity: number; sizeCm: number} | null,
): RoundedRectangleVisual {
  const base = fill ? Theme.color(fill.token, fill.opacity) : new vec4(0, 0, 0, 0)
  const style: Partial<RoundedRectangleVisualParameters> = {
    default: border
      ? {baseType: "Color", baseColor: base, hasBorder: true, borderType: "Color", borderColor: Theme.color(border.token, border.opacity), borderSize: border.sizeCm}
      : {baseType: "Color", baseColor: base, hasBorder: false},
  }
  const visual = new RoundedRectangleVisual({sceneObject: obj, style, transparent: true})
  visual.size = new vec3(widthCm, heightCm, 1)
  visual.cornerRadius = radiusCm
  return visual
}

/**
 * Status pill: a capsule in its token at Intensity.pillFill, a dot and the
 * text in the token. Anchored at its right edge (x = 0 of its object), it
 * grows to the left to fit the text; set() resizes it only when the text
 * changes (a state change, not an animation).
 */
export class StatusPill {
  static readonly heightCm = 1.7
  static readonly padCm = 0.5
  static readonly dotCm = 0.45
  static readonly dotGapCm = 0.4

  private readonly fillObj: SceneObject
  private readonly dotObj: SceneObject
  private readonly fill: RoundedRectangleVisual
  private readonly dot: RoundedRectangleVisual
  private readonly label: Text
  private shownText = ""
  private shownToken: TokenColorName | null = null
  private width = 0

  constructor(
    readonly root: SceneObject,
    private readonly capCm: number,
    distanceCm: number,
  ) {
    this.fillObj = createChildSceneObjectWithParentLayer("PillFill", root)
    this.fill = roundRect(this.fillObj, 1, StatusPill.heightCm, StatusPill.heightCm / 2, {token: "text", opacity: Intensity.pillFill}, null)
    this.dotObj = createChildSceneObjectWithParentLayer("PillDot", root)
    this.dotObj.getTransform().setLocalPosition(new vec3(0, 0, 0.05))
    this.dot = roundRect(this.dotObj, StatusPill.dotCm, StatusPill.dotCm, StatusPill.dotCm / 2, {token: "text", opacity: 1}, null)
    const textObj = createChildSceneObjectWithParentLayer("PillText", root)
    textObj.getTransform().setLocalPosition(new vec3(0, 0, 0.05))
    this.label = textObj.createComponent("Component.Text") as Text
    Theme.styleTextAt(this.label, "label", "text", distanceCm)
    this.label.horizontalAlignment = HorizontalAlignment.Right
    this.label.verticalAlignment = VerticalAlignment.Center
    this.label.horizontalOverflow = HorizontalOverflow.Overflow
    this.label.verticalOverflow = VerticalOverflow.Overflow
  }

  get text(): string {
    return this.shownText
  }

  get token(): TokenColorName | null {
    return this.shownToken
  }

  /** Outer width as last laid out, cm. */
  get widthCm(): number {
    return this.width
  }

  /** Outer width the pill takes for `text`, cm. */
  static widthFor(text: string, capCm: number): number {
    return labelWidthCm(text, capCm) + StatusPill.dotCm + StatusPill.dotGapCm + 2 * StatusPill.padCm
  }

  /** Shows `text` in `token`; true when anything changed (the owner's fade group must then refresh). */
  set(text: string, token: TokenColorName): boolean {
    if (text === this.shownText && token === this.shownToken) {
      return false
    }
    if (text !== this.shownText) {
      this.shownText = text
      this.label.text = text
      const textW = labelWidthCm(text, this.capCm)
      this.width = StatusPill.widthFor(text, this.capCm)
      const h = StatusPill.heightCm
      this.fill.size = new vec3(this.width, h, 1)
      this.fillObj.getTransform().setLocalPosition(new vec3(-this.width / 2, 0, 0))
      this.label.layoutRect = Rect.create(-StatusPill.padCm - textW - 0.1, -StatusPill.padCm, -h / 2, h / 2)
      const dotX = -StatusPill.padCm - textW - StatusPill.dotGapCm - StatusPill.dotCm / 2
      this.dotObj.getTransform().setLocalPosition(new vec3(dotX, 0, 0.05))
    }
    if (token !== this.shownToken) {
      this.shownToken = token
      this.label.textFill.color = Theme.color(token)
      this.dot.baseDefaultColor = Theme.color(token)
      this.fill.baseDefaultColor = Theme.color(token, Intensity.pillFill)
    }
    return true
  }
}

/**
 * An original SVG icon (single-color white) drawn to a texture once and shown
 * on a quad tinted from a token, at `sizeCm` (Layout.iconCm on every button).
 * `material` is cloned (IconTint.mat). `done` runs once the quad exists.
 */
export function iconGlyph(
  parent: SceneObject,
  name: string,
  icon: VectorComposite,
  material: Material,
  token: TokenColorName,
  sizeCm: number,
  z: number,
  done: (obj: SceneObject, material: Material) => void = () => {},
): void {
  Theme.renderVectorIcon(icon, 256)
    .then((tex) => {
      const obj = createChildSceneObjectWithParentLayer(name, parent)
      obj.getTransform().setLocalPosition(new vec3(0, 0, z))
      const visual = obj.createComponent("Component.RenderMeshVisual") as RenderMeshVisual
      visual.mesh = quadMesh(sizeCm)
      const mat = material.clone()
      mat.mainPass.baseTex = tex
      mat.mainPass.baseColor = Theme.color(token)
      visual.mainMaterial = mat
      done(obj, mat)
    })
    .catch((e) => print(`[PanelKit] ERROR: ${name} glyph failed: ${e}`))
}

/** A square quad in the XY plane, facing +Z, with UVs. */
export function quadMesh(size: number): RenderMesh {
  const builder = new MeshBuilder([
    {name: "position", components: 3},
    {name: "texture0", components: 2},
  ])
  builder.topology = MeshTopology.Triangles
  builder.indexType = MeshIndexType.UInt16
  const h = size / 2
  builder.appendVerticesInterleaved([-h, -h, 0, 0, 0, h, -h, 0, 1, 0, h, h, 0, 1, 1, -h, h, 0, 0, 1])
  builder.appendIndices([0, 1, 2, 0, 2, 3])
  builder.updateMesh()
  return builder.getMesh()
}

/** A left- or right-aligned single-line Text centered on its object's origin in a w x h box. */
export function lineText(
  obj: SceneObject,
  role: Theme.TextRole,
  token: TokenColorName,
  distanceCm: number,
  widthCm: number,
  heightCm: number,
  align: HorizontalAlignment = HorizontalAlignment.Left,
): Text {
  const t = obj.createComponent("Component.Text") as Text
  Theme.styleTextAt(t, role, token, distanceCm)
  t.horizontalAlignment = align
  t.verticalAlignment = VerticalAlignment.Center
  t.horizontalOverflow = HorizontalOverflow.Overflow
  t.verticalOverflow = VerticalOverflow.Overflow
  t.layoutRect = Rect.create(-widthCm / 2, widthCm / 2, -heightCm / 2, heightCm / 2)
  return t
}

/** Sets a Text's color only when the token changes; true when it did (rebaseline the fade group). */
export function tint(text: Text, token: TokenColorName, shown: {token: TokenColorName | null}): boolean {
  if (shown.token === token) {
    return false
  }
  shown.token = token
  text.textFill.color = Theme.color(token)
  return true
}

/** One glow dot: position in the object's plane (cm) and its additive color. */
export interface GlowDot {
  x: number
  y: number
  color: vec4
}

/**
 * Glow dots as one mesh of quads with per-vertex colors, drawn with the
 * additive GlowDot material (the soft dot the review boards use for drones).
 */
export function glowDotMesh(dots: readonly GlowDot[], quadCm: number): RenderMesh {
  const builder = new MeshBuilder([
    {name: "position", components: 3},
    {name: "texture0", components: 2},
    {name: "color", components: 4},
  ])
  builder.topology = MeshTopology.Triangles
  builder.indexType = MeshIndexType.UInt16
  const h = quadCm / 2
  const verts: number[] = []
  const indices: number[] = []
  for (let i = 0; i < dots.length; i++) {
    const d = dots[i]
    const c = d.color
    verts.push(d.x - h, d.y - h, 0, 0, 0, c.x, c.y, c.z, c.w)
    verts.push(d.x + h, d.y - h, 0, 1, 0, c.x, c.y, c.z, c.w)
    verts.push(d.x + h, d.y + h, 0, 1, 1, c.x, c.y, c.z, c.w)
    verts.push(d.x - h, d.y + h, 0, 0, 1, c.x, c.y, c.z, c.w)
    const b = i * 4
    indices.push(b, b + 1, b + 2, b, b + 2, b + 3)
  }
  builder.appendVerticesInterleaved(verts)
  builder.appendIndices(indices)
  builder.updateMesh()
  return builder.getMesh()
}

/**
 * Hover lift (UI polish): a tile or list row moves toward the eye by
 * Motion.hoverLiftCm while hovered, over the UI fade with smoothstep.
 * Transform only. update() runs per frame and allocates nothing.
 */
export class HoverLift {
  private level = 0
  private from = 0
  private to = 0
  private start = 0
  private readonly base: vec3
  private readonly pos = new vec3(0, 0, 0)

  constructor(private readonly obj: SceneObject) {
    this.base = obj.getTransform().getLocalPosition()
  }

  set(on: boolean): void {
    const target = on ? 1 : 0
    if (target !== this.to) {
      this.from = this.level
      this.to = target
      this.start = getTime()
    }
  }

  /** Back to rest at once (the card hid). */
  reset(): void {
    this.level = this.from = this.to = 0
    this.apply()
  }

  update(now: number): void {
    if (this.level === this.to) {
      return
    }
    const k = smoothstep((now - this.start) / Theme.MotionS.uiFade)
    this.level = k >= 1 ? this.to : this.from + (this.to - this.from) * k
    this.apply()
  }

  private apply(): void {
    this.pos.x = this.base.x
    this.pos.y = this.base.y
    this.pos.z = this.base.z + this.level * Theme.MotionS.hoverLiftCm
    this.obj.getTransform().setLocalPosition(this.pos)
  }
}
