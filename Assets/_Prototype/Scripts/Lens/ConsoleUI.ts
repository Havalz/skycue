// ConsoleUI (spec v1, sections 3, 4 and 10, P2).
//
// The compact console: one fixed UIKit Frame, 18 x 8 cm, with a 1 cm margin
// (the spec's padding), so the content area is 16 x 6 cm. It sits in the zone
// verified in P1b: top edge 4 cm in front of the venue's near edge and 3 cm
// below the venue plane, tilted to face the start viewpoint. It never covers
// the venue, pad, stage or audience arc.
//
//   StatusRow   scene label ........................ time      (1.0 cm)
//   ControlRow  [play/pause] [restart] [scrub slider ......]  (3.0 cm)
//   PresetRow   [Opening] [Celebration]                        (1.5 cm)
//
// Five interactive targets (limit 6); play/pause and restart are 3 x 3 cm.
// Controls use UIKit System 3.0 as-is; media icons are Icons.lspkg glyphs.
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
import {Frame} from "UIKit.lspkg/Scripts/Components/Frame/Frame"
import {FlexItem} from "UIKit.lspkg/Scripts/Components/Layout2D/Flex/FlexItem"
import {FlexLayout} from "UIKit.lspkg/Scripts/Components/Layout2D/Flex/FlexLayout"
import {FlexAlign, FlexDirection, FlexJustify} from "UIKit.lspkg/Scripts/Components/Layout2D/Flex/FlexTypes"
import {Slider} from "UIKit.lspkg/Scripts/Components/Slider/Slider"
import {ToggleGroup} from "UIKit.lspkg/Scripts/Components/Toggle/ToggleGroup"
import {CanvasController} from "UIKit.lspkg/Scripts/Utility/CanvasController"
import {VisibilityGroup} from "UIKit.lspkg/Scripts/Utility/VisibilityGroup"
import {InteractableManipulation} from "InteractionKit.lspkg/Components/Interaction/InteractableManipulation/InteractableManipulation"

import {PRESETS, type PresetId} from "../Core/Presets"
import {Intensity, Layout, smoothstep} from "../Core/Tokens"
import {Venue, toCm} from "../Core/Venue"
import {AudioCues} from "./AudioCues"
import {ShowPlayer} from "./ShowPlayer"
import * as Theme from "./SkycueTheme"
import {START_VIEWPOINT_LOCAL} from "./StagePlacement"

const TAG = "[ConsoleUI]"

/** Console zone (spec section 4, verified in P1b), cm. */
export const CONSOLE_ZONE = {
  widthCm: 18,
  heightCm: 8,
  /** Horizontal distance from the venue's near edge to the console's top edge, toward the user. */
  frontCm: 4,
  /** Depth of the top edge below the venue plane. */
  dropCm: 3,
  /** Frame margin = the spec's 1 cm padding around the content. */
  marginCm: 1,
} as const

/** Row heights and gaps inside the 16 x 6 cm content area, cm. */
const ROWS = {status: 1.0, controls: 3.0, presets: 1.5, gap: 0.25}
const CONTENT_W = CONSOLE_ZONE.widthCm - 2 * CONSOLE_ZONE.marginCm
const CONTENT_H = CONSOLE_ZONE.heightCm - 2 * CONSOLE_ZONE.marginCm
const PRIMARY = Layout.primaryButtonMinHeightCm
const COLUMN_GAP = 0.5
const TIME_W = 4
/** Two equal chips fill the 16 cm row; at 6 cm "Opening" was cut to "Openin" (P2 capture). */
const CHIP = {h: 1.5, opening: (CONTENT_W - COLUMN_GAP) / 2, celebration: (CONTENT_W - COLUMN_GAP) / 2}
/** UIKit label size giving about 0.83 cm cap height (measured in P0). */
const CHIP_TEXT_SIZE = 52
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
    const names = ["SceneLabel", "TimeLabel", "PlayPause", "Restart", "Scrub", "ChipOpening", "ChipCelebration"]
    const nodes = names.map((n) => findChild(host, n))
    if (!panel || !content || !statusRow || !controlRow || !presetRow || nodes.some((n) => n === null)) {
      print(`${TAG} ERROR: console hosts missing in the scene (Panel, Content, rows, controls)`)
      return
    }
    const [sceneLabelObj, timeLabelObj, playObj, restartObj, scrubObj, chipOpeningObj, chipCelebrationObj] =
      nodes as SceneObject[]

    Theme.useFont(this.font)
    this.place(host)
    new CanvasController(host).ensure(new vec2(CONSOLE_ZONE.widthCm, CONSOLE_ZONE.heightCm))
    this.buildFrame(panel)
    content.getTransform().setLocalPosition(new vec3(0, 0, CONTENT_Z_LIFT))

    // Column of three rows filling the 16 x 6 cm content area.
    const column = flex(content, FlexDirection.Column, CONTENT_W, CONTENT_H, 0)
    column.alignItems = FlexAlign.Stretch
    column.rowGap = ROWS.gap
    const statusFlex = flex(statusRow, FlexDirection.Row, CONTENT_W, ROWS.status, COLUMN_GAP)
    statusFlex.justifyContent = FlexJustify.SpaceBetween
    const controlFlex = flex(controlRow, FlexDirection.Row, CONTENT_W, ROWS.controls, COLUMN_GAP)
    const presetFlex = flex(presetRow, FlexDirection.Row, CONTENT_W, ROWS.presets, COLUMN_GAP)
    column.addItems([item(statusRow, -1, ROWS.status), item(controlRow, -1, ROWS.controls), item(presetRow, -1, ROWS.presets)])

    // Status row: scene label (left) and time (right), tabular digits.
    const labelW = CONTENT_W - TIME_W - COLUMN_GAP
    this.sceneLabel = this.text(sceneLabelObj, "text", labelW, HorizontalAlignment.Left)
    this.timeLabel = this.text(timeLabelObj, "textMuted", TIME_W, HorizontalAlignment.Right)
    statusFlex.addItems([item(sceneLabelObj, labelW, ROWS.status), item(timeLabelObj, TIME_W, ROWS.status)])

    // Control row: play/pause, restart, scrub.
    const play = this.iconButton(playObj, this.iconPlay, "Primary")
    this.playButton = play.button
    this.playContent = play.content
    play.button.onTriggerUp.add(() => this.press("play/pause", () => this.player.togglePlay()))
    const restart = this.iconButton(restartObj, this.iconRestart, "Secondary")
    restart.button.onTriggerUp.add(() => this.press("restart", () => this.player.restart()))
    const sliderW = CONTENT_W - 2 * PRIMARY - 2 * COLUMN_GAP
    this.slider = this.buildSlider(scrubObj, sliderW)
    controlFlex.addItems([item(playObj, PRIMARY, PRIMARY), item(restartObj, PRIMARY, PRIMARY), item(scrubObj, sliderW, ROWS.controls)])

    // Preset row: two exclusive chips.
    const group = presetRow.createComponent(ToggleGroup.getTypeName()) as ToggleGroup
    const chipSpecs: Array<[PresetId, SceneObject, number]> = [
      ["opening", chipOpeningObj, CHIP.opening],
      ["celebration", chipCelebrationObj, CHIP.celebration],
    ]
    const chipItems: FlexItem[] = []
    for (const [id, obj, w] of chipSpecs) {
      const chip = this.chip(obj, PRESETS[id].title, w, id === this.player.presetId)
      group.registerToggleable(chip, id)
      chip.onTriggerUp.add(() => this.press(`preset ${id}`, () => this.player.load(id, true)))
      this.chips.set(id, chip)
      chipItems.push(item(obj, w, CHIP.h))
    }
    presetFlex.addItems(chipItems)

    this.player.onChange(() => this.refresh())
    this.lastActivity = getTime()
    this.refresh()
    print(
      `${TAG} built: frame ${CONSOLE_ZONE.widthCm} x ${CONSOLE_ZONE.heightCm} cm, content ${CONTENT_W} x ${CONTENT_H} cm, ` +
        `5 targets (play ${PRIMARY} cm, restart ${PRIMARY} cm, slider ${sliderW} cm, chips ${CHIP.opening}/${CHIP.celebration} x ${CHIP.h} cm)`,
    )
  }

  /** Console zone from spec section 4: top edge in front of the near edge, below the plane, facing the eye. */
  private place(host: SceneObject): void {
    const top = new vec3(0, -CONSOLE_ZONE.dropCm, toCm(Venue.depthM / 2) + CONSOLE_ZONE.frontCm)
    const tilt = Math.atan2(START_VIEWPOINT_LOCAL.y - top.y, START_VIEWPOINT_LOCAL.z - top.z)
    const down = new vec3(0, -Math.cos(tilt), Math.sin(tilt))
    const center = top.add(down.uniformScale(CONSOLE_ZONE.heightCm / 2))
    const t = host.getTransform()
    t.setLocalPosition(center)
    t.setLocalRotation(quat.angleAxis(-tilt, vec3.right()))
    print(
      `${TAG} placed: center (${center.x.toFixed(2)}, ${center.y.toFixed(2)}, ${center.z.toFixed(2)}) cm in StageRoot, ` +
        `tilt ${((tilt * 180) / Math.PI).toFixed(1)} deg toward the start viewpoint`,
    )
  }

  /** A fixed (not movable, not scalable) Frame: 16 x 6 cm content plus a 1 cm margin. */
  private buildFrame(panel: SceneObject): void {
    const frame = panel.createComponent(Frame.getTypeName()) as Frame
    frame.autoShowHide = false
    frame.autoScaleContent = false
    frame.allowScaling = false
    frame.allowTranslation = false
    frame.onInitialized.add(() => {
      frame.innerSize = new vec2(CONTENT_W, CONTENT_H)
      frame.margin = CONSOLE_ZONE.marginCm
      frame.hasShadow = false
      frame.showCloseButton = false
      frame.showFollowButton = false
      const manip = panel.getComponent(InteractableManipulation.getTypeName()) as InteractableManipulation | null
      if (manip && !isNull(manip)) {
        manip.setCanTranslate(false)
        manip.setCanRotate(false)
        manip.setCanScale(false)
        manip.enabled = false
      }
      const plane = frame.interactionPlane
      if (plane && !isNull(plane)) {
        plane.enabled = false
      }
      for (let i = panel.getChildrenCount() - 1; i >= 0; i--) {
        const child = panel.getChild(i)
        if (!isNull(child) && child.name === "InteractionPlaneColliderRoot") {
          child.enabled = false
        }
      }
      frame.onHoverEnterInnerInteractable.add(() => this.hover(true))
      frame.onHoverExitInnerInteractable.add(() => this.hover(false))
      print(`${TAG} frame ready: inner ${CONTENT_W} x ${CONTENT_H} cm, margin ${frame.margin} cm`)
    })
    this.frame = frame
  }

  private text(obj: SceneObject, token: "text" | "textMuted", width: number, align: HorizontalAlignment): Text {
    const t = obj.createComponent("Component.Text") as Text
    Theme.styleText(t, "label", token)
    t.horizontalAlignment = align
    t.verticalAlignment = VerticalAlignment.Center
    t.horizontalOverflow = HorizontalOverflow.Shrink
    t.verticalOverflow = VerticalOverflow.Overflow
    t.layoutRect = Rect.create(-width / 2, width / 2, -ROWS.status / 2, ROWS.status / 2)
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
    addContentToElement(obj, {text: label, textSize: CHIP_TEXT_SIZE})
    if (on) {
      button.toggle(true)
    }
    this.wireFeedback(button)
    return button
  }

  private buildSlider(obj: SceneObject, width: number): Slider {
    const slider = obj.createComponent(Slider.getTypeName()) as Slider
    slider.size = new vec3(width, 2, 1)
    slider.initialize()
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
    print(`${TAG} press ${name} -> "${this.player.label}" ${this.player.clock}${this.player.isPlaying ? " playing" : " paused"}`)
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
    if (this.sceneLabel && this.sceneLabel.text !== p.label) {
      this.sceneLabel.text = p.label
    }
    const clock = p.clock
    if (this.timeLabel && this.timeLabel.text !== clock) {
      this.timeLabel.text = clock
    }
    if (this.playContent && this.shownPlaying !== p.isPlaying) {
      this.shownPlaying = p.isPlaying
      this.playContent.leadingIcon = p.isPlaying ? this.iconPause : this.iconPlay
    }
    for (const [id, chip] of this.chips) {
      const on = id === p.presetId
      if (chip.isOn !== on) {
        chip.toggle(on)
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

// ------------------------------------------------------------ helpers

/** Depth-first search for a descendant by name. */
function findChild(root: SceneObject, name: string): SceneObject | null {
  for (let i = 0; i < root.getChildrenCount(); i++) {
    const child = root.getChild(i)
    if (child.name === name) {
      return child
    }
    const hit = findChild(child, name)
    if (hit) {
      return hit
    }
  }
  return null
}

function flex(obj: SceneObject, direction: FlexDirection, width: number, height: number, gap: number): FlexLayout {
  const f = obj.createComponent(FlexLayout.getTypeName()) as FlexLayout
  f.autoDiscoverItemsOnStart = false
  f.direction = direction
  f.width = width
  f.height = height
  f.justifyContent = FlexJustify.Start
  f.alignItems = FlexAlign.Center
  f.columnGap = gap
  return f
}

/** FlexItem with fixed size; width -1 leaves it to the container's stretch. */
function item(obj: SceneObject, width: number, height: number): FlexItem {
  const it = obj.createComponent(FlexItem.getTypeName()) as FlexItem
  if (width > 0) {
    it.overrideWidth = width
  }
  it.overrideHeight = height
  it.flexShrink = 0
  return it
}
