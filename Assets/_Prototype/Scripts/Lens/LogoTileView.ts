// LogoTileView (UI polish): one tile of the Logos gallery, shared by the
// prompt card and the ThemePreview board so both show the same component.
//
// A UIKit System 3 Rectangle Secondary button (hover highlight, press state)
// with, in front of its face:
//   - a 3.8 cm square preview at the left: the logo's real drone points
//     (Shapes.buildFormation at the finale size) as glowing gold dots, the
//     same soft additive dot as the review boards' drones;
//   - the name (text, fitted with "…", never shrunk) over the drone count
//     (the drone-dot glyph in gold and the number in textMuted).
// States:
//   loading   a dim placeholder dot grid; the owner pulses the tile's opacity;
//             no text, no input.
//   logo      the preview, name and count.
//   rejected  a warn "Rejected" badge over the one-line reason (textMuted,
//             fitted). A file that fails the SVG checks has no drone points, so
//             there is nothing to preview; at the label size the badge needs
//             the tile's full width.
//   selected  a cue outline (the picked tile while the card leaves).
// The tile lifts toward the eye on hover (HoverLift, owner's update).

import {Button} from "UIKit.lspkg/Scripts/Components/Button/Button"
import {createChildSceneObjectWithParentLayer} from "UIKit.lspkg/Scripts/Utility/SceneUtilities"

import {fitLabel, labelWidthCm} from "../Core/LabelWidth"
import {buildFormation} from "../Core/Shapes"
import {LOGO_FINALE_SCENE} from "../Core/ShowSpec"
import {type SvgLogoResult, fitLogoName} from "../Core/SvgLogo"
import {Copy, Intensity, Layout, formatNumber, type TokenColorName} from "../Core/Tokens"
import {type GlowDot, HoverLift, glowDotMesh, iconGlyph, lineText, roundRect} from "./PanelKit"
import * as Theme from "./SkycueTheme"

/** Tile geometry, cm. The width comes from the card: two tiles and a 0.5 cm gap fill its inner width. */
export const LOGO_TILE = {
  heightCm: 3.8,
  /** The square preview at the tile's left edge, and the box the dots fit inside it. */
  previewCm: 3.8,
  dotsBoxCm: 3.0,
  padCm: 0.4,
  /** Name and count rows (label size), centered Layout.twoLineUpCm above and twoLineDownCm below the middle. */
  lineCm: 1.5,
  /** The drone-dot glyph before the count. */
  countGlyphCm: 1.0,
  /** Text and dots sit just in front of the button's face (its depth is 1 cm, centered). */
  faceZ: 0.55,
  /** Placeholder grid while loading, and for a tile with no points. */
  placeholderDots: 4,
} as const

export type LogoTileState = "hidden" | "loading" | "logo" | "rejected"

export class LogoTileView {
  readonly obj: SceneObject
  readonly button: Button
  readonly lift: HoverLift
  private readonly face: SceneObject
  private readonly preview: RenderMeshVisual
  private readonly placeholder: RenderMeshVisual
  private readonly nameText: Text
  private readonly countRow: SceneObject
  private readonly countText: Text
  private readonly badge: SceneObject
  private readonly badgeText: Text
  private readonly reasonText: Text
  private readonly outline: SceneObject
  private readonly textW: number
  private shown: LogoTileState = "hidden"
  private points = 0
  private nameShown = ""
  private reasonShown = ""

  /**
   * @param widthCm - Tile width (the card's inner width less the gap, halved).
   * @param glowMaterial - GlowDot.mat (additive, vertex colors); shared, never changed.
   * @param icons - The drone-dot glyph and IconTint.mat.
   */
  constructor(
    parent: SceneObject,
    name: string,
    x: number,
    y: number,
    private readonly widthCm: number,
    private readonly distanceCm: number,
    glowMaterial: Material,
    icons: {droneDot: VectorComposite; material: Material},
  ) {
    const w = widthCm
    const h = LOGO_TILE.heightCm
    this.obj = createChildSceneObjectWithParentLayer(name, parent)
    this.obj.getTransform().setLocalPosition(new vec3(x, y, 0))
    this.button = this.obj.createComponent(Button.getTypeName()) as Button
    this.button.setVariant({theme: "System3", shape: "Rectangle", style: "Secondary"})
    this.button.size = new vec3(w, h, 1)
    this.button.initialize()
    this.lift = new HoverLift(this.obj)

    this.face = createChildSceneObjectWithParentLayer("TileFace", this.obj)
    this.face.getTransform().setLocalPosition(new vec3(0, 0, LOGO_TILE.faceZ))
    const previewX = -w / 2 + LOGO_TILE.previewCm / 2
    const dotsObj = createChildSceneObjectWithParentLayer("LogoTilePreview", this.face)
    dotsObj.getTransform().setLocalPosition(new vec3(previewX, 0, 0))
    this.preview = dotsObj.createComponent("Component.RenderMeshVisual") as RenderMeshVisual
    this.preview.mainMaterial = glowMaterial
    const holderObj = createChildSceneObjectWithParentLayer("LogoTilePlaceholder", this.face)
    holderObj.getTransform().setLocalPosition(new vec3(previewX, 0, 0))
    this.placeholder = holderObj.createComponent("Component.RenderMeshVisual") as RenderMeshVisual
    this.placeholder.mainMaterial = glowMaterial
    this.placeholder.mesh = placeholderMesh()

    // Name over count, right of the preview.
    const textLeft = -w / 2 + LOGO_TILE.previewCm + 0.3
    this.textW = w / 2 - LOGO_TILE.padCm - textLeft
    const nameObj = createChildSceneObjectWithParentLayer("LogoTileName", this.face)
    nameObj.getTransform().setLocalPosition(new vec3(textLeft + this.textW / 2, Layout.twoLineUpCm, 0))
    this.nameText = lineText(nameObj, "label", "text", distanceCm, this.textW, LOGO_TILE.lineCm)
    this.countRow = createChildSceneObjectWithParentLayer("LogoTileCount", this.face)
    this.countRow.getTransform().setLocalPosition(new vec3(textLeft, -Layout.twoLineDownCm, 0))
    iconGlyph(this.countRow, "CountDot", icons.droneDot, icons.material, LOGO_FINALE_SCENE.color, LOGO_TILE.countGlyphCm, 0, (o) =>
      o.getTransform().setLocalPosition(new vec3(LOGO_TILE.countGlyphCm / 2, 0, 0)),
    )
    const countObj = createChildSceneObjectWithParentLayer("LogoTileCountText", this.countRow)
    const countW = this.textW - LOGO_TILE.countGlyphCm - 0.3
    countObj.getTransform().setLocalPosition(new vec3(LOGO_TILE.countGlyphCm + 0.3 + countW / 2, 0, 0))
    this.countText = lineText(countObj, "label", "textMuted", distanceCm, countW, LOGO_TILE.lineCm)

    // Rejected: the badge over the reason, across the tile.
    const cap = Theme.capCm("label", distanceCm)
    const badgeW = labelWidthCm(Copy.rejectedBadge, cap) + 0.9
    this.badge = createChildSceneObjectWithParentLayer("LogoTileBadge", this.face)
    this.badge.getTransform().setLocalPosition(new vec3(-w / 2 + LOGO_TILE.padCm + badgeW / 2, Layout.twoLineUpCm, 0))
    roundRect(this.badge, badgeW, LOGO_TILE.lineCm, LOGO_TILE.lineCm / 2, {token: "warn", opacity: Intensity.pillFill}, null)
    const badgeTextObj = createChildSceneObjectWithParentLayer("LogoTileBadgeText", this.badge)
    badgeTextObj.getTransform().setLocalPosition(new vec3(0, 0, 0.05))
    this.badgeText = lineText(badgeTextObj, "label", "warn", distanceCm, badgeW, LOGO_TILE.lineCm, HorizontalAlignment.Center)
    this.badgeText.text = Copy.rejectedBadge
    const reasonObj = createChildSceneObjectWithParentLayer("LogoTileReason", this.face)
    reasonObj.getTransform().setLocalPosition(new vec3(0, -Layout.twoLineDownCm, 0))
    this.reasonText = lineText(reasonObj, "label", "textMuted", distanceCm, w - 2 * LOGO_TILE.padCm, LOGO_TILE.lineCm)

    // Selected: a cue outline around the tile.
    this.outline = createChildSceneObjectWithParentLayer("LogoTileOutline", this.obj)
    this.outline.getTransform().setLocalPosition(new vec3(0, 0, LOGO_TILE.faceZ - 0.05))
    roundRect(this.outline, w + 0.2, h + 0.2, 0.6, null, {token: "cue", opacity: 1, sizeCm: 0.1})
    this.outline.enabled = false

    this.setParts("hidden")
  }

  get state(): LogoTileState {
    return this.shown
  }

  /** Drone points drawn in the preview (tests read this). */
  get dots(): number {
    return this.points
  }

  /** The name as shown ("" when it is not shown) (tests read this). */
  get name(): string {
    return this.shown === "logo" ? this.nameShown : ""
  }

  /** The rejection reason as shown ("" unless rejected) (tests read this). */
  get reason(): string {
    return this.shown === "rejected" ? this.reasonShown : ""
  }

  /** The token the tile's main line shows in (tests read this). */
  get token(): TokenColorName {
    return this.shown === "rejected" ? "warn" : this.shown === "logo" ? "text" : "textMuted"
  }

  get isSelected(): boolean {
    return this.outline.enabled
  }

  /** A dim placeholder while the bucket is listed. */
  showLoading(): void {
    this.points = 0
    this.setParts("loading")
  }

  /** A listed file: its preview, name and count, or the badge and reason when it failed the checks. */
  showLogo(id: string, result: SvgLogoResult): void {
    const cap = Theme.capCm("label", this.distanceCm)
    if (!result.ok || !result.logo) {
      this.points = 0
      this.reasonShown = fitLabel(result.reason, this.widthCm - 2 * LOGO_TILE.padCm, (s) => labelWidthCm(s, cap))
      this.reasonText.text = this.reasonShown
      this.setParts("rejected")
      return
    }
    this.nameShown = fitLogoName(id, (n) => n, this.textW, cap)
    this.nameText.text = this.nameShown
    const f = buildFormation({
      shape: "logo",
      logoId: id,
      sizeM: LOGO_FINALE_SCENE.sizeM,
      spacingM: 2,
      minSeparationM: 1.5,
      maxPoints: 300,
      seed: 1,
    })
    let minX = Infinity
    let maxX = -Infinity
    let minY = Infinity
    let maxY = -Infinity
    for (const p of f.points) {
      minX = Math.min(minX, p.x)
      maxX = Math.max(maxX, p.x)
      minY = Math.min(minY, p.y)
      maxY = Math.max(maxY, p.y)
    }
    const box = LOGO_TILE.dotsBoxCm
    const k = Math.min(box / Math.max(maxX - minX, 1e-6), box / Math.max(maxY - minY, 1e-6))
    const cx = (minX + maxX) / 2
    const cy = (minY + maxY) / 2
    // A soft glow quad about twice the typical spacing, so neighbors blend like the drones do.
    const quad = Math.min(0.45, Math.max(0.3, 2.2 * f.spacingM * k))
    const c = Theme.light(LOGO_FINALE_SCENE.color)
    const dots: GlowDot[] = f.points.map((p) => ({x: (p.x - cx) * k, y: (p.y - cy) * k, color: c}))
    this.preview.mesh = glowDotMesh(dots, quad)
    this.points = f.points.length
    this.countText.text = formatNumber(this.points)
    this.setParts("logo")
  }

  hide(): void {
    this.setParts("hidden")
  }

  setSelected(on: boolean): void {
    this.outline.enabled = on && this.shown !== "hidden"
  }

  private setParts(state: LogoTileState): void {
    this.shown = state
    this.obj.enabled = state !== "hidden"
    this.preview.getSceneObject().enabled = state === "logo"
    this.placeholder.getSceneObject().enabled = state === "loading"
    this.nameText.getSceneObject().enabled = state === "logo"
    this.countRow.enabled = state === "logo"
    this.badge.enabled = state === "rejected"
    this.reasonText.getSceneObject().enabled = state === "rejected"
    if (state !== "logo" && state !== "rejected") {
      this.outline.enabled = false
    }
  }
}

/** A dim square grid of glow dots in the preview box (loading). */
function placeholderMesh(): RenderMesh {
  const n = LOGO_TILE.placeholderDots
  const box = LOGO_TILE.dotsBoxCm * 0.7
  const c = Theme.light("textMuted", 0.6)
  const dots: GlowDot[] = []
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      dots.push({x: (i / (n - 1) - 0.5) * box, y: (j / (n - 1) - 0.5) * box, color: c})
    }
  }
  return glowDotMesh(dots, 0.4)
}
