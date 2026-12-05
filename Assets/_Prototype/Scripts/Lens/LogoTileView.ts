// LogoTileView (UI polish): one tile of the Logos gallery, shared by the
// prompt card and the ThemePreview board so both show the same component.
//
// A UIKit System 3 Rectangle Secondary button (hover highlight, press state)
// with, in front of its face (U2, 10.05 x 4.8 cm on the card):
//   - the preview, the hero: the top 60 % of the tile, the logo's real drone
//     points (Shapes.buildFormation at the finale size) as glowing gold dots,
//     the same soft additive dot as the review boards' drones, fitted to the
//     tile's inner width and the preview's height and centered;
//   - the name below it (text, centered, fitted with "…", never shrunk). The
//     drone count is not shown: at the fixed label size it does not fit under
//     the preview in a 2 x 2 grid (Haval's U2 decision: keep 2 x 2, 4 logos).
// States:
//   loading   a dim placeholder dot grid in the preview area; the owner pulses
//             the tile's opacity; no text, no input.
//   logo      the preview and the name.
//   rejected  no preview: a warn "Rejected" badge over a short reason
//             label from tileReason ("transform", "too large", "bad path"; the
//             card keeps the full reason), centered as one two-line block. A file that fails the SVG checks has no drone
//             points, so there is nothing to preview; the card shows the whole
//             reason when the tile is tapped.
//   selected  a cue outline (the picked tile while the card leaves).
// The tile lifts toward the eye on hover (HoverLift, owner's update).

import {Button} from "UIKit.lspkg/Scripts/Components/Button/Button"
import {createChildSceneObjectWithParentLayer} from "UIKit.lspkg/Scripts/Utility/SceneUtilities"

import {fitLabel, labelWidthCm} from "../Core/LabelWidth"
import {buildFormation} from "../Core/Shapes"
import {LOGO_FINALE_SCENE} from "../Core/ShowSpec"
import {type SvgLogoResult, fitLogoName, tileReason} from "../Core/SvgLogo"
import {Copy, Intensity, Layout, type TokenColorName, Typography} from "../Core/Tokens"
import {type GlowDot, HoverLift, glowDotMesh, lineText, roundRect} from "./PanelKit"
import * as Theme from "./SkycueTheme"

/** Tile geometry, cm. The width comes from the card: two tiles and a 0.5 cm gap fill its inner width. */
export const LOGO_TILE = {
  heightCm: Layout.logoTileHeightCm,
  /** The preview area: the tile's top `logoPreviewShare` (2.88 of 4.8 cm). */
  previewCm: Layout.logoTileHeightCm * Layout.logoPreviewShare,
  /** The dots fit this tall inside the preview area (glow included, about 0.3 cm clear of the top edge). */
  dotsBoxCm: 2.3,
  padCm: 0.4,
  /** The name row and the badge and reason rows (label size). */
  lineCm: 1.5,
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
   */
  constructor(
    parent: SceneObject,
    name: string,
    x: number,
    y: number,
    private readonly widthCm: number,
    private readonly distanceCm: number,
    glowMaterial: Material,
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
    // The preview area is the tile's top; the name sits centered in what is left below it.
    const previewY = h / 2 - LOGO_TILE.previewCm / 2
    const dotsObj = createChildSceneObjectWithParentLayer("LogoTilePreview", this.face)
    dotsObj.getTransform().setLocalPosition(new vec3(0, previewY, 0))
    this.preview = dotsObj.createComponent("Component.RenderMeshVisual") as RenderMeshVisual
    this.preview.mainMaterial = glowMaterial
    const holderObj = createChildSceneObjectWithParentLayer("LogoTilePlaceholder", this.face)
    holderObj.getTransform().setLocalPosition(new vec3(0, previewY, 0))
    this.placeholder = holderObj.createComponent("Component.RenderMeshVisual") as RenderMeshVisual
    this.placeholder.mainMaterial = glowMaterial
    this.placeholder.mesh = placeholderMesh()

    // The name: one centered label line, its glyphs (cap top to descender bottom) centered below the preview.
    const cap = Theme.capCm("label", distanceCm)
    this.textW = w - 2 * LOGO_TILE.padCm
    const nameBand = h - LOGO_TILE.previewCm
    const glyphs = cap * (1 + Typography.descenderCaps)
    const nameY = -h / 2 + nameBand / 2 + glyphs / 2 - cap / 2
    const nameObj = createChildSceneObjectWithParentLayer("LogoTileName", this.face)
    nameObj.getTransform().setLocalPosition(new vec3(0, nameY, 0))
    this.nameText = lineText(nameObj, "label", "text", distanceCm, this.textW, LOGO_TILE.lineCm, HorizontalAlignment.Center)

    // Rejected: the badge over the reason, one two-line block centered in the tile (Layout.twoLine*).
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
    this.reasonText = lineText(reasonObj, "label", "textMuted", distanceCm, this.textW, LOGO_TILE.lineCm)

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

  /** A listed file: its preview and name, or the badge and reason when it failed the checks. */
  showLogo(id: string, result: SvgLogoResult): void {
    const cap = Theme.capCm("label", this.distanceCm)
    if (!result.ok || !result.logo) {
      this.points = 0
      this.reasonShown = fitLabel(tileReason(result.reason), this.textW, (s) => labelWidthCm(s, cap))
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
    // Fit the dots to the preview area: its height (dotsBoxCm) and the tile's inner width.
    const k = Math.min((this.widthCm - 2 * LOGO_TILE.padCm) / Math.max(maxX - minX, 1e-6), LOGO_TILE.dotsBoxCm / Math.max(maxY - minY, 1e-6))
    const cx = (minX + maxX) / 2
    const cy = (minY + maxY) / 2
    // A soft glow quad about twice the typical spacing, so neighbors blend like the drones do.
    const quad = Math.min(0.45, Math.max(0.3, 2.2 * f.spacingM * k))
    const c = Theme.light(LOGO_FINALE_SCENE.color)
    const dots: GlowDot[] = f.points.map((p) => ({x: (p.x - cx) * k, y: (p.y - cy) * k, color: c}))
    this.preview.mesh = glowDotMesh(dots, quad)
    this.points = f.points.length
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
