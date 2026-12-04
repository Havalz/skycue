// ConsoleUI (spec v1, sections 3, 4 and 10, P2 to P4).
//
// The compact console: one fixed UIKit Frame, 21 x 10.5 cm (grown from 18 x 8
// for visual-angle text after P2, and to 10.5 cm for row spacing after P3),
// with a 1 cm margin (the spec's padding), so the content area is 19 x 8.5 cm.
// It sits in the zone verified in P1b: top edge 4 cm in front of the venue's
// near edge and 3 cm below the venue plane, tilted to face the start
// viewpoint. It never covers the venue, pad, stage or audience arc.
//
//   StatusRow   scene label, or a verdict for 3 s                         (1.75 cm)
//   ControlRow  [play/pause] [Sky] ScrubColumn [Compose]                   (3.0 cm)
//                                       slider with a distinct knob and
//                                       thin `conflict` ticks at issue times
//                                       elapsed / total, right
//   PresetRow   [Opening] [Celebration]                                    (2.0 cm)
//   Rows are 0.875 cm apart (at least 0.3 cm, P3 review).
//
// All text is the label role (0.68 deg cap height) at the console's real
// distance from the start pose, so it reads the same wherever the console is.
//
// Six interactive targets, the limit: play, Sky, scrub, two chips and
// Compose (3 x 3 cm, round, with the original sparkle glyph in `cue`, the AI
// glyph). Sky (spec section 13) replaced Restart: a round toggle with the dome
// of the SKYCUE mark as an original 2 px outline glyph in `text`; it lifts the
// swarm into the sky and back (SkyView). Play at the end of a show restarts it.
// Controls use UIKit System 3.0 as-is; media icons are Icons.lspkg
// glyphs. System 3.0 hides the slider knob, so the console gives it its own
// knob: a round token-colored RoundedRectangleVisual. The scrub track shows a
// thin `conflict` tick at the time of each issue of the loaded show, so issues
// are visible before playback reaches them; a safe show has none and ticks
// are not targets.
//
// While an issue card is open, the chips and Compose recede to 50 % opacity
// with inputPaused, so only play, Sky, scrub and the fix stay live. While
// the AI composes, every control keeps its look but takes no input
// (Element.inputPaused). Compose itself is ComposeFlow (P4); the prompt and
// the AI fallback message show on the PromptCard in the card slot. Compose
// opens a chooser on that card (decision after P5r: "Use sample" or "Your
// idea", the typed prompt; and "Logos", L1). While the chooser is up the
// chips and the scrub recede and pause, so the live targets are play, Sky,
// Compose (which closes it) and the three choices: 6. While typing, the chips
// recede (play, Sky, scrub and Compose stay). The Logos card (L1) takes the
// most room: chips, Compose, play and scrub recede, leaving Sky, up to four
// logo tiles and Back: 6.
//
// Every press plays the UI tick (on trigger down) and its action changes the
// status on trigger up. The scrub slider pauses while dragged (isDragging)
// and resumes on release if the show was playing; trigger end outside and
// cancel end a drag the same way. During playback the console dims to 50 %
// after 4 s without hover, and comes back on hover.
//
// Hosts are authored in the scene (Console > Panel, Content > rows > controls)
// and found by name; the Compose host, the ticks and the prompt card are made
// at runtime. UIKit components are attached at runtime.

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
import type {SafetyReport} from "../Core/Safety"
import {Copy, Intensity, Layout, type TokenColorName, smoothstep} from "../Core/Tokens"
import {Venue, toCm} from "../Core/Venue"
import {AudioCues} from "./AudioCues"
import {CHOREOGRAPH_DEV_MISSING_FUNCTION, CHOREOGRAPH_FUNCTION, ChoreographClient} from "./ChoreographClient"
import {type ChooseMode, ComposeFlow} from "./ComposeFlow"
import {LogoLibrary} from "./LogoLibrary"
import {PromptCard} from "./PromptCard"
import {ShowPlayer} from "./ShowPlayer"
import * as Theme from "./SkycueTheme"
import {SkyView} from "./SkyView"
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
  /**
   * Horizontal shift of the console (and the cards docked at its right edge),
   * negative = left. The 16 cm prompt card cannot get narrower (prompt 1 needs
   * 14 cm of inner width for 5 label-size lines), so the group moves left to
   * keep its right edge at least 1 deg inside the view at -20 deg gaze (P4 review).
   */
  shiftXCm: -2,
  /** Frame margin = the spec's 1 cm padding around the content. */
  marginCm: Layout.paddingCm,
} as const

const CONTENT_W = CONSOLE_ZONE.widthCm - 2 * CONSOLE_ZONE.marginCm
const CONTENT_H = CONSOLE_ZONE.heightCm - 2 * CONSOLE_ZONE.marginCm
/** Row heights inside the 19 x 8.5 cm content area, cm; the two gaps share what is left (0.875 cm each). */
const ROW_H = {status: 1.75, controls: 3.0, presets: 2.0}
const ROWS = {...ROW_H, gap: (CONTENT_H - ROW_H.status - ROW_H.controls - ROW_H.presets) / 2}
const PRIMARY = Layout.primaryButtonMinHeightCm
const COLUMN_GAP = 0.5
/**
 * Scrub column between Sky and Compose: the slider on top, elapsed /
 * total under it (8.5 cm; "1:24 / 1:24" measures 8.0 cm at the label size).
 */
const SCRUB = {w: CONTENT_W - 3 * PRIMARY - 3 * COLUMN_GAP, slider: 1.5, time: 1.5, trackH: 1.0, knob: 1.5}
/**
 * Issue ticks on the scrub track: thin, track height. UIKit's Slider draws
 * developer children last, so layering is by depth: the fill sits at z 0.01
 * and the knob at 0.015 (both write depth), and a tick between them shows over
 * the fill and hides under the knob.
 */
const TICK = {w: 0.12, h: SCRUB.trackH, z: 0.0125}
/** The sparkle glyph on Compose, cm, and its render size in pixels. */
const SPARKLE = {cm: 1.6, px: 256, z: 0.3}
/** The dome glyph on Sky (same grid and stroke as the sparkle). */
const DOME = {cm: 1.6, px: 256, z: 0.3}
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
  /** Sky view (spec section 13): the Sky button toggles it. */
  @input sky: SkyView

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
  @hint("Assets/_Prototype/Icons/icon_sky.svg, the dome of the SKYCUE mark, on Sky")
  iconSky: VectorComposite

  @input
  @hint("Assets/_Prototype/Icons/icon_sparkle.svg, the AI glyph on Compose")
  iconSparkle: VectorComposite
  @input
  @hint("Assets/_Prototype/Materials/IconTint.mat, cloned to tint the sparkle")
  iconMaterial: Material

  /**
   * DEV flag: Compose calls a function name that does not exist, so the real
   * call fails and the fallback plays. Read at each press (LEAF turns it on
   * for its run and off again). Off in the product.
   */
  @input devForceAiFailure: boolean = false

  private frame: Frame | null = null
  private sceneLabel: Text | null = null
  private timeLabel: Text | null = null
  private playButton: Button | null = null
  private playContent: ElementContent | null = null
  private slider: Slider | null = null
  private skyButton: Button | null = null
  private composeButton: Button | null = null
  private composeObj: SceneObject | null = null
  private readonly chips = new Map<PresetId, Button>()
  /** The chips as a list, for the per-frame mirror of the player (no Map iterator per frame). */
  private readonly chipList: Array<{id: PresetId; button: Button}> = []
  private readonly chipObjs: SceneObject[] = []
  private tickRoot: SceneObject | null = null
  private ticks: SceneObject[] = []
  private tickTimes: number[] = []

  private flow: ComposeFlow | null = null
  private client: ChoreographClient | null = null
  private readonly composeListeners: Array<() => void> = []
  private card: PromptCard | null = null
  private library: LogoLibrary | null = null
  private busy = false
  private issueOpen = false
  private chooseMode: ChooseMode = "none"
  /**
   * Recede (1 -> 0.5 over the UI fade, with inputPaused): the chips (issue open or anything in the card slot),
   * Compose (issue open, Logos card), the scrub column (chooser, Logos card) and play (Logos card).
   */
  private readonly chipRecede = {level: 1, from: 1, to: 1, start: 0}
  private readonly composeRecede = {level: 1, from: 1, to: 1, start: 0}
  private readonly scrubRecede = {level: 1, from: 1, to: 1, start: 0}
  private readonly playRecede = {level: 1, from: 1, to: 1, start: 0}
  private playObj: SceneObject | null = null
  private scrubColumnObj: SceneObject | null = null

  private syncingSlider = false
  private scrubbing = false
  private wasPlayingBeforeScrub = false
  private shownPlaying: boolean | null = null

  private eyeDistanceCm = 96
  private status: {text: string; token: TokenColorName; until: number} | null = null
  private readonly statusQueue: Array<{text: string; token: TokenColorName}> = []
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

  /** Issue tick times on the scrub track, seconds (tests read this). */
  get issueTickTimes(): number[] {
    return this.tickTimes.slice()
  }

  /** Opacity of the chips: 1, or 0.5 while an issue is open or the Compose chooser is up (tests read this). */
  get recedeLevel(): number {
    return this.chipRecede.level
  }

  /** Opacity of Compose: 1, or 0.5 while an issue is open or the Logos card is up (tests read this). */
  get composeRecedeLevel(): number {
    return this.composeRecede.level
  }

  /** Opacity of the scrub column: 1, or 0.5 while the chooser or the Logos card is up (tests read this). */
  get scrubRecedeLevel(): number {
    return this.scrubRecede.level
  }

  /** Opacity of play: 1, or 0.5 while the Logos card is up (tests read this). */
  get playRecedeLevel(): number {
    return this.playRecede.level
  }

  /** The logo library (tests set its dev mock). */
  get logoLibrary(): LogoLibrary | null {
    return this.library
  }

  /** The AI client (tests set its dev mock). */
  get choreographClient(): ChoreographClient | null {
    return this.client
  }

  /**
   * Every target on the console and the prompt card that takes input now, by
   * scene object name (tests read this; the safety card's fix button is SafetyView's).
   */
  get liveTargets(): string[] {
    const out: string[] = []
    const add = (name: string, e: {inputPaused: boolean} | null) => {
      if (e && !e.inputPaused) {
        out.push(name)
      }
    }
    add("PlayPause", this.playButton)
    add("Sky", this.skyButton)
    add("Scrub", this.slider)
    add("Compose", this.composeButton)
    for (const [id, chip] of this.chips) {
      add(`Chip ${id}`, chip)
    }
    return out.concat(this.card ? this.card.liveTargets : [])
  }

  /** True while the AI composes and the controls take no input (tests read this). */
  get isBusy(): boolean {
    return this.busy
  }

  /** Called when a compose begins (SafetyView hides a Fixed card so the prompt card has the slot). */
  onComposeStart(cb: () => void): void {
    this.composeListeners.push(cb)
  }

  /** The Compose flow (tests read its state). */
  get compose(): ComposeFlow | null {
    return this.flow
  }

  /** The prompt card (tests read its text). */
  get promptCard(): PromptCard | null {
    return this.card
  }

  /** Input state of every console control, by name (tests read this). */
  get inputPausedByControl(): Record<string, boolean> {
    const out: Record<string, boolean> = {}
    const add = (name: string, e: {inputPaused: boolean} | null) => {
      if (e) {
        out[name] = e.inputPaused
      }
    }
    add("PlayPause", this.playButton)
    add("Sky", this.skyButton)
    add("Scrub", this.slider)
    add("Compose", this.composeButton)
    for (const [id, chip] of this.chips) {
      add(`Chip ${id}`, chip)
    }
    return out
  }

  /**
   * Shows a verdict on the status row for the status hold time. With `queue`,
   * it waits until the verdict before it has had its time.
   */
  flashStatus(text: string, token: TokenColorName, queue: boolean = false): void {
    if (queue && this.status) {
      this.statusQueue.push({text, token})
      return
    }
    this.statusQueue.length = 0
    this.status = {text, token, until: getTime() + Theme.MotionS.statusHold}
    this.refresh()
  }

  /** Holds a status until it is replaced or cleared (Composing…). */
  holdStatus(text: string, token: TokenColorName): void {
    this.statusQueue.length = 0
    this.status = {text, token, until: Infinity}
    this.refresh()
  }

  clearStatus(): void {
    this.statusQueue.length = 0
    this.status = null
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
    if (!this.player || !this.audio || !this.font || !this.iconPlay || !this.iconPause || !this.iconSky || !this.iconSparkle || !this.iconMaterial || !this.sky) {
      print(`${TAG} ERROR: an input is not wired (player, audio, sky, font, icons, sky dome, sparkle, icon material)`)
      return
    }
    const host = this.getSceneObject()
    const panel = findChild(host, "Panel")
    const content = findChild(host, "Content")
    const statusRow = findChild(host, "StatusRow")
    const controlRow = findChild(host, "ControlRow")
    const presetRow = findChild(host, "PresetRow")
    const names = ["SceneLabel", "ScrubColumn", "Scrub", "TimeLabel", "PlayPause", "Sky", "ChipOpening", "ChipCelebration"]
    const nodes = names.map((n) => findChild(host, n))
    if (!panel || !content || !statusRow || !controlRow || !presetRow || nodes.some((n) => n === null)) {
      print(`${TAG} ERROR: console hosts missing in the scene (Panel, Content, rows, ScrubColumn, controls)`)
      return
    }
    const [sceneLabelObj, scrubColumnObj, scrubObj, timeLabelObj, playObj, skyObj, chipOpeningObj, chipCelebrationObj] =
      nodes as SceneObject[]
    this.playObj = playObj
    this.scrubColumnObj = scrubColumnObj

    Theme.useFont(this.font)
    this.place(host)
    new CanvasController(host).ensure(new vec2(CONSOLE_ZONE.widthCm, CONSOLE_ZONE.heightCm))
    this.frame = fixedFrame(panel, CONTENT_W, CONTENT_H, CONSOLE_ZONE.marginCm, (on) => this.hover(on), () =>
      print(`${TAG} frame ready: inner ${CONTENT_W} x ${CONTENT_H} cm, margin ${CONSOLE_ZONE.marginCm} cm`),
    )
    content.getTransform().setLocalPosition(new vec3(0, 0, CONTENT_Z_LIFT))

    // Column of three rows filling the 19 x 8.5 cm content area.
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

    // Control row: play/pause, Sky, and the scrub column (slider over elapsed / total).
    const play = this.iconButton(playObj, this.iconPlay, "Primary")
    this.playButton = play.button
    this.playContent = play.content
    play.button.onTriggerUp.add(() => this.press("play/pause", () => this.player.togglePlay()))
    this.buildSky(skyObj)
    const scrubFlex = flex(scrubColumnObj, FlexDirection.Column, SCRUB.w, ROWS.controls, 0)
    scrubFlex.alignItems = FlexAlign.Stretch
    scrubFlex.justifyContent = FlexJustify.Center
    this.slider = this.buildSlider(scrubObj, SCRUB.w)
    this.tickRoot = createChildSceneObjectWithParentLayer("ScrubTicks", scrubObj)
    this.timeLabel = this.text(timeLabelObj, "textMuted", SCRUB.w, SCRUB.time, HorizontalAlignment.Right)
    scrubFlex.addItems([item(scrubObj, SCRUB.w, SCRUB.slider), item(timeLabelObj, SCRUB.w, SCRUB.time)])
    const composeObj = createChildSceneObjectWithParentLayer("Compose", controlRow)
    this.buildCompose(composeObj)
    controlFlex.addItems([
      item(playObj, PRIMARY, PRIMARY),
      item(skyObj, PRIMARY, PRIMARY),
      item(scrubColumnObj, SCRUB.w, ROWS.controls),
      item(composeObj, PRIMARY, PRIMARY),
    ])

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
      this.chipList.push({id, button: chip})
      this.chipObjs.push(obj)
      chipItems.push(item(obj, CHIP.w[id], CHIP.h))
    }
    presetFlex.addItems(chipItems)

    // The prompt card (card slot) and the Compose flow (P4).
    this.card = new PromptCard(host, CONSOLE_ZONE.widthCm, this, this.font, {tick: () => this.tick(), hover: (on) => this.hover(on)})
    this.card.build()
    this.client = new ChoreographClient(this, CHOREOGRAPH_FUNCTION)
    this.library = new LogoLibrary(this, this.client)
    this.flow = new ComposeFlow(this.player, this.card, this.client, {
      began: () => this.composeListeners.forEach((cb) => cb()),
      setChoosing: (mode) => {
        this.chooseMode = mode
        this.applyInputState()
      },
      delay: (seconds, fn) => {
        const e = this.createEvent("DelayedCallbackEvent") as DelayedCallbackEvent
        e.bind(fn)
        e.reset(seconds)
      },
      statusFit: () => ({widthCm: CONTENT_W, capCm: Theme.capCm("label", this.eyeDistanceCm)}),
      setBusy: (b) => this.setBusy(b),
      holdStatus: (t, k) => this.holdStatus(t, k),
      flashStatus: (t, k, q) => this.flashStatus(t, k, q),
      clearStatus: () => this.clearStatus(),
    }, this.library)
    const flow = this.flow
    this.card.onUseSample(() => this.press("use sample", () => this.pressChoice(() => flow.useSample())))
    this.card.onYourIdea(() => this.press("your idea", () => this.pressChoice(() => flow.yourIdea())))
    this.card.onLogos(() => this.press("logos", () => flow.logos()))
    this.card.onLogoPick((i) => this.press(`logo ${i + 1}`, () => flow.pickLogo(i)))
    this.card.onLogosBack(() => this.press("logos back", () => flow.logosBack()))

    this.player.onChange(() => this.refresh())
    this.player.onShowStart(() => this.audio.playSwell())
    this.player.onLoad((report) => {
      // A runtime show loads before its check is done: no ticks and no verdict until its report arrives.
      this.setTicks(report)
      if (report && report.issues.length === 0) {
        this.flashStatus(Copy.safe(report.closestPassM, report.limits.minSeparationM), "safe")
      } else {
        this.clearStatus()
      }
    })
    // The report of a show that plays while it is checked: ticks now, and the verdict after any status on the row.
    this.player.onReport((report) => {
      this.setTicks(report)
      if (report.issues.length === 0) {
        this.flashStatus(Copy.safe(report.closestPassM, report.limits.minSeparationM), "safe", true)
      }
    })
    // The card says "Fixed" with the result and its cost; the track loses its ticks.
    this.player.onFix((fix) => this.setTicks(fix.report))
    this.player.onIssue((issue) => {
      this.issueOpen = issue !== null
      if (issue) {
        // The issue card takes the slot: a chooser or keyboard that was up closes.
        this.flow?.cancel()
        this.card?.hideNow()
      }
      this.applyInputState()
    })
    // The first show loaded before this subscription: show its verdict and ticks now.
    const first = this.player.safety
    if (first) {
      this.setTicks(first)
      if (first.issues.length === 0) {
        this.flashStatus(Copy.safe(first.closestPassM, first.limits.minSeparationM), "safe")
      }
    }
    this.lastActivity = getTime()
    this.refresh()
    print(
      `${TAG} built: frame ${CONSOLE_ZONE.widthCm} x ${CONSOLE_ZONE.heightCm} cm, content ${CONTENT_W} x ${CONTENT_H} cm, ` +
        `rows ${ROWS.status} / ${ROWS.controls} / ${ROWS.presets} cm, ${ROWS.gap} cm apart; ` +
        `6 targets (play ${PRIMARY} cm, Sky ${PRIMARY} cm, slider ${SCRUB.w} cm with a ${SCRUB.knob} cm knob, ` +
        `chips ${CHIP.w.opening} and ${CHIP.w.celebration} x ${CHIP.h} cm, Compose ${PRIMARY} cm); ` +
        `label cap ${Theme.capCm("label", this.eyeDistanceCm).toFixed(3)} cm ` +
        `(${Theme.capDeg("label")} deg at ${this.eyeDistanceCm.toFixed(1)} cm), text size ${Theme.textSize("label", this.eyeDistanceCm).toFixed(1)}`,
    )
  }

  /** Console zone from spec section 4: top edge in front of the near edge, below the plane, facing the eye. */
  private place(host: SceneObject): void {
    const top = new vec3(CONSOLE_ZONE.shiftXCm, -CONSOLE_ZONE.dropCm, toCm(Venue.depthM / 2) + CONSOLE_ZONE.frontCm)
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

  /** Compose: a round 3 cm Secondary button with the sparkle glyph in `cue` (the AI glyph). */
  private buildCompose(obj: SceneObject): void {
    const button = obj.createComponent(Button.getTypeName()) as Button
    button.setVariant({theme: "System3", shape: "Round", style: "Secondary"})
    button.size = new vec3(PRIMARY, PRIMARY, 1)
    button.initialize()
    this.wireFeedback(button)
    button.onTriggerUp.add(() => this.press("compose", () => this.pressCompose()))
    this.composeButton = button
    this.composeObj = obj
    this.glyph(obj, "ComposeSparkle", this.iconSparkle, SPARKLE, "cue")
  }

  /**
   * Sky (spec section 13, in place of Restart): a round 3 cm Secondary toggle
   * with the dome glyph in `text`. It is on while the swarm is in the sky.
   * The press shows the status at once: "Sky view · 175 m away" (the profile's distance) or "Table view".
   */
  private buildSky(obj: SceneObject): void {
    const button = obj.createComponent(Button.getTypeName()) as Button
    button.setVariant({theme: "System3", shape: "Round", style: "Secondary"})
    button.setIsToggleable(true)
    button.size = new vec3(PRIMARY, PRIMARY, 1)
    button.initialize()
    this.wireFeedback(button)
    button.onTriggerUp.add(() => this.press("sky", () => this.pressSky()))
    this.skyButton = button
    this.glyph(obj, "SkyDome", this.iconSky, DOME, "text")
  }

  private pressSky(): void {
    this.sky.toggle()
    this.flashStatus(this.sky.isSky ? Copy.skyView(this.sky.site.audienceDistanceM) : Copy.tableView, "text")
  }

  /** An original SVG glyph on a round button, drawn to a texture and tinted from a token. */
  private glyph(
    obj: SceneObject,
    name: string,
    icon: VectorComposite,
    size: {cm: number; px: number; z: number},
    token: TokenColorName,
  ): void {
    Theme.renderVectorIcon(icon, size.px)
      .then((tex) => {
        const glyph = createChildSceneObjectWithParentLayer(name, obj)
        glyph.getTransform().setLocalPosition(new vec3(0, 0, size.z))
        const visual = glyph.createComponent("Component.RenderMeshVisual") as RenderMeshVisual
        visual.mesh = quadMesh(size.cm)
        const material = this.iconMaterial.clone()
        material.mainPass.baseTex = tex
        material.mainPass.baseColor = Theme.color(token)
        visual.mainMaterial = material
        // A fade group that already exists must pick up the new glyph.
        this.fade?.refresh()
      })
      .catch((e) => print(`${TAG} ERROR: ${name} glyph failed: ${e}`))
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

  /** Compose press: opens (or closes) the chooser on the prompt card. */
  private pressCompose(): void {
    if (!this.flow) {
      return
    }
    this.flow.press()
  }

  /** A choice that calls the function: the DEV flag picks a missing function name so the real call fails. */
  private pressChoice(action: () => void): void {
    if (!this.client) {
      return
    }
    this.client.functionName = this.devForceAiFailure ? CHOREOGRAPH_DEV_MISSING_FUNCTION : CHOREOGRAPH_FUNCTION
    if (this.devForceAiFailure) {
      print(`${TAG} DEV: Compose calls "${this.client.functionName}" to force the AI fallback`)
    }
    action()
  }

  /** One thin `conflict` tick per issue, at its time on the track (none for a safe show). */
  private setTicks(report: SafetyReport | null): void {
    if (!this.tickRoot || !this.slider) {
      return
    }
    for (const t of this.ticks) {
      t.destroy()
    }
    this.ticks = []
    const duration = this.player.duration
    this.tickTimes = duration > 0 && report ? report.issues.map((i) => i.time) : []
    // Same mapping as the knob: value v sits at (v - 0.5) * (track - knob).
    const travel = SCRUB.w - SCRUB.knob
    for (const time of this.tickTimes) {
      const obj = createChildSceneObjectWithParentLayer("IssueTick", this.tickRoot)
      obj.getTransform().setLocalPosition(new vec3((time / duration - 0.5) * travel, 0, TICK.z))
      const style: Partial<RoundedRectangleVisualParameters> = {
        default: {baseType: "Color", baseColor: Theme.color("conflict"), hasBorder: false},
      }
      const visual = new RoundedRectangleVisual({sceneObject: obj, style})
      visual.size = new vec3(TICK.w, TICK.h, 1)
      visual.cornerRadius = TICK.w / 2
      this.ticks.push(obj)
    }
    this.fade?.refresh()
    if (this.tickTimes.length > 0) {
      print(`${TAG} ${this.tickTimes.length} issue ticks at ${this.tickTimes.map((t) => t.toFixed(2)).join(", ")} s`)
    }
  }

  /** While composing every control pauses; while an issue is open the chips and Compose pause and recede. */
  private setBusy(busy: boolean): void {
    this.busy = busy
    this.applyInputState()
  }

  private applyInputState(): void {
    const mode = this.chooseMode
    const logos = mode === "logos"
    // At most 6 live targets: chooser = play, Sky, Compose + 3 choices; Logos card = Sky + 4 tiles + Back.
    const scrubAway = mode === "chooser" || logos
    if (this.playButton) {
      this.playButton.inputPaused = this.busy || logos
    }
    if (this.skyButton) {
      this.skyButton.inputPaused = this.busy
    }
    if (this.slider) {
      this.slider.inputPaused = this.busy || scrubAway
    }
    // The chooser keeps Compose live (it closes the chooser) and pauses the chips.
    for (const chip of this.chips.values()) {
      chip.inputPaused = this.busy || this.issueOpen || mode !== "none"
    }
    if (this.composeButton) {
      this.composeButton.inputPaused = this.busy || this.issueOpen || logos
    }
    const dim = Intensity.consoleDimmed
    this.aimRecede(this.chipRecede, this.issueOpen || mode !== "none" ? dim : 1, "chips")
    this.aimRecede(this.composeRecede, this.issueOpen || logos ? dim : 1, "Compose")
    this.aimRecede(this.scrubRecede, scrubAway ? dim : 1, "scrub")
    this.aimRecede(this.playRecede, logos ? dim : 1, "play")
  }

  private aimRecede(r: {level: number; from: number; to: number; start: number}, target: number, what: string): void {
    if (target !== r.to) {
      r.from = r.level
      r.to = target
      r.start = getTime()
      print(`${TAG} ${what} ${target < 1 ? "recede" : "return"}`)
    }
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
      const next = this.statusQueue.shift()
      this.status = next ? {...next, until: getTime() + Theme.MotionS.statusHold} : null
    }
    // Held for the safety check: that comes first, it explains why the show stopped.
    const text = p.isWaitingForCheck ? Copy.checking : this.status ? this.status.text : p.label
    const token: TokenColorName = p.isWaitingForCheck ? "warn" : this.status ? this.status.token : "text"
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
    // Index loop over a list made once: iterating the Map made an iterator and a pair per chip every frame.
    // Sky is on while the swarm is in the sky (or on its way); a silent set, like the chips.
    if (this.skyButton && this.sky && this.skyButton.isOn !== this.sky.isSky) {
      this.skyButton.isOn = this.sky.isSky
    }
    const preset = p.presetId
    for (let k = 0; k < this.chipList.length; k++) {
      const chip = this.chipList[k]
      const on = chip.id === preset
      if (chip.button.isOn !== on) {
        chip.button.isOn = on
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
    this.updateRecede()
    this.card?.update()
  }

  /**
   * Chips (issue open or chooser up) and Compose (issue open): 50 %, through
   * the console's fade group so it composes with the dim.
   */
  private updateRecede(): void {
    const now = getTime()
    if (this.stepRecede(this.chipRecede, now)) {
      const group = this.fadeGroup()
      for (let k = 0; k < this.chipObjs.length; k++) {
        group.setOpacityScale(this.chipObjs[k], this.chipRecede.level)
      }
    }
    if (this.stepRecede(this.composeRecede, now) && this.composeObj) {
      this.fadeGroup().setOpacityScale(this.composeObj, this.composeRecede.level)
    }
    if (this.stepRecede(this.scrubRecede, now) && this.scrubColumnObj) {
      this.fadeGroup().setOpacityScale(this.scrubColumnObj, this.scrubRecede.level)
    }
    if (this.stepRecede(this.playRecede, now) && this.playObj) {
      this.fadeGroup().setOpacityScale(this.playObj, this.playRecede.level)
    }
  }

  /** Moves one recede toward its target over the UI fade; false when it is already there. */
  private stepRecede(r: {level: number; from: number; to: number; start: number}, now: number): boolean {
    if (r.level === r.to) {
      return false
    }
    const k = smoothstep((now - r.start) / Theme.MotionS.uiFade)
    r.level = k >= 1 ? r.to : r.from + (r.to - r.from) * k
    return true
  }

  private fadeGroup(): VisibilityGroup {
    if (!this.fade) {
      this.fade = new VisibilityGroup(this.getSceneObject())
    }
    return this.fade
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
    const group = this.fadeGroup()
    const k = smoothstep((now - this.fadeStart) / Theme.MotionS.uiFade)
    this.opacity = k >= 1 ? this.fadeTo : this.fadeFrom + (this.fadeTo - this.fadeFrom) * k
    group.opacity = this.opacity
  }
}

/** A square quad in the XY plane, facing +Z, with UVs. */
function quadMesh(size: number): RenderMesh {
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
