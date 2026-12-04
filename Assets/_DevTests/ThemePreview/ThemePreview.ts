// ThemePreview: P0 dev test (spec v1, section 10), updated in the UI polish.
//
// Shows the SKYCUE visual language in one place for Haval's visual approval:
// palette swatches as glowing dots; the type hierarchy (eyebrow, title, meta)
// inside a sample panel with the shared panel style; every icon button at the
// one icon size; UIKit button states, the segmented control and a chooser list
// row; the status pill, card headline and Logos tile states (the product's own
// StatusPill and LogoTileView); and the stroke-font glyph sheet drawn as dots.
//
// Dev only. The section hosts are authored in the scene (one per section); this
// script fills each host from the Core tokens, so every color, size and string
// comes from Tokens / SkycueTheme. It also logs measured cap heights, tabular
// digit widths and the wordmark tracking, as evidence for the P0 report.
// Disable "_DevTest ThemePreview" after Haval approves P0.

import {Button} from "UIKit.lspkg/Scripts/Components/Button/Button"
import {addContentToElement} from "UIKit.lspkg/Scripts/Components/Content/ElementContentFactory"
import {StateName} from "UIKit.lspkg/Scripts/Components/Element"
import {FlexItem} from "UIKit.lspkg/Scripts/Components/Layout2D/Flex/FlexItem"
import {FlexLayout} from "UIKit.lspkg/Scripts/Components/Layout2D/Flex/FlexLayout"
import {FlexAlign, FlexDirection, FlexJustify} from "UIKit.lspkg/Scripts/Components/Layout2D/Flex/FlexTypes"
import {CanvasController} from "UIKit.lspkg/Scripts/Utility/CanvasController"
import {createChildSceneObjectWithParentLayer} from "UIKit.lspkg/Scripts/Utility/SceneUtilities"
import {RoundedRectangle} from "UIKit.lspkg/Scripts/Visuals/RoundedRectangle/RoundedRectangle"
import {RoundedRectBlendMode} from "UIKit.lspkg/Scripts/Visuals/RoundedRectangle/RoundedRectangleTypes"

import {AllColors, Copy, Layout, Motion, TokenColorName, Typography} from "../../_Prototype/Scripts/Core/Tokens"
import {parseSvgLogo, registerLogo} from "../../_Prototype/Scripts/Core/SvgLogo"
import {LogoTileView} from "../../_Prototype/Scripts/Lens/LogoTileView"
import {StatusPill, iconGlyph, lineText, roundRect} from "../../_Prototype/Scripts/Lens/PanelKit"
import {fixedFrame} from "../../_Prototype/Scripts/Lens/UiLayout"
import {LOGO_BADGE_SVG, LOGO_PEAKS_SVG} from "../Leaf/LogoFixtures"
import {
  GLYPH_ADVANCE,
  STROKE_FONT_CHARS,
  getGlyph,
  layoutText,
  sampleStrokes,
} from "../../_Prototype/Scripts/Core/StrokeFont"
import * as Theme from "../../_Prototype/Scripts/Lens/SkycueTheme"

const TAG = "[ThemePreview]"

/** Section panels are 40 x 26 cm; content spans x -19..19, y -13..13 around each host. */
const PANEL = {halfW: 19, halfH: 13, headerY: 11.6}

/** Button label textSize: system font, aiming for a cap height of at least 0.8 cm. Measured at runtime. */
const BUTTON_TEXT_SIZE = 52

/** Dot spacing along glyph strokes, in grid units (0.6 units = 1.5 m when HELLO spans 70 m). */
const GLYPH_DOT_SPACING = 0.6

interface Dot {
  x: number
  y: number
  color: vec4
}

@component
export class ThemePreview extends BaseScriptComponent {
  @input paletteRoot: SceneObject
  @input typeRoot: SceneObject
  @input iconsRoot: SceneObject
  @input buttonsRoot: SceneObject
  @input pillsRoot: SceneObject
  @input glyphsRoot: SceneObject

  @input
  @hint("Assets/_Prototype/Fonts/RethinkSans-Variable.ttf")
  uiFont: Font

  @input glowMaterial: Material
  @input wordmarkMaterial: Material
  @input iconMaterial: Material

  @input
  @hint("Icons.lspkg play")
  iconPlay: Texture
  @input
  @hint("Icons.lspkg pause")
  iconPause: Texture
  @input
  @hint("Icons.lspkg reset, used as restart")
  iconRestart: Texture

  @input iconDroneDot: VectorComposite
  @input iconShield: VectorComposite
  @input iconSparkle: VectorComposite
  @input iconSky: VectorComposite
  @input iconIdea: VectorComposite
  @input iconLogos: VectorComposite
  @input iconBack: VectorComposite

  private livePresses = 0
  private liveStatus: Text | null = null
  private frozen: Array<{button: Button; state: StateName}> = []

  onAwake(): void {
    this.createEvent("OnStartEvent").bind(() => this.onStart())
  }

  private onStart(): void {
    if (!this.inputsReady()) {
      return
    }
    Theme.useFont(this.uiFont)
    this.buildPalette()
    this.buildTypeScale()
    this.buildIcons()
    this.buildButtons()
    this.buildPills()
    this.buildGlyphSheet()

    // UIKit visuals may re-apply their themed state after initialize; re-freeze
    // the review-only states, then log measurements once text layout has settled.
    const settle = this.createEvent("DelayedCallbackEvent") as DelayedCallbackEvent
    settle.bind(() => {
      this.applyFrozenStates()
      this.logMeasurements()
    })
    settle.reset(0.5)
    print(`${TAG} built 6 sections`)
  }

  // ---------------------------------------------------------------- palette

  private buildPalette(): void {
    const root = this.paletteRoot
    this.header(root, "Palette · chrome, safety, show")
    const rows: TokenColorName[][] = [
      ["cue", "blueprint", "text", "textMuted"],
      ["safe", "warn", "conflict"],
      ["white", "warm", "gold", "coral"],
      ["rose", "violet", "sky", "mint"],
    ]
    const pitchX = 9.5
    const pitchY = 6.0
    const dots: Dot[] = []
    rows.forEach((row, r) => {
      const y = 7.6 - r * pitchY
      row.forEach((token, c) => {
        const x = (c - 1.5) * pitchX
        dots.push({x, y: y + 1.1, color: Theme.light(token)})
        this.text(root, `Name_${token}`, token, "label", "text", x, y - 1.1, "center")
        this.text(root, `Hex_${token}`, AllColors[token], "label", "textMuted", x, y - 2.4, "center")
      })
    })
    this.dotMesh(root, "PaletteDots", dots, 5.0)
  }

  // ------------------------------------------------------------- type scale

  private buildTypeScale(): void {
    const root = this.typeRoot
    new CanvasController(root).ensure(new vec2(PANEL.halfW * 2, PANEL.halfH * 2))
    this.header(root, "Type · Rethink Sans · eyebrow, title, meta")
    const left = -PANEL.halfW
    const d = Typography.reviewDistanceCm

    const wordmark = this.text(root, "Wordmark", "SKYCUE", "title", "text", left, 8.6, "left")
    Theme.styleWordmark(wordmark, this.wordmarkMaterial)
    this.text(root, "WordmarkCaption", "Wordmark · SemiBold 600 · +8 % tracking · inner glow", "label", "textMuted", left, 6.9)

    // A sample panel: the shared panel style with the console's heading block, a pill and a meta line.
    const inner = {w: 35.6, h: 7.6}
    const margin = Layout.paddingCm
    const panelObj = createChildSceneObjectWithParentLayer("PanelSample", root)
    panelObj.getTransform().setLocalPosition(new vec3(0, -0.6, 0))
    fixedFrame(panelObj, inner.w, inner.h, margin, () => {}, () => print(`${TAG} sample panel: ${inner.w + 2 * margin} x ${inner.h + 2 * margin} cm, radius ${Layout.panelRadiusCm} cm, hairline`))
    const content = createChildSceneObjectWithParentLayer("PanelSampleContent", panelObj)
    content.getTransform().setLocalPosition(new vec3(0, -0.6, 0.6))
    const top = inner.h / 2
    const row = (name: string, y: number, role: Theme.TextRole, token: TokenColorName, str: string): Text => {
      const o = createChildSceneObjectWithParentLayer(name, content)
      o.getTransform().setLocalPosition(new vec3(0, y, 0))
      const t = lineText(o, role, token, d, inner.w, 1.5)
      t.text = str
      return t
    }
    const eyebrow = row("SampleEyebrow", top - 0.75, "label", "textMuted", Copy.eyebrow("CELEBRATION", Copy.eyebrowScene(2, 3)))
    Theme.styleEyebrowAt(eyebrow, d)
    row("SampleTitle", top - 2.5, "heading", "text", "Heart")
    const pillObj = createChildSceneObjectWithParentLayer("SamplePill", content)
    pillObj.getTransform().setLocalPosition(new vec3(inner.w / 2, top - 2.5, 0))
    new StatusPill(pillObj, Theme.capCm("label", d), d).set(Copy.pillSafe(1.52, 1.5), "safe")
    row("SampleMeta", top - 4.6, "label", "textMuted", "0:31   1:36   1.52 m   69 of 300 lit")
    row("SampleMeta2", top - 6.4, "label", "textMuted", "0:48   0:11   2.10 m   300 of 300 lit")

    this.text(root, "EyebrowCaption", `Eyebrow · caps · +${Math.round(Typography.eyebrowTracking * 100)} % · ${Typography.labelCapDeg}° · textMuted · Medium 500`, "label", "textMuted", left, -7.6)
    this.text(root, "TitleCaption", `Title · ${Typography.headingCapDeg}° · SemiBold 600 · state color on cards`, "label", "textMuted", left, -9.2)
    this.text(root, "MetaCaption", `Meta · ${Typography.labelCapDeg}° · textMuted · tabular numerals align`, "label", "textMuted", left, -10.8)
  }

  // ------------------------------------------------------------------ icons

  private buildIcons(): void {
    const root = this.iconsRoot
    new CanvasController(root).ensure(new vec2(PANEL.halfW * 2, PANEL.halfH * 2))
    this.header(root, `Icon buttons · one size ${Layout.iconButtonCm} cm · icons ${Layout.iconCm} cm`)
    const pitch = 5.4
    const media: Array<[Texture, string]> = [
      [this.iconPlay, "play"],
      [this.iconPause, "pause"],
    ]
    const glyphs: Array<[VectorComposite, string, TokenColorName]> = [
      [this.iconSky, "sky", "text"],
      [this.iconSparkle, "compose", "cue"],
      [this.iconIdea, "idea", "text"],
      [this.iconLogos, "logos", "text"],
      [this.iconBack, "back", "text"],
    ]
    const n = media.length + glyphs.length
    const x = (i: number) => (i - (n - 1) / 2) * pitch
    const y = 5.0
    const button = (name: string, i: number): SceneObject => {
      const obj = createChildSceneObjectWithParentLayer(`IconButton_${name}`, root)
      obj.getTransform().setLocalPosition(new vec3(x(i), y, 0))
      const b = obj.createComponent(Button.getTypeName()) as Button
      b.setVariant({theme: "System3", shape: "Round", style: "Secondary"})
      b.size = new vec3(Layout.iconButtonCm, Layout.iconButtonCm, 1)
      b.initialize()
      this.text(root, `IconName_${name}`, name, "label", "text", x(i), y - 2.7, "center")
      return obj
    }
    media.forEach(([tex, name], i) => {
      const obj = button(name, i)
      const content = addContentToElement(obj, {leadingIcon: tex})
      content.leadingIconSize = Layout.iconCm
    })
    glyphs.forEach(([asset, name, token], k) => {
      const obj = button(name, media.length + k)
      iconGlyph(obj, `Glyph_${name}`, asset, this.iconMaterial, token, Layout.iconCm, 0.3)
    })
    this.text(root, "IconMediaNote", "Media icons: Icons.lspkg, filled glyphs", "label", "textMuted", -PANEL.halfW, -0.6)
    this.text(root, "IconStrokeNote", "Original glyphs: SVG, 2 px stroke on the 64 px grid, tinted from tokens", "label", "textMuted", -PANEL.halfW, -2.2)

    const marks: Array<[VectorComposite, string, TokenColorName]> = [
      [this.iconDroneDot, "drone dot · tile count", "gold"],
      [this.iconShield, "shield", "safe"],
    ]
    marks.forEach(([asset, name, token], i) => {
      const mx = (i - 0.5) * 16
      const holder = createChildSceneObjectWithParentLayer(`Mark_${i}`, root)
      holder.getTransform().setLocalPosition(new vec3(mx, -6.4, 0.05))
      iconGlyph(holder, `Mark_${name}`, asset, this.iconMaterial, token, Layout.iconCm, 0)
      this.text(root, `MarkName_${i}`, name, "label", "text", mx, -8.6, "center")
    })
  }

  // ---------------------------------------------------------------- buttons

  private buildButtons(): void {
    const root = this.buttonsRoot
    new CanvasController(root).ensure(new vec2(PANEL.halfW * 2, PANEL.halfH * 2))
    this.header(root, "Buttons · UIKit System 3.0, as-is")
    const d = Typography.reviewDistanceCm

    const width = 8.6
    const height = Layout.primaryButtonMinHeightCm
    const states: Array<[string, StateName | null]> = [
      ["Default", null],
      ["Hover", StateName.hovered],
      ["Pressed", StateName.triggered],
      ["Disabled", StateName.inactive],
    ]
    states.forEach(([name, state], i) => {
      const x = (i - 1.5) * (width + 0.8)
      const obj = createChildSceneObjectWithParentLayer(`Button_${name}`, root)
      obj.getTransform().setLocalPosition(new vec3(x, 7.0, 0))
      const button = obj.createComponent(Button.getTypeName()) as Button
      button.setVariant({theme: "System3", shape: "Capsule", style: "Primary"})
      button.size = new vec3(width, height, 1)
      button.initialize()
      const content = addContentToElement(obj, {text: Copy.play, textSize: Theme.textSize("label", d), leadingIcon: this.iconPlay})
      content.leadingIconSize = Layout.iconCm
      if (state === null) {
        button.onTriggerUp.add(() => this.onLivePress())
      } else if (state === StateName.inactive) {
        button.inactive = true
      } else {
        button.inputPaused = true
        this.frozen.push({button, state})
      }
      this.text(root, `Caption_${name}`, name, "label", "textMuted", x, 4.6, "center")
    })
    this.applyFrozenStates()
    this.liveStatus = this.text(root, "LiveStatus", this.liveStatusText(), "label", "text", -PANEL.halfW, 2.6)

    // Segmented control: a hairline capsule track with two Ghost toggles, Opening on.
    const segW = 30
    const segH = 2.0
    const track = createChildSceneObjectWithParentLayer("SegmentTrack", root)
    track.getTransform().setLocalPosition(new vec3(0, -0.6, -0.05))
    roundRect(track, segW, segH, segH / 2, null, {token: "textMuted", opacity: 0.35, sizeCm: Layout.hairlineCm})
    ;["Opening", "Celebration"].forEach((label, i) => {
      const obj = createChildSceneObjectWithParentLayer(`Segment_${label}`, root)
      obj.getTransform().setLocalPosition(new vec3((i - 0.5) * (segW / 2), -0.6, 0))
      const b = obj.createComponent(Button.getTypeName()) as Button
      b.setVariant({theme: "System3", shape: "Capsule", style: "Ghost"})
      b.setIsToggleable(true)
      b.size = new vec3(segW / 2, segH, 1)
      b.initialize()
      addContentToElement(obj, {text: label, textSize: Theme.textSize("label", d)})
      if (i === 0) {
        b.toggle(true)
      }
    })
    this.text(root, "SegmentCaption", "Segmented control · Ghost toggles in a hairline track", "label", "textMuted", -PANEL.halfW, -2.6)

    // A chooser list row: Rectangle Secondary, glyph, SemiBold title, one muted line.
    const rowW = 30
    const rowH = 3.1
    const rowObj = createChildSceneObjectWithParentLayer("ListRow", root)
    rowObj.getTransform().setLocalPosition(new vec3(0, -6.0, 0))
    const rb = rowObj.createComponent(Button.getTypeName()) as Button
    rb.setVariant({theme: "System3", shape: "Rectangle", style: "Secondary"})
    rb.size = new vec3(rowW, rowH, 1)
    rb.initialize()
    const face = createChildSceneObjectWithParentLayer("ListRowFace", rowObj)
    face.getTransform().setLocalPosition(new vec3(0, 0, 0.55))
    const holder = createChildSceneObjectWithParentLayer("ListRowIcon", face)
    holder.getTransform().setLocalPosition(new vec3(-rowW / 2 + 0.5 + Layout.iconCm / 2, 0, 0))
    iconGlyph(holder, "ListRowGlyph", this.iconSparkle, this.iconMaterial, "cue", Layout.iconCm, 0)
    const textW = rowW - 3.0
    const tx = -rowW / 2 + 2.5 + textW / 2
    const titleObj = createChildSceneObjectWithParentLayer("ListRowTitle", face)
    titleObj.getTransform().setLocalPosition(new vec3(tx, 0.6, 0))
    const title = lineText(titleObj, "label", "text", d, textW, 1.2)
    title.weight = Typography.weightTitle
    title.text = Copy.sampleRow
    const lineObj = createChildSceneObjectWithParentLayer("ListRowLine", face)
    lineObj.getTransform().setLocalPosition(new vec3(tx, -0.6, 0))
    lineText(lineObj, "label", "textMuted", d, textW, 1.2).text = "A heart of light rises over the bay…"
    this.text(root, "ListRowCaption", `List row · hover lifts ${Motion.hoverLiftCm} cm · rows enter ${Motion.uiStaggerMs} ms apart`, "label", "textMuted", -PANEL.halfW, -8.6)
    this.text(root, "TargetNote", `Primary targets ≥ ${Layout.primaryButtonMinHeightCm} cm · at most ${Layout.maxVisibleTargets} live`, "label", "textMuted", -PANEL.halfW, -10.2)
  }

  private onLivePress(): void {
    this.livePresses += 1
    if (this.liveStatus) {
      this.liveStatus.text = this.liveStatusText()
    }
    print(`${TAG} live button pressed (${this.livePresses})`)
  }

  private liveStatusText(): string {
    return this.livePresses === 0 ? "Default is live · not pressed yet" : `Default is live · pressed ${this.livePresses}×`
  }

  private applyFrozenStates(): void {
    for (const {button, state} of this.frozen) {
      if (button.visual) {
        button.visual.setState(state)
      }
    }
  }

  // ------------------------------------------------------------------ pills

  private buildPills(): void {
    const root = this.pillsRoot
    new CanvasController(root).ensure(new vec2(PANEL.halfW * 2, PANEL.halfH * 2))
    this.header(root, "States · status pill, card headline, Logos tile")
    const d = Typography.reviewDistanceCm
    const cap = Theme.capCm("label", d)

    // Status pills (right-aligned at x = -4) and card headlines in their state colors.
    const pills: Array<[string, TokenColorName]> = [
      [Copy.pillSafe(1.52, 1.5), "safe"],
      [Copy.pillIssues(3), "conflict"],
      [Copy.checking, "warn"],
    ]
    pills.forEach(([text, token], i) => {
      const obj = createChildSceneObjectWithParentLayer(`Pill_${i}`, root)
      obj.getTransform().setLocalPosition(new vec3(-4, 9.0 - i * 2.2, 0.05))
      new StatusPill(obj, cap, d).set(text, token)
    })
    const headlines: Array<[string, TokenColorName]> = [
      [Copy.tooDenseHeadline, "conflict"],
      [Copy.fixedHeadline, "safe"],
      [Copy.partlyFixedHeadline, "warn"],
    ]
    headlines.forEach(([text, token], i) => {
      const t = this.text(root, `Headline_${i}`, text, "heading", token, 1.0, 9.0 - i * 2.2)
      t.layoutRect = Rect.create(0, 18, -1, 1)
    })

    // Logos tiles: logo, selected, rejected, loading (the product's LogoTileView).
    const peaks = parseSvgLogo(LOGO_PEAKS_SVG)
    if (peaks.ok && peaks.logo) {
      registerLogo("peaks.svg", peaks.logo)
    }
    const badge = parseSvgLogo(LOGO_BADGE_SVG)
    const tileW = 15
    const tile = (i: number, caption: string): LogoTileView => {
      const x = (i % 2 === 0 ? -1 : 1) * (tileW / 2 + 0.6)
      const y = -0.9 - Math.floor(i / 2) * 6.0
      const view = new LogoTileView(root, `Tile_${caption}`, x, y, tileW, d, this.glowMaterial, {droneDot: this.iconDroneDot, material: this.iconMaterial})
      view.button.inputPaused = true
      this.text(root, `TileCaption_${caption}`, caption, "label", "textMuted", x, y - 2.8, "center")
      return view
    }
    tile(0, "logo").showLogo("peaks.svg", peaks)
    const selected = tile(1, "selected")
    selected.showLogo("peaks.svg", peaks)
    selected.setSelected(true)
    tile(2, "rejected").showLogo("badge.svg", badge)
    tile(3, "loading · pulses").showLoading()
  }

  // ------------------------------------------------------------ glyph sheet

  private buildGlyphSheet(): void {
    const root = this.glyphsRoot
    const unit = 0.55
    const perRow = 10
    const rowPitch = 8 * unit
    const chars = STROKE_FONT_CHARS.replace(" ", "")
    const width = (perRow - 1) * GLYPH_ADVANCE * unit + 4 * unit
    const left = -width / 2
    const dots: Dot[] = []
    const warm = Theme.light("warm")
    for (let i = 0; i < chars.length; i++) {
      const glyph = getGlyph(chars[i])
      if (glyph === null) {
        print(`${TAG} ERROR: no glyph for "${chars[i]}"`)
        continue
      }
      const ox = left + (i % perRow) * GLYPH_ADVANCE * unit
      const oy = 6.6 - Math.floor(i / perRow) * rowPitch
      for (const p of sampleStrokes(glyph, GLYPH_DOT_SPACING)) {
        dots.push({x: ox + p.x * unit, y: oy + p.y * unit, color: warm})
      }
    }
    const sheetDots = dots.length

    const sample = layoutText("HELLO 2027")
    const sky = Theme.light("sky")
    const sampleLeft = -(sample.width * unit) / 2
    const helloEnd = 5 * GLYPH_ADVANCE
    for (const p of sampleStrokes(sample.strokes, GLYPH_DOT_SPACING)) {
      dots.push({x: sampleLeft + p.x * unit, y: -12.0 + p.y * unit, color: p.x < helloEnd ? sky : warm})
    }
    this.dotMesh(root, "GlyphDots", dots, 1.0)
    this.header(root, `Stroke font · 4 × 6 grid · ${sheetDots} dots`)
    print(`${TAG} glyph sheet: ${chars.length} glyphs, ${sheetDots} dots; sample "HELLO 2027": ${dots.length - sheetDots} dots`)
  }

  // -------------------------------------------------------------- measuring

  private logMeasurements(): void {
    const probeRoot = createChildSceneObjectWithParentLayer("MeasureProbes", this.getSceneObject())
    const probe = (str: string, role: Theme.TextRole, useTheme: boolean, sizeOverride?: number): Text => {
      const obj = createChildSceneObjectWithParentLayer(`Probe_${str}`, probeRoot)
      const t = obj.createComponent("Component.Text") as Text
      if (useTheme) {
        Theme.styleText(t, role, "text", 0)
      } else {
        t.textFill.color = Theme.color("text", 0)
      }
      if (sizeOverride !== undefined) {
        t.size = sizeOverride
      }
      t.text = str
      return t
    }
    const height = (t: Text): number => {
      const r = t.getBoundingBox()
      return r.top - r.bottom
    }
    const widthOf = (t: Text): number => {
      const r = t.getBoundingBox()
      return r.right - r.left
    }
    // getBoundingBox reports the line box (ascender to descender), not ink, so
    // the em is backed out from the font's line box and cap height derived from it.
    for (const role of ["title", "heading", "body", "label"] as Theme.TextRole[]) {
      const line = height(probe("H", role, true))
      const emCm = line / Theme.FONT_LINE_BOX_EM
      const cap = emCm * Theme.FONT_CAP_TO_EM
      print(
        `${TAG} ${role}: size ${Theme.textSize(role).toFixed(1)}, line box ${line.toFixed(3)} cm, em ${emCm.toFixed(3)} cm, cap ${cap.toFixed(3)} cm (target ${Theme.capCm(role)} cm)`,
      )
    }

    // Same first and last glyph, so ink overhang cancels and only advances differ.
    const mixed = widthOf(probe("0123456780", "label", true))
    const zeros = widthOf(probe("0000000000", "label", true))
    print(`${TAG} tabular check: "0123456780" ${mixed.toFixed(3)} cm vs "0000000000" ${zeros.toFixed(3)} cm`)

    const w = (weight: number): number => {
      const t = probe("SKYCUE 48.0 m", "title", true)
      t.weight = weight
      return widthOf(t)
    }
    print(`${TAG} weight axis: width at 400 ${w(400).toFixed(3)}, 500 ${w(500).toFixed(3)}, 600 ${w(600).toFixed(3)}, 700 ${w(700).toFixed(3)} cm`)

    const plain = probe("SKYCUE", "title", true)
    const unit = probe("SKYCUE", "title", true)
    unit.letterSpacing = 1
    const themed = probe("SKYCUE", "title", true)
    themed.letterSpacing = Theme.WORDMARK_LETTER_SPACING
    const emTitle = height(plain) / Theme.FONT_LINE_BOX_EM
    const perUnit = (widthOf(unit) - widthOf(plain)) / 5 / emTitle
    const achieved = (widthOf(themed) - widthOf(plain)) / 5 / emTitle
    print(
      `${TAG} letterSpacing 1 adds ${perUnit.toFixed(4)} em per gap; theme value ${Theme.WORDMARK_LETTER_SPACING} gives ${(achieved * 100).toFixed(1)} % (target ${(Typography.wordmarkTracking * 100).toFixed(0)} %)`,
    )

    const buttonProbe = probe("H", "label", false, BUTTON_TEXT_SIZE)
    print(`${TAG} button label (default font, Text.size ${BUTTON_TEXT_SIZE}): line box ${height(buttonProbe).toFixed(3)} cm, em ${(BUTTON_TEXT_SIZE / 43.886).toFixed(3)} cm`)
    probeRoot.destroy()
  }

  // ---------------------------------------------------------------- helpers

  private inputsReady(): boolean {
    const missing: string[] = []
    const check = (value: unknown, name: string): void => {
      if (value === null || value === undefined) {
        missing.push(name)
      }
    }
    check(this.paletteRoot, "paletteRoot")
    check(this.typeRoot, "typeRoot")
    check(this.iconsRoot, "iconsRoot")
    check(this.buttonsRoot, "buttonsRoot")
    check(this.pillsRoot, "pillsRoot")
    check(this.glyphsRoot, "glyphsRoot")
    check(this.uiFont, "uiFont")
    check(this.glowMaterial, "glowMaterial")
    check(this.wordmarkMaterial, "wordmarkMaterial")
    check(this.iconMaterial, "iconMaterial")
    check(this.iconPlay, "iconPlay")
    check(this.iconPause, "iconPause")
    check(this.iconRestart, "iconRestart")
    check(this.iconDroneDot, "iconDroneDot")
    check(this.iconShield, "iconShield")
    check(this.iconSparkle, "iconSparkle")
    check(this.iconSky, "iconSky")
    check(this.iconIdea, "iconIdea")
    check(this.iconLogos, "iconLogos")
    check(this.iconBack, "iconBack")
    if (missing.length > 0) {
      print(`${TAG} ERROR: missing inputs: ${missing.join(", ")}`)
      return false
    }
    return true
  }

  private header(root: SceneObject, title: string): Text {
    return this.text(root, "Header", title, "label", "textMuted", -PANEL.halfW, PANEL.headerY)
  }

  private text(
    parent: SceneObject,
    name: string,
    str: string,
    role: Theme.TextRole,
    token: TokenColorName,
    x: number,
    y: number,
    align: "left" | "center" = "left",
    opacity: number = 1,
    z: number = 0.1,
  ): Text {
    const obj = createChildSceneObjectWithParentLayer(name, parent)
    obj.getTransform().setLocalPosition(new vec3(x, y, z))
    const t = obj.createComponent("Component.Text") as Text
    Theme.styleText(t, role, token, opacity)
    t.text = str
    t.horizontalOverflow = HorizontalOverflow.Overflow
    t.verticalOverflow = VerticalOverflow.Overflow
    t.verticalAlignment = VerticalAlignment.Center
    if (align === "left") {
      t.horizontalAlignment = HorizontalAlignment.Left
      t.layoutRect = Rect.create(0, 38, -1, 1)
    } else {
      t.horizontalAlignment = HorizontalAlignment.Center
      t.layoutRect = Rect.create(-8, 8, -1, 1)
    }
    return t
  }

  private flexRow(root: SceneObject, name: string, x: number, y: number, height: number): FlexLayout {
    const obj = createChildSceneObjectWithParentLayer(name, root)
    obj.getTransform().setLocalPosition(new vec3(x, y, 0))
    const flex = obj.createComponent(FlexLayout.getTypeName()) as FlexLayout
    flex.direction = FlexDirection.Row
    flex.width = PANEL.halfW * 2
    flex.height = height
    flex.justifyContent = FlexJustify.SpaceBetween
    flex.alignItems = FlexAlign.Center
    return flex
  }

  /** One mesh of camera-facing glow quads with per-vertex token colors (additive). */
  private dotMesh(root: SceneObject, name: string, dots: Dot[], quadCm: number, z: number = 0): SceneObject {
    const obj = createChildSceneObjectWithParentLayer(name, root)
    obj.getTransform().setLocalPosition(new vec3(0, 0, z))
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
    dots.forEach((d, i) => {
      const c = d.color
      verts.push(d.x - h, d.y - h, 0, 0, 0, c.x, c.y, c.z, c.w)
      verts.push(d.x + h, d.y - h, 0, 1, 0, c.x, c.y, c.z, c.w)
      verts.push(d.x + h, d.y + h, 0, 1, 1, c.x, c.y, c.z, c.w)
      verts.push(d.x - h, d.y + h, 0, 0, 1, c.x, c.y, c.z, c.w)
      const b = i * 4
      indices.push(b, b + 1, b + 2, b, b + 2, b + 3)
    })
    builder.appendVerticesInterleaved(verts)
    builder.appendIndices(indices)
    builder.updateMesh()
    const visual = obj.createComponent("Component.RenderMeshVisual") as RenderMeshVisual
    visual.mesh = builder.getMesh()
    visual.mainMaterial = this.glowMaterial
    return obj
  }

  /** A textured quad whose material clone is tinted from a token. */
  private iconQuad(root: SceneObject, name: string, tex: Texture, token: TokenColorName, x: number, y: number, size: number): void {
    const obj = createChildSceneObjectWithParentLayer(name, root)
    obj.getTransform().setLocalPosition(new vec3(x, y, 0.05))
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
    const visual = obj.createComponent("Component.RenderMeshVisual") as RenderMeshVisual
    visual.mesh = builder.getMesh()
    const material = this.iconMaterial.clone()
    material.mainPass.baseTex = tex
    material.mainPass.baseColor = Theme.color(token)
    visual.mainMaterial = material
  }
}
