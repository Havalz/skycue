// ThemePreview: P0 dev test (spec v1, section 10).
//
// Shows the SKYCUE visual language in one place for Haval's visual approval:
// palette swatches as glowing dots, the type scale, UIKit button states, status
// pill variants, icons, and the stroke-font glyph sheet drawn as dots.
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

import {AllColors, Copy, Intensity, Layout, TokenColorName, Typography} from "../../_Prototype/Scripts/Core/Tokens"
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
    this.header(root, "Type · Rethink Sans · OFL")
    const left = -PANEL.halfW

    const wordmark = this.text(root, "Wordmark", "SKYCUE", "title", "text", left, 8.2, "left")
    Theme.styleWordmark(wordmark, this.wordmarkMaterial)
    const glowPass = this.wordmarkMaterial.mainPass as any
    print(
      `${TAG} wordmark material: ${wordmark.customMaterial ? wordmark.customMaterial.name : "null"}, passes ${this.wordmarkMaterial.getPassCount()}, glowColor ${glowPass.glowColor}, glowWidth ${glowPass.glowWidth}, glowStrength ${glowPass.glowStrength}`,
    )
    this.text(root, "WordmarkCaption", "Wordmark · SemiBold 600 · +8 % tracking · inner glow", "label", "textMuted", left, 6.3)

    this.text(root, "Title", "Opening", "title", "text", left, 3.8)
    this.text(root, "TitleCaption", `Title · ${Typography.titleCapDeg}° = ${Theme.capCm("title").toFixed(2)} cm cap at 70 cm · SemiBold 600`, "label", "textMuted", left, 2.0)

    this.text(root, "Body", "A warm rise to open the night", "body", "text", left, -0.4)
    this.text(root, "BodyCaption", `Body · ${Typography.bodyCapDeg}° = ${Theme.capCm("body").toFixed(2)} cm cap at 70 cm · Medium 500`, "label", "textMuted", left, -2.0)

    this.text(root, "Label", Copy.playing(2, 4, "Heart"), "label", "text", left, -4.3)
    this.text(root, "LabelCaption", `Label · ${Typography.labelCapDeg}° = ${Theme.capCm("label").toFixed(2)} cm cap at 70 cm · Medium 500`, "label", "textMuted", left, -5.8)

    this.text(root, "NumbersA", "00:11.1   48.0 m   1.5 m/s", "label", "text", left, -8.0)
    this.text(root, "NumbersB", "00:48.0   11.1 m   9.4 m/s", "label", "text", left, -9.5)
    this.text(root, "NumbersCaption", "Numbers · tabular figures, columns align", "label", "textMuted", left, -11.2)
  }

  // ------------------------------------------------------------------ icons

  private buildIcons(): void {
    const root = this.iconsRoot
    this.header(root, "Icons · tinted from tokens")
    const pitchX = 12.5
    const size = 3.2
    const packaged: Array<[Texture, string, TokenColorName]> = [
      [this.iconPlay, "play", "text"],
      [this.iconPause, "pause", "text"],
      [this.iconRestart, "restart", "text"],
    ]
    packaged.forEach(([tex, name, token], i) => {
      const x = (i - 1) * pitchX
      this.iconQuad(root, `Icon_${name}`, tex, token, x, 5.6, size)
      this.text(root, `IconName_${name}`, name, "label", "text", x, 2.7, "center")
      this.text(root, `IconSrc_${name}`, "Icons.lspkg", "label", "textMuted", x, 1.4, "center")
    })

    const custom: Array<[VectorComposite, string, TokenColorName]> = [
      [this.iconDroneDot, "drone dot", "warm"],
      [this.iconShield, "shield", "safe"],
      [this.iconSparkle, "sparkle · AI", "cue"],
    ]
    custom.forEach(([asset, name, token], i) => {
      const x = (i - 1) * pitchX
      const y = -5.4
      this.text(root, `IconName_${name}`, name, "label", "text", x, y - 2.9, "center")
      this.text(root, `IconSrc_${name}`, "SVG · vector", "label", "textMuted", x, y - 4.2, "center")
      Theme.renderVectorIcon(asset, 256)
        .then((tex) => {
          this.iconQuad(root, `Icon_${name}`, tex, token, x, y, size)
          print(`${TAG} vector icon "${name}" rendered 256 px, intrinsic ${asset.intrinsicSize}`)
        })
        .catch((e) => print(`${TAG} ERROR: vector icon "${name}" failed: ${e}`))
    })
  }

  // ---------------------------------------------------------------- buttons

  private buildButtons(): void {
    const root = this.buttonsRoot
    new CanvasController(root).ensure(new vec2(PANEL.halfW * 2, PANEL.halfH * 2))
    this.header(root, "Buttons · UIKit System 3.0, as-is")

    const width = 8.6
    const height = Layout.primaryButtonMinHeightCm + 0.2
    const states: Array<[string, StateName | null]> = [
      ["Default", null],
      ["Hover", StateName.hovered],
      ["Pressed", StateName.triggered],
      ["Disabled", StateName.inactive],
    ]

    const row = this.flexRow(root, "StateRow", 0, 4.0, height)
    const captions = this.flexRow(root, "CaptionRow", 0, 0.6, 1.4)
    states.forEach(([name, state]) => {
      const obj = createChildSceneObjectWithParentLayer(`Button_${name}`, row.getSceneObject())
      const item = obj.createComponent(FlexItem.getTypeName()) as FlexItem
      item.overrideWidth = width
      item.overrideHeight = height
      item.flexShrink = 0
      const button = obj.createComponent(Button.getTypeName()) as Button
      button.setVariant({theme: "System3", shape: "Rectangle", style: "Primary"})
      button.size = new vec3(width, height, 1)
      button.initialize()
      addContentToElement(obj, {text: "Compose", textSize: BUTTON_TEXT_SIZE})

      if (state === null) {
        // No press sound yet: spec section 3 requires an original tick made with build-sfx.
        button.onTriggerUp.add(() => this.onLivePress())
      } else if (state === StateName.inactive) {
        button.inactive = true
      } else {
        button.inputPaused = true
        this.frozen.push({button, state})
      }

      const cap = createChildSceneObjectWithParentLayer(`Caption_${name}`, captions.getSceneObject())
      const capItem = cap.createComponent(FlexItem.getTypeName()) as FlexItem
      capItem.overrideWidth = width
      capItem.overrideHeight = 1.4
      const capText = cap.createComponent("Component.Text") as Text
      Theme.styleText(capText, "label", "textMuted")
      capText.text = name
      capText.horizontalAlignment = HorizontalAlignment.Center
      capText.verticalAlignment = VerticalAlignment.Center
    })
    row.refreshChildren()
    captions.refreshChildren()
    this.applyFrozenStates()

    this.liveStatus = this.text(root, "LiveStatus", this.liveStatusText(), "label", "text", -PANEL.halfW, -3.8)
    this.text(root, "FrozenNote", "Hover and Pressed are frozen for review.", "label", "textMuted", -PANEL.halfW, -5.6)
    this.text(root, "TargetNote", `Primary buttons ≥ ${Layout.primaryButtonMinHeightCm} cm tall.`, "label", "textMuted", -PANEL.halfW, -7.2)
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
    this.header(root, "Status pills · copy from tokens")
    const variants: Array<[string, string, TokenColorName, string?]> = [
      ["Idle", Copy.idle(300), "cue"],
      ["Playing", Copy.playing(2, 4, "Heart"), "cue"],
      ["Composing", Copy.composing, "warn"],
      ["AI success", Copy.aiSuccess(6.2), "cue"],
      ["AI fallback", Copy.aiFallback, "warn"],
      ["Safe", Copy.safe(2.1, 1.5), "safe"],
      ["Density issue", Copy.tooDense(1.1, 1.5), "conflict", Copy.respace],
      ["Speed issue", Copy.tooFast(9.4, 5), "conflict", Copy.slowDown],
      ["Fixed", `${Copy.fixedHeadline} · ${Copy.respaced(1.6, 69, 300, 1.5)}`, "safe"],
    ]
    const pillW = 26
    const pillH = 2.0
    const left = -PANEL.halfW
    const pitch = 2.45
    const dots: Dot[] = []
    variants.forEach(([state, copy, token, fix], i) => {
      const y = 8.8 - i * pitch
      const pill = createChildSceneObjectWithParentLayer(`Pill_${state}`, root)
      pill.getTransform().setLocalPosition(new vec3(left + pillW / 2, y, 0))
      const rect = pill.createComponent(RoundedRectangle.getTypeName()) as RoundedRectangle
      // RoundedRectangle defaults to an opaque blend; the soft fill needs alpha.
      rect.blendMode = RoundedRectBlendMode.Normal
      rect.size = new vec2(pillW, pillH)
      rect.cornerRadius = pillH / 2
      rect.backgroundColor = Theme.color(token, Intensity.pillFill)
      rect.border = true
      rect.borderSize = 0.08
      rect.borderColor = Theme.color(token, 0.6)
      rect.initialize()
      dots.push({x: left + 1.3, y, color: Theme.light(token)})
      this.text(root, `PillText_${state}`, copy, "label", "text", left + 2.4, y, "left", 1, 0.1)
      const stateLabel = fix ? `${state} · ${fix}` : state
      this.text(root, `PillState_${state}`, stateLabel, "label", "textMuted", left + pillW + 1.0, y)
    })
    this.dotMesh(root, "PillDots", dots, 2.6, 0.05)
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
    for (const role of ["title", "body", "label"] as Theme.TextRole[]) {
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
      t.layoutRect = Rect.create(-6, 6, -1, 1)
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
