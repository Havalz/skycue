// ConsoleUI (spec v1, sections 3, 4 and 10, P2 and P3).
//
// The compact console: one fixed UIKit Frame, 21 x 9.5 cm (grown from 18 x 8
// after P2 so the text can be sized by visual angle), with a 1 cm margin (the
// spec's padding), so the content area is 19 x 7.5 cm. It sits in the zone
// verified in P1b: top edge 4 cm in front of the venue's near edge and 3 cm
// below the venue plane, tilted to face the start viewpoint. It never covers
// the venue, pad, stage or audience arc (FitCheck re-run for 21 x 9.5 in P3).
//
//   StatusRow   scene label, or a safety verdict for 3 s          (1.75 cm)
//   ControlRow  [play/pause] [restart] ScrubColumn                 (3.0 cm)
//                                       slider with a distinct knob
//                                       elapsed / total, right
//   PresetRow   [Opening] [Celebration]                            (2.0 cm)
//
// All text is the label role (0.68 deg cap height) at the console's real
// distance from the start pose, so it reads the same wherever the console is.
//
// Five interactive targets (limit 6; the safety card adds the sixth). Play
// and restart are 3 x 3 cm. Controls use UIKit System 3.0 as-is; media icons
// are Icons.lspkg glyphs. System 3.0 hides the slider knob, so the console
// gives it its own knob: a round token-colored RoundedRectangleVisual.
// Every press plays the UI tick (on trigger down) and its action changes the
// status on trigger up. The scrub slider pauses while dragged (isDragging)
// and resumes on release if the show was playing; trigger end outside and
// cancel end a drag the same way. During playback the console dims to 50 %
// after 4 s without hover, and comes back on hover.
//
// Hosts are authored in the scene (Console > Panel, Content > rows > controls)
// and found by name; UIKit components are attached at runtime.

import {Button} from "UIKit.lspkg/Scripts/Components/Button/Button"
import {type ElementContent} from "UIKit.lspkg/Scripts/Components/Content/ElementContent"
import {addContentToElement} from "UIKit.lspkg/Scripts/Components/Content/ElementContentFactory"
import {type Frame} from "UIKit.lspkg/Scripts/Components/Frame/Frame"
import {type FlexItem} from "UIKit.lspkg/Scripts/Components/Layout2D/Flex/FlexItem"
import {Slider} from "UIKit.lspkg/Scripts/Components/Slider/Slider"
import {ToggleGroup} from "UIKit.lspkg/Scripts/Components/Toggle/ToggleGroup"
import {CanvasController} from "UIKit.lspkg/Scripts/Utility/CanvasController"
import {createChildSceneObjectWithParentLayer} from "UIKit.lspkg/Scripts/Utility/SceneUtilities"
import {VisibilityGroup} from "UIKit.lspkg/Scripts/Utility/VisibilityGroup"
import {
  RoundedRectangleVisual,
  type RoundedRectangleVisualParameters,
} from "UIKit.lspkg/Scripts/Visuals/RoundedRectangle/RoundedRectangleVisual"

import {PRESETS, type PresetId} from "../Core/Presets"
import {Copy, Intensity, Layout, type TokenColorName, smoothstep} from "../Core/Tokens"
import {Venue, toCm} from "../Core/Venue"
import {AudioCues} from "./AudioCues"
import {ShowPlayer} from "./ShowPlayer"
import * as Theme from "./SkycueTheme"
import {START_VIEWPOINT_LOCAL} from "./StagePlacement"
import {FlexAlign, FlexDirection, FlexJustify, brandLabel, findChild, fixedFrame, flex, item} from "./UiLayout"

const TAG = "[ConsoleUI]"

/** Console zone (spec sections 3 and 4, verified in P1b, resized in P3), cm. */
export const CONSOLE_ZONE = {
  widthCm: Layout.consoleWidthCm,
  heightCm: Layout.consoleHeightCm,
  /** Horizontal distance from the venue's near edge to the console's top edge, toward the user. */
  frontCm: 4,
  /** Depth of the top edge below the venue plane. */
  dropCm: 3,
  /** Frame margin = the spec's 1 cm padding around the content. */
  marginCm: Layout.paddingCm,
} as const

/** Row heights and gap inside the 19 x 7.5 cm content area, cm (0.5 cm grid, except the gap). */
const ROWS = {status: 1.75, controls: 3.0, presets: 2.0, gap: 0.375}
const CONTENT_W = CONSOLE_ZONE.widthCm - 2 * CONSOLE_ZONE.marginCm
const CONTENT_H = CONSOLE_ZONE.heightCm - 2 * CONSOLE_ZONE.marginCm
const PRIMARY = Layout.primaryButtonMinHeightCm
const COLUMN_GAP = 0.5
/** Scrub column: the slider on top, elapsed / total under it. */
const SCRUB = {w: CONTENT_W - 2 * PRIMARY - 2 * COLUMN_GAP, slider: 1.5, time: 1.5, trackH: 1.0, knob: 1.5}
/**
 * Chips sized to their labels in Rethink Sans at the label size (measured:
 * "Opening" 6.31 cm, "Celebration" 8.75 cm) plus UIKit's 0.8 cm padding per
 * side, on the 0.5 cm grid, filling the 19 cm row with the 0.5 cm gap.
 */
const CHIP = {h: ROWS.presets, w: {opening: 8.0, celebration: 10.5} as Record<PresetId, number>}
const ICON_CM = 1.5
/** Content sits in front of the Frame plate so they never z-fight. */
const CONTENT_Z_LIFT = 0.6

@component
export class ConsoleUI extends BaseScriptComponent {
  @input player: ShowPlayer
  @input audio: AudioCues

  @input
  @hint("Assets/_Prototype/Fonts/RethinkSans-Variable.ttf")
  font: Font

  @input
  @hint("Icons.lspkg play")
  iconPlay: Texture
  @input
  @hint("Icons.lspkg pause")
  iconPause: Texture
  @input
  @hint("Icons.lspkg reset, used as restart")
  iconRestart: Texture

  private frame: Frame | null = null
  private sceneLabel: Text | null = null
  private timeLabel: Text | null = null
  private playButton: Button | null = null
  private playContent: ElementContent | null = null
  private slider: Slider | null = null
  private readonly chips = new Map<PresetId, Button>()

  private syncingSlider = false
  private scrubbing = false
  private wasPlayingBeforeScrub = false
  private shownPlaying: boolean | null = null

  private eyeDistanceCm = 96
  private status: {text: string; token: TokenColorName; until: number} | null = null
  private shownToken: TokenColorName = "text"

  private hoverCount = 0
  private lastActivity = 0
  private fade: VisibilityGroup | null = null
  private opacity = 1
  private fadeFrom = 1
  private fadeTo = 1
  private fadeStart = 0
  private presses = 0

  onAwake(): void {
    this.createEvent("OnStartEvent").bind(() => this.start())
    this.createEvent("UpdateEvent").bind(() => this.update())
  }

  /** Total presses handled (tests read this). */
  get pressCount(): number {
    return this.presses
  }

  /** Current console opacity, 1 or dimmed (tests read this). */
  get opacityNow(): number {
    return this.opacity
  }

  /** True while the scrub slider is being dragged (tests read this). */
  get isScrubbing(): boolean {
    return this.scrubbing
  }

  /** Distance from the start viewpoint to the console center, cm (text is sized for it). */
  get viewDistanceCm(): number {
    return this.eyeDistanceCm
  }

  /** The status row text as shown (tests read this). */
  get statusText(): string {
    return this.sceneLabel ? this.sceneLabel.text : ""
  }

  /** Shows a safety verdict on the status row for the status hold time. */
  flashStatus(text: string, token: TokenColorName): void {
    this.status = {text, token, until: getTime() + Theme.MotionS.statusHold}
    this.refresh()
  }

  /** Presses and hovers on other console parts (the safety card) count as console activity. */
  noteHover(on: boolean): void {
    this.hover(on)
  }

  notePress(): void {
    this.presses++
    this.activity()
  }

  // ------------------------------------------------------------ build

  private start(): void {
    if (!this.player || !this.audio || !this.font || !this.iconPlay || !this.iconPause || !this.iconRestart) {
      print(`${TAG} ERROR: an input is not wired (player, audio, font, icons)`)
      return
    }
    const host = this.getSceneObject()
    const panel = findChild(host, "Panel")
    const content = findChild(host, "Content")
    const statusRow = findChild(host, "StatusRow")
    const controlRow = findChild(host, "ControlRow")
    const presetRow = findChild(host, "PresetRow")
    const names = ["SceneLabel", "ScrubColumn", "Scrub", "TimeLabel", "PlayPause", "Restart", "ChipOpening", "ChipCelebration"]
    const nodes = names.map((n) => findChild(host, n))
    if (!panel || !content || !statusRow || !controlRow || !presetRow || nodes.some((n) => n === null)) {
      print(`${TAG} ERROR: console hosts missing in the scene (Panel, Content, rows, ScrubColumn, controls)`)
      return
    }
    const [sceneLabelObj, scrubColumnObj, scrubObj, timeLabelObj, playObj, restartObj, chipOpeningObj, chipCelebrationObj] =
      nodes as SceneObject[]

    Theme.useFont(this.font)
    this.place(host)
    new CanvasController(host).ensure(new vec2(CONSOLE_ZONE.widthCm, CONSOLE_ZONE.heightCm))
    this.frame = fixedFrame(panel, CONTENT_W, CONTENT_H, CONSOLE_ZONE.marginCm, (on) => this.hover(on), () =>
      print(`${TAG} frame ready: inner ${CONTENT_W} x ${CONTENT_H} cm, margin ${CONSOLE_ZONE.marginCm} cm`),
    )
    content.getTransform().setLocalPosition(new vec3(0, 0, CONTENT_Z_LIFT))

    // Column of three rows filling the 19 x 7.5 cm content area.
    const column = flex(content, FlexDirection.Column, CONTENT_W, CONTENT_H, 0)
    column.alignItems = FlexAlign.Stretch
    column.rowGap = ROWS.gap
    const statusFlex = flex(statusRow, FlexDirection.Row, CONTENT_W, ROWS.status, 0)
    const controlFlex = flex(controlRow, FlexDirection.Row, CONTENT_W, ROWS.controls, COLUMN_GAP)
    const presetFlex = flex(presetRow, FlexDirection.Row, CONTENT_W, ROWS.presets, COLUMN_GAP)
    column.addItems([item(statusRow, -1, ROWS.status), item(controlRow, -1, ROWS.controls), item(presetRow, -1, ROWS.presets)])

    // Status row: the scene label, full width (the safety verdicts need about 18.9 cm).
    this.sceneLabel = this.text(sceneLabelObj, "text", CONTENT_W, ROWS.status, HorizontalAlignment.Left)
    statusFlex.addItems([item(sceneLabelObj, CONTENT_W, ROWS.status)])

    // Control row: play/pause, restart, and the scrub column (slider over elapsed / total).
    const play = this.iconButton(playObj, this.iconPlay, "Primary")
    this.playButton = play.button
    this.playContent = play.content
    play.button.onTriggerUp.add(() => this.press("play/pause", () => this.player.togglePlay()))
    const restart = this.iconButton(restartObj, this.iconRestart, "Secondary")
    restart.button.onTriggerUp.add(() => this.press("restart", () => this.player.restart()))
    const scrubFlex = flex(scrubColumnObj, FlexDirection.Column, SCRUB.w, ROWS.controls, 0)
    scrubFlex.alignItems = FlexAlign.Stretch
    scrubFlex.justifyContent = FlexJustify.Center
    this.slider = this.buildSlider(scrubObj, SCRUB.w)
    this.timeLabel = this.text(timeLabelObj, "textMuted", SCRUB.w, SCRUB.time, HorizontalAlignment.Right)
    scrubFlex.addItems([item(scrubObj, SCRUB.w, SCRUB.slider), item(timeLabelObj, SCRUB.w, SCRUB.time)])
    controlFlex.addItems([item(playObj, PRIMARY, PRIMARY), item(restartObj, PRIMARY, PRIMARY), item(scrubColumnObj, SCRUB.w, ROWS.controls)])

    // Preset row: two exclusive chips.
    const group = presetRow.createComponent(ToggleGroup.getTypeName()) as ToggleGroup
    const chipSpecs: Array<[PresetId, SceneObject]> = [
      ["opening", chipOpeningObj],
      ["celebration", chipCelebrationObj],
    ]
    const chipItems: FlexItem[] = []
    for (const [id, obj] of chipSpecs) {
      const chip = this.chip(obj, PRESETS[id].title, CHIP.w[id], id === this.player.presetId)
      group.registerToggleable(chip, id)
      chip.onTriggerUp.add(() => this.press(`preset ${id}`, () => this.player.load(id, true)))
      this.chips.set(id, chip)
      chipItems.push(item(obj, CHIP.w[id], CHIP.h))
    }
    presetFlex.addItems(chipItems)

    this.player.onChange(() => this.refresh())
    this.player.onShowStart(() => this.audio.playSwell())
    this.player.onLoad((report) => {
      if (report.issues.length === 0) {
        this.flashStatus(Copy.safe(report.closestPassM), "safe")
      } else {
        this.status = null
      }
    })
    this.player.onFix((fix) => {
      if (fix.report.issues.length === 0) {
        this.flashStatus(Copy.resolved(fix.report.closestPassM), "safe")
      }
    })
    // The first show loaded before this subscription: show its verdict now.
    const first = this.player.safety
    if (first && first.issues.length === 0) {
      this.flashStatus(Copy.safe(first.closestPassM), "safe")
    }
    this.lastActivity = getTime()
    this.refresh()
    print(
      `${TAG} built: frame ${CONSOLE_ZONE.widthCm} x ${CONSOLE_ZONE.heightCm} cm, content ${CONTENT_W} x ${CONTENT_H} cm, ` +
        `5 targets (play ${PRIMARY} cm, restart ${PRIMARY} cm, slider ${SCRUB.w} cm with a ${SCRUB.knob} cm knob, ` +
        `chips ${CHIP.w.opening} and ${CHIP.w.celebration} x ${CHIP.h} cm); label cap ${Theme.capCm("label", this.eyeDistanceCm).toFixed(3)} cm ` +
        `(${Theme.capDeg("label")} deg at ${this.eyeDistanceCm.toFixed(1)} cm), text size ${Theme.textSize("label", this.eyeDistanceCm).toFixed(1)}`,
    )
  }

  /** Console zone from spec section 4: top edge in front of the near edge, below the plane, facing the eye. */
  private place(host: SceneObject): void {
    const top = new vec3(0, -CONSOLE_ZONE.dropCm, toCm(Venue.depthM / 2) + CONSOLE_ZONE.frontCm)
    const eye = new vec3(START_VIEWPOINT_LOCAL.x, START_VIEWPOINT_LOCAL.y, START_VIEWPOINT_LOCAL.z)
    const tilt = Math.atan2(eye.y - top.y, eye.z - top.z)
    const down = new vec3(0, -Math.cos(tilt), Math.sin(tilt))
    const center = top.add(down.uniformScale(CONSOLE_ZONE.heightCm / 2))
    const t = host.getTransform()
    t.setLocalPosition(center)
    t.setLocalRotation(quat.angleAxis(-tilt, vec3.right()))
    this.eyeDistanceCm = eye.sub(center).length
    print(
      `${TAG} placed: center (${center.x.toFixed(2)}, ${center.y.toFixed(2)}, ${center.z.toFixed(2)}) cm in StageRoot, ` +
        `tilt ${((tilt * 180) / Math.PI).toFixed(1)} deg toward the start viewpoint, ${this.eyeDistanceCm.toFixed(1)} cm from it`,
    )
  }

  private text(obj: SceneObject, token: "text" | "textMuted", width: number, height: number, align: HorizontalAlignment): Text {
    const t = obj.createComponent("Component.Text") as Text
    Theme.styleTextAt(t, "label", token, this.eyeDistanceCm)
    t.horizontalAlignment = align
    t.verticalAlignment = VerticalAlignment.Center
    t.horizontalOverflow = HorizontalOverflow.Shrink
    t.verticalOverflow = VerticalOverflow.Overflow
    t.layoutRect = Rect.create(-width / 2, width / 2, -height / 2, height / 2)
    return t
  }

  private iconButton(obj: SceneObject, icon: Texture, style: "Primary" | "Secondary"): {button: Button; content: ElementContent} {
    const button = obj.createComponent(Button.getTypeName()) as Button
    button.setVariant({theme: "System3", shape: "Round", style})
    button.size = new vec3(PRIMARY, PRIMARY, 1)
    button.initialize()
    const content = addContentToElement(obj, {leadingIcon: icon})
    content.leadingIconSize = ICON_CM
    this.wireFeedback(button)
    return {button, content}
  }

  private chip(obj: SceneObject, label: string, width: number, on: boolean): Button {
    const button = obj.createComponent(Button.getTypeName()) as Button
    button.setVariant({theme: "System3", shape: "Capsule", style: "Secondary"})
    button.setIsToggleable(true)
    button.size = new vec3(width, CHIP.h, 1)
    button.initialize()
    brandLabel(this, obj, label, Theme.textSize("label", this.eyeDistanceCm), this.font, Theme.fontWeight("label"))
    if (on) {
      button.toggle(true)
    }
    this.wireFeedback(button)
    return button
  }

  private buildSlider(obj: SceneObject, width: number): Slider {
    const slider = obj.createComponent(Slider.getTypeName()) as Slider
    slider.size = new vec3(width, SCRUB.trackH, 1)
    slider.customKnobSize = true
    slider.knobSize = new vec2(SCRUB.knob, SCRUB.knob)
    slider.initialize()
    this.giveKnob(obj, slider)
    slider.knobCornerRadiusOverride = SCRUB.knob / 2
    slider.onTriggerDown.add(() => this.tick())
    slider.onHoverEnter.add(() => this.hover(true))
    slider.onHoverExit.add(() => this.hover(false))
    slider.onKnobMoved.add((v: number) => {
      if (!slider.isDragging) {
        return
      }
      if (!this.scrubbing) {
        this.scrubbing = true
        this.wasPlayingBeforeScrub = this.player.isPlaying
        this.player.pause()
        print(`${TAG} scrub start (was ${this.wasPlayingBeforeScrub ? "playing" : "paused"})`)
      }
      this.player.seek(v * this.player.duration)
    })
    slider.onValueChange.add((v: number) => {
      // Taps and release commits; our own per-frame sync is ignored.
      if (this.syncingSlider || slider.isDragging) {
        return
      }
      this.player.seek(v * this.player.duration)
    })
    const end = (how: string) => () => this.endScrub(how)
    slider.onTriggerUp.add(end("release"))
    slider.onTriggerEndOutside.add(end("release outside"))
    slider.onTriggerCanceled.add(end("cancel"))
    return slider
  }

  /**
   * System 3.0 hides the slider knob (SliderKnob.knobVisible = false). The
   * scrub slider needs a distinct one (spec section 3): a round knob in the
   * `text` token with a `cue` ring on hover and press.
   */
  private giveKnob(obj: SceneObject, slider: Slider): void {
    const knobObject = createChildSceneObjectWithParentLayer("ScrubKnob", obj)
    const solid = Theme.color("text")
    const ring = Theme.color("cue")
    const style: Partial<RoundedRectangleVisualParameters> = {
      default: {baseType: "Color", baseColor: solid, hasBorder: false},
      hovered: {baseType: "Color", baseColor: solid, hasBorder: true, borderColor: ring, borderSize: 0.15},
      triggered: {baseType: "Color", baseColor: solid, hasBorder: true, borderColor: ring, borderSize: 0.2},
    }
    const visual = new RoundedRectangleVisual({sceneObject: knobObject, style})
    slider.knobVisual = visual
  }

  private endScrub(how: string): void {
    this.presses++
    this.activity()
    if (!this.scrubbing) {
      return
    }
    this.scrubbing = false
    // Released at the very end: the show is finished, so stay there. play()
    // would otherwise treat it as a replay and jump back to 0:00.
    const resume = this.wasPlayingBeforeScrub && this.player.time < this.player.duration
    print(`${TAG} scrub end by ${how} at ${this.player.clock}${resume ? ", resuming" : ""}`)
    if (resume) {
      this.player.play()
    }
  }

  private wireFeedback(button: Button): void {
    button.onTriggerDown.add(() => this.tick())
    button.onHoverEnter.add(() => this.hover(true))
    button.onHoverExit.add(() => this.hover(false))
  }

  // ------------------------------------------------------------ behavior

  private tick(): void {
    this.audio.playTick()
    this.activity()
  }

  private press(name: string, action: () => void): void {
    this.presses++
    this.activity()
    action()
    print(`${TAG} press ${name} -> "${this.statusText}" ${this.player.clock}${this.player.isPlaying ? " playing" : " paused"}`)
  }

  private hover(on: boolean): void {
    this.hoverCount = Math.max(0, this.hoverCount + (on ? 1 : -1))
    this.activity()
  }

  private activity(): void {
    this.lastActivity = getTime()
  }

  /** Status, icon and slider, right after any player change (well within 100 ms). */
  private refresh(): void {
    const p = this.player
    if (this.status && getTime() >= this.status.until) {
      this.status = null
    }
    const text = this.status ? this.status.text : p.label
    const token: TokenColorName = this.status ? this.status.token : "text"
    if (this.sceneLabel) {
      if (this.sceneLabel.text !== text) {
        this.sceneLabel.text = text
      }
      if (this.shownToken !== token) {
        this.shownToken = token
        this.sceneLabel.textFill.color = Theme.color(token)
        // The fade group replays the colors it captured; rebaseline after a tint change.
        this.fade?.refresh()
      }
    }
    const clock = p.clock
    if (this.timeLabel && this.timeLabel.text !== clock) {
      this.timeLabel.text = clock
    }
    if (this.playContent && this.shownPlaying !== p.isPlaying) {
      this.shownPlaying = p.isPlaying
      this.playContent.leadingIcon = p.isPlaying ? this.iconPause : this.iconPlay
    }
    // Mirror the player: `isOn` is a silent set. `toggle()` is explicit, and the
    // group (all-off not allowed) would turn the last chip back on while a dev
    // show that has no chip is loaded.
    for (const [id, chip] of this.chips) {
      const on = id === p.presetId
      if (chip.isOn !== on) {
        chip.isOn = on
      }
    }
    if (this.slider && !this.scrubbing && p.duration > 0) {
      const v = Math.min(1, Math.max(0, p.time / p.duration))
      if (Math.abs(v - this.slider.currentValue) > 1e-4) {
        this.syncingSlider = true
        this.slider.updateCurrentValue(v)
        this.syncingSlider = false
      }
    }
  }

  private update(): void {
    if (!this.slider) {
      return
    }
    this.refresh()
    this.updateDim()
  }

  /** Auto-dim (spec section 3): 50 % after 4 s without hover during playback, back on hover. */
  private updateDim(): void {
    const now = getTime()
    const idle = now - this.lastActivity >= Theme.MotionS.consoleDimDelay
    const target = this.player.isPlaying && this.hoverCount === 0 && idle ? Intensity.consoleDimmed : 1
    if (target !== this.fadeTo) {
      this.fadeFrom = this.opacity
      this.fadeTo = target
      this.fadeStart = now
      print(`${TAG} ${target < 1 ? "dim" : "undim"}`)
    }
    if (this.opacity === this.fadeTo) {
      return
    }
    if (!this.fade) {
      this.fade = new VisibilityGroup(this.getSceneObject())
    }
    const k = smoothstep((now - this.fadeStart) / Theme.MotionS.uiFade)
    this.opacity = k >= 1 ? this.fadeTo : this.fadeFrom + (this.fadeTo - this.fadeFrom) * k
    this.fade.opacity = this.opacity
  }
}
