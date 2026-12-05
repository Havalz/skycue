// ConsoleUI (spec v1, sections 3, 4 and 10, P2 to P4; restyled in the UI polish).
//
// The compact console: one fixed UIKit Frame, 24 x 14 cm (grown from 21 x 10.5
// in the UI polish for five rows at visual-angle text sizes; every section 4
// fit check passed), with the shared 1.2 cm padding, corner radius and cue
// hairline (PanelKit), so the content area is 21.6 x 11.6 cm. It sits in the
// zone verified in P1b: top edge 4 cm in front of the venue's near edge and
// 3 cm below the venue plane, tilted to face the start viewpoint. It never
// covers the venue, pad, stage or audience arc.
//
//   Row 1  eyebrow: "CELEBRATION · 2 OF 3" (caps, +12 % tracking, textMuted),     1.5 cm
//          or a status for 3 s in its token ("Sky view · 175 m away")
//   Row 2  scene title (0.9 deg, SemiBold) left, status pill right                2.0 cm
//          ("Safe · 1.52 m" in safe, "3 issues" in conflict, "Checking…" in warn)
//   Row 3  [ > Play          ] [Sky] [Compose]                                  3.0 cm
//   Row 4  0:31  ----o------------------------  1:36                             1.5 cm
//   Row 5  [   Opening   |   Celebration   ]  segmented control                  2.0 cm
//   Rows 1 and 2 form the heading; the other rows are 0.5 cm apart.
//
// Eyebrow, meta and button text is the label role (0.68 deg cap height) at the
// console's real distance from the start pose; the title is the heading role.
//
// Six interactive targets, the limit: play, Sky, scrub, the two segments and
// Compose. Play is the largest (14.6 x 3 cm, UIKit Primary capsule with its
// icon and label); Sky and Compose are equal 3 x 3 cm round icon buttons with
// original glyphs at one size (Layout.iconCm): the dome of the SKYCUE mark in
// `text` and the AI sparkle in `cue`. Sky (spec section 13) lifts the swarm
// into the sky and back (SkyView). Play at the end of a show restarts it.
// System 3.0 hides the slider knob, so the console gives it its own knob: a
// round token-colored RoundedRectangleVisual. The scrub track shows a thin
// `conflict` tick at the time of each issue of the loaded show; ticks are not
// targets. The segmented control is a hairline capsule track with two UIKit
// Ghost toggles (Opening and Celebration) in one ToggleGroup.
//
// While an issue card is open, the segments and Compose recede to 50 % opacity
// with inputPaused, so only play, Sky, scrub and the fix stay live. While
// the AI composes, every control keeps its look but takes no input
// (Element.inputPaused). Compose itself is ComposeFlow (P4); the prompt and
// the AI fallback message show on the PromptCard in the card slot. Compose
// opens a chooser on that card (Sample, Your idea, Logos). While the chooser
// is up the segments and the scrub row recede and pause, so the live targets
// are play, Sky, Compose (which closes it) and the three choices: 6. While
// typing, the segments recede (play, Sky, scrub and Compose stay). The Logos
// card takes the most room: segments, Compose, play and scrub recede, leaving
// Sky, up to four logo tiles and Back: 6.
//
// Every press plays the UI tick (on trigger down) and its action changes the
// status on trigger up. The scrub slider pauses while dragged (isDragging)
// and resumes on release if the show was playing; trigger end outside and
// cancel end a drag the same way. During playback the console dims to 50 %
// after 4 s without hover, and comes back on hover. The console enters with
// the panel motion: 220 ms fade and 0.96 -> 1 scale, smoothstep.
//
// Hosts are authored in the scene (Console > Panel, Content > StatusRow,
// ControlRow, PresetRow and their controls) and found by name; the title row,
// the total time, the Compose host, the segmented track, the ticks and the
// prompt card are made at runtime, and ScrubColumn moves to its own row at
// runtime. UIKit components are attached at runtime.

import {Button} from "UIKit.lspkg/Scripts/Components/Button/Button"
import {type ElementContent} from "UIKit.lspkg/Scripts/Components/Content/ElementContent"
import {type Frame} from "UIKit.lspkg/Scripts/Components/Frame/Frame"
import {Slider} from "UIKit.lspkg/Scripts/Components/Slider/Slider"
import {ToggleGroup} from "UIKit.lspkg/Scripts/Components/Toggle/ToggleGroup"
import {CanvasController} from "UIKit.lspkg/Scripts/Utility/CanvasController"
import {createChildSceneObjectWithParentLayer} from "UIKit.lspkg/Scripts/Utility/SceneUtilities"
import {VisibilityGroup} from "UIKit.lspkg/Scripts/Utility/VisibilityGroup"
import {
  RoundedRectangleVisual,
  type RoundedRectangleVisualParameters,
} from "UIKit.lspkg/Scripts/Visuals/RoundedRectangle/RoundedRectangleVisual"

import {fitLabel, labelWidthCm, trackedWidthCm} from "../Core/LabelWidth"
import {PRESETS, type PresetId} from "../Core/Presets"
import {type SafetyReport, groupIssues} from "../Core/Safety"
import {Copy, Intensity, Layout, type TokenColorName, Typography, smoothstep} from "../Core/Tokens"
import {Venue, toCm} from "../Core/Venue"
import {AudioCues} from "./AudioCues"
import {CHOREOGRAPH_DEV_MISSING_FUNCTION, CHOREOGRAPH_FUNCTION, ChoreographClient} from "./ChoreographClient"
import {type ChooseMode, ComposeFlow} from "./ComposeFlow"
import {LogoLibrary} from "./LogoLibrary"
import {StatusPill, iconGlyph, lineText, primaryStyle, roundRect} from "./PanelKit"
import {PromptCard} from "./PromptCard"
import {ShowPlayer} from "./ShowPlayer"
import * as Theme from "./SkycueTheme"
import {SkyView} from "./SkyView"
import {START_VIEWPOINT_LOCAL} from "./StagePlacement"
import {brandLabel, findChild, fixedFrame} from "./UiLayout"

const TAG = "[ConsoleUI]"

/** Console zone (spec sections 3 and 4, verified in P1b, resized in P3 and the UI polish), cm. */
export const CONSOLE_ZONE = {
  widthCm: Layout.consoleWidthCm,
  heightCm: Layout.consoleHeightCm,
  /** Horizontal distance from the venue's near edge to the console's top edge, toward the user. */
  frontCm: 4,
  /** Depth of the top edge below the venue plane. */
  dropCm: 3,
  /**
   * Horizontal shift of the console (and the cards docked at its right edge),
   * negative = left. The console and the 23 cm card slot form one 47.5 cm
   * group; it is centered on the view axis so both outer edges keep the same
   * margin (at least 1 deg inside the view at -20 deg gaze, P4 review).
   */
  shiftXCm: -(Layout.cardGapCm + Layout.cardWidthCm) / 2,
  /** Frame margin = the shared padding around the content. */
  marginCm: Layout.paddingCm,
} as const

const CONTENT_W = CONSOLE_ZONE.widthCm - 2 * CONSOLE_ZONE.marginCm
const CONTENT_H = CONSOLE_ZONE.heightCm - 2 * CONSOLE_ZONE.marginCm
/** Row heights, cm. Eyebrow and title form the heading (0.5 cm apart); the other rows are ROW_GAP apart. */
const ROW = {eyebrow: Layout.eyebrowRowCm, title: 2.0, transport: 3.0, scrub: 1.5, segments: 2.0}
const HEAD_GAP = Layout.gridCm
/**
 * U2 (16 cm tall): the eyebrow row starts at the content's top edge, level with every card's eyebrow,
 * and the rows below share the height: 13.6 - 10 - 0.5 = 3.1 cm over three gaps, about 1 cm each.
 */
const ROW_GAP = Math.floor(((CONTENT_H - (ROW.eyebrow + ROW.title + ROW.transport + ROW.scrub + ROW.segments) - HEAD_GAP) / 3) * 10) / 10
/** Row centers from the content's top edge. */
const ROW_Y = (() => {
  let y = CONTENT_H / 2
  const at = (h: number, gap: number): number => {
    const c = y - h / 2
    y -= h + gap
    return c
  }
  return {
    eyebrow: at(ROW.eyebrow, HEAD_GAP),
    title: at(ROW.title, ROW_GAP),
    transport: at(ROW.transport, ROW_GAP),
    scrub: at(ROW.scrub, ROW_GAP),
    segments: at(ROW.segments, 0),
  }
})()
const ICON_BUTTON = Layout.iconButtonCm
const COLUMN_GAP = Layout.gridCm
/** Play fills what Sky and Compose leave: 21.6 - 2 x 3 - 2 x 0.5 = 14.6 cm. */
const PLAY_W = CONTENT_W - 2 * ICON_BUTTON - 2 * COLUMN_GAP
/** Elapsed and total at the two ends of the scrub row ("1:36" measures 3.25 cm at the label size). */
const TIME_W = 3.5
const SCRUB = {w: CONTENT_W - 2 * TIME_W - 2 * COLUMN_GAP, trackH: 1.0, knob: 1.5}
/**
 * Issue ticks on the scrub track: thin, track height. UIKit's Slider draws
 * developer children last, so layering is by depth: the fill sits at z 0.01
 * and the knob at 0.015 (both write depth), and a tick between them shows over
 * the fill and hides under the knob.
 */
const TICK = {w: 0.12, h: SCRUB.trackH, z: 0.0125}
/** Glyphs sit in front of the button face. */
const GLYPH_Z = 0.3
/** Segmented control: two equal Ghost toggles filling the hairline track. */
const SEGMENT = {w: CONTENT_W / 2, h: ROW.segments}
/** Content sits in front of the Frame plate so they never z-fight. */
const CONTENT_Z_LIFT = 0.6
/** Gap between the title and the status pill. */
const PILL_GAP = 0.5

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
  @hint("Assets/_Prototype/Icons/icon_sparkle.svg, the AI glyph on Compose and the chooser's Sample row")
  iconSparkle: VectorComposite
  @input
  @hint("Assets/_Prototype/Icons/icon_idea.svg, the chooser's Your idea row")
  iconIdea: VectorComposite
  @input
  @hint("Assets/_Prototype/Icons/icon_logos.svg, the chooser's Logos row")
  iconLogos: VectorComposite
  @input
  @hint("Assets/_Prototype/Icons/icon_back.svg, Back on the Logos card")
  iconBack: VectorComposite
  @input
  @hint("Assets/_Prototype/Icons/icon_drone_dot.svg, before a tile's drone count")
  iconDroneDot: VectorComposite
  @input
  @hint("Assets/_Prototype/Materials/IconTint.mat, cloned to tint every glyph")
  iconMaterial: Material

  /**
   * DEV flag: Compose calls a function name that does not exist, so the real
   * call fails and the fallback plays. Read at each press (LEAF turns it on
   * for its run and off again). Off in the product.
   */
  @input devForceAiFailure: boolean = false

  private frame: Frame | null = null
  /** Row 1: the eyebrow, or a status for its hold time (the authored SceneLabel). */
  private sceneLabel: Text | null = null
  private titleLabel: Text | null = null
  private pill: StatusPill | null = null
  private elapsedLabel: Text | null = null
  private totalLabel: Text | null = null
  private playButton: Button | null = null
  private playContent: ElementContent | null = null
  private slider: Slider | null = null
  private skyButton: Button | null = null
  private composeButton: Button | null = null
  private composeObj: SceneObject | null = null
  private readonly chips = new Map<PresetId, Button>()
  /** The chips as a list, for the per-frame mirror of the player (no Map iterator per frame). */
  private readonly chipList: Array<{id: PresetId; button: Button}> = []
  /** The segments and their track: they recede together. */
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
   * Recede (1 -> 0.5 over the UI fade, with inputPaused): the segments (issue open or anything in the card slot),
   * Compose (issue open, Logos card), the scrub row (chooser, Logos card) and play (Logos card).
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
  private shownToken: TokenColorName = "textMuted"
  private shownTracked = true
  /** The eyebrow and title as last built, keyed by the player's cached heading and show. */
  private headingKey: unknown = null
  private headingShow: unknown = null
  private eyebrowText = ""
  private titleText = ""
  /** The pill as last built, keyed by the report it shows (and the check hold). */
  private pillKey: unknown = undefined
  private pillWaiting = false

  private hoverCount = 0
  private lastActivity = 0
  private fade: VisibilityGroup | null = null
  private opacity = 1
  private fadeFrom = 1
  private fadeTo = 1
  private fadeStart = 0
  /** Panel entry (220 ms fade, 0.96 -> 1 scale); 1 once done. */
  private introAt = -1
  private intro = 0
  private readonly introScale = new vec3(1, 1, 1)
  private presses = 0
  /**
   * U2 slide: the console is centered on the view axis while no card is open and slides to its shifted
   * place (CONSOLE_ZONE.shiftXCm, so it and the docked card are centered as one group) while one is,
   * over the UI fade with smoothstep. Only the host's local x moves (a transform); the cards are its
   * children and move with it. `slide` is 0 centered, 1 shifted.
   */
  private readonly hostPos = new vec3(0, 0, 0)
  private shiftedX = 0
  private slide = {level: 0, from: 0, to: 0, start: 0}
  private slideReady = false
  private readonly cardOpenChecks: Array<() => boolean> = []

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

  /** Row 1 as shown: the eyebrow, or a status during its hold (tests read this). */
  get statusText(): string {
    return this.sceneLabel ? this.sceneLabel.text : ""
  }

  /** True while row 1 shows a status instead of the eyebrow (tests read this). */
  get isShowingStatus(): boolean {
    return this.status !== null
  }

  /** The eyebrow as built for the current heading, shown or not (tests read this). */
  get eyebrow(): string {
    return this.eyebrowText
  }

  /** Row 2's title as shown (tests read this). */
  get title(): string {
    return this.titleLabel ? this.titleLabel.text : ""
  }

  /** The status pill as shown: its text and token (tests read this). */
  get pillState(): {text: string; token: TokenColorName | null} {
    return {text: this.pill ? this.pill.text : "", token: this.pill ? this.pill.token : null}
  }

  /** Elapsed and total as shown, "0:31 / 1:36" (tests read this). */
  get clockText(): string {
    return this.elapsedLabel && this.totalLabel ? Copy.clock(this.elapsedLabel.text, this.totalLabel.text) : ""
  }

  /** Issue tick times on the scrub track, seconds (tests read this). */
  get issueTickTimes(): number[] {
    return this.tickTimes.slice()
  }

  /** Opacity of the segments: 1, or 0.5 while an issue is open or the Compose chooser is up (tests read this). */
  get recedeLevel(): number {
    return this.chipRecede.level
  }

  /** Opacity of Compose: 1, or 0.5 while an issue is open or the Logos card is up (tests read this). */
  get composeRecedeLevel(): number {
    return this.composeRecede.level
  }

  /** Opacity of the scrub row: 1, or 0.5 while the chooser or the Logos card is up (tests read this). */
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
   * Shows a status on row 1 (in place of the eyebrow) for the status hold
   * time. With `queue`, it waits until the status before it has had its time.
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

  /** Another card docked in the card slot (the safety card) reports whether it is open; the console slides for it. */
  registerCardSlot(isOpen: () => boolean): void {
    this.cardOpenChecks.push(isOpen)
  }

  /** Console x now minus its shifted x, cm in StageRoot: 0 shifted, -shiftXCm centered (tests and fit logs read this). */
  get slideOffsetXCm(): number {
    return this.hostPos.x - this.shiftedX
  }

  /** 0 centered, 1 shifted left for an open card (tests read this). */
  get slideLevel(): number {
    return this.slide.level
  }

  /** True while the console is moving between its two places (the safety leader redraws then). */
  get isSliding(): boolean {
    return this.slide.level !== this.slide.to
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
    const icons = [this.iconPlay, this.iconPause, this.iconSky, this.iconSparkle, this.iconIdea, this.iconLogos, this.iconBack, this.iconDroneDot]
    if (!this.player || !this.audio || !this.font || icons.some((i) => !i) || !this.iconMaterial || !this.sky) {
      print(`${TAG} ERROR: an input is not wired (player, audio, sky, font, icons, icon material)`)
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
    this.frame = fixedFrame(panel, CONTENT_W, CONTENT_H, CONSOLE_ZONE.marginCm, (on) => this.hover(on), () => {
      // The panel chrome (hairline) was just added: the fade group must pick it up.
      this.fade?.refresh()
      print(`${TAG} frame ready: inner ${CONTENT_W} x ${CONTENT_H} cm, margin ${CONSOLE_ZONE.marginCm} cm, radius ${Layout.panelRadiusCm} cm`)
    })
    content.getTransform().setLocalPosition(new vec3(0, 0, CONTENT_Z_LIFT))
    const row = (obj: SceneObject, y: number) => obj.getTransform().setLocalPosition(new vec3(0, y, 0))
    const at = (obj: SceneObject, x: number) => obj.getTransform().setLocalPosition(new vec3(x, 0, 0))
    const left = -CONTENT_W / 2
    const d = this.eyeDistanceCm

    // Row 1: the eyebrow (or a status), full width.
    row(statusRow, ROW_Y.eyebrow)
    at(sceneLabelObj, 0)
    this.sceneLabel = lineText(sceneLabelObj, "label", "textMuted", d, CONTENT_W, ROW.eyebrow)
    Theme.styleEyebrowAt(this.sceneLabel, d)

    // Row 2: the scene title, and the status pill at the right edge.
    const titleRow = createChildSceneObjectWithParentLayer("TitleRow", content)
    row(titleRow, ROW_Y.title)
    const titleObj = createChildSceneObjectWithParentLayer("SceneTitle", titleRow)
    this.titleLabel = lineText(titleObj, "heading", "text", d, CONTENT_W, ROW.title)
    const pillObj = createChildSceneObjectWithParentLayer("StatusPill", titleRow)
    at(pillObj, CONTENT_W / 2)
    this.pill = new StatusPill(pillObj, Theme.capCm("label", d), d)

    // Row 3: Play (Primary capsule, icon and label), then Sky and Compose (3 cm round icon buttons).
    row(controlRow, ROW_Y.transport)
    at(playObj, left + PLAY_W / 2)
    this.buildPlay(playObj)
    at(skyObj, left + PLAY_W + COLUMN_GAP + ICON_BUTTON / 2)
    this.buildSky(skyObj)
    const composeObj = createChildSceneObjectWithParentLayer("Compose", controlRow)
    at(composeObj, CONTENT_W / 2 - ICON_BUTTON / 2)
    this.buildCompose(composeObj)

    // Row 4: elapsed, the scrub slider, total. ScrubColumn becomes the row (it recedes as one).
    scrubColumnObj.setParent(content)
    row(scrubColumnObj, ROW_Y.scrub)
    at(timeLabelObj, left + TIME_W / 2)
    this.elapsedLabel = lineText(timeLabelObj, "label", "textMuted", d, TIME_W, ROW.scrub, HorizontalAlignment.Left)
    at(scrubObj, 0)
    this.slider = this.buildSlider(scrubObj, SCRUB.w)
    this.tickRoot = createChildSceneObjectWithParentLayer("ScrubTicks", scrubObj)
    const totalObj = createChildSceneObjectWithParentLayer("TimeTotal", scrubColumnObj)
    at(totalObj, CONTENT_W / 2 - TIME_W / 2)
    this.totalLabel = lineText(totalObj, "label", "textMuted", d, TIME_W, ROW.scrub, HorizontalAlignment.Right)

    // Row 5: the segmented control, a hairline capsule track with two exclusive Ghost toggles.
    row(presetRow, ROW_Y.segments)
    const track = createChildSceneObjectWithParentLayer("SegmentTrack", presetRow)
    track.getTransform().setLocalPosition(new vec3(0, 0, -0.05))
    roundRect(track, CONTENT_W, ROW.segments, ROW.segments / 2, null, {token: "textMuted", opacity: 0.35, sizeCm: Layout.hairlineCm})
    this.chipObjs.push(track)
    const group = presetRow.createComponent(ToggleGroup.getTypeName()) as ToggleGroup
    const chipSpecs: Array<[PresetId, SceneObject, number]> = [
      ["opening", chipOpeningObj, -SEGMENT.w / 2],
      ["celebration", chipCelebrationObj, SEGMENT.w / 2],
    ]
    for (const [id, obj, x] of chipSpecs) {
      at(obj, x)
      const chip = this.segment(obj, PRESETS[id].title, id === this.player.presetId)
      group.registerToggleable(chip, id)
      chip.onTriggerUp.add(() => this.press(`preset ${id}`, () => this.player.load(id, true)))
      this.chips.set(id, chip)
      this.chipList.push({id, button: chip})
      this.chipObjs.push(obj)
    }

    // The prompt card (card slot) and the Compose flow (P4).
    this.card = new PromptCard(
      host,
      CONSOLE_ZONE.widthCm,
      this,
      this.font,
      {tick: () => this.tick(), hover: (on) => this.hover(on)},
      {
        material: this.iconMaterial,
        sparkle: this.iconSparkle,
        idea: this.iconIdea,
        logos: this.iconLogos,
        back: this.iconBack,
        droneDot: this.iconDroneDot,
      },
    )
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
    // The safety verdict lives on the status pill (UI polish): it follows the player's report every frame.
    // A runtime show loads before its check is done: no ticks and "Checking…" until its report arrives.
    this.player.onLoad((report) => {
      this.setTicks(report)
      this.clearStatus()
    })
    this.player.onReport((report) => this.setTicks(report))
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
    // The first show loaded before this subscription: show its ticks now.
    const first = this.player.safety
    if (first) {
      this.setTicks(first)
    }
    this.lastActivity = getTime()
    this.introAt = getTime()
    this.refresh()
    print(
      `${TAG} built: frame ${CONSOLE_ZONE.widthCm} x ${CONSOLE_ZONE.heightCm} cm, content ${CONTENT_W} x ${CONTENT_H} cm, ` +
        `rows ${ROW.eyebrow} + ${ROW.title} (${HEAD_GAP} cm) / ${ROW.transport} / ${ROW.scrub} / ${ROW.segments} cm, ${ROW_GAP} cm apart; ` +
        `6 targets (play ${PLAY_W} x ${ICON_BUTTON} cm, Sky and Compose ${ICON_BUTTON} cm, slider ${SCRUB.w} cm with a ${SCRUB.knob} cm knob, ` +
        `segments ${SEGMENT.w} x ${SEGMENT.h} cm); label cap ${Theme.capCm("label", d).toFixed(3)} cm ` +
        `(${Theme.capDeg("label")} deg at ${d.toFixed(1)} cm), heading cap ${Theme.capCm("heading", d).toFixed(3)} cm (${Theme.capDeg("heading")} deg)`,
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
    // Built at the shifted place, the farther of the two from the eye, so text sized for it is at least
    // its visual angle in both places; the first update moves it to the center (no card is open).
    t.setLocalPosition(center)
    t.setLocalRotation(quat.angleAxis(-tilt, vec3.right()))
    this.hostPos.x = center.x
    this.hostPos.y = center.y
    this.hostPos.z = center.z
    this.shiftedX = center.x
    this.eyeDistanceCm = eye.sub(center).length
    print(
      `${TAG} placed: center (${center.x.toFixed(2)}, ${center.y.toFixed(2)}, ${center.z.toFixed(2)}) cm in StageRoot, ` +
        `tilt ${((tilt * 180) / Math.PI).toFixed(1)} deg toward the start viewpoint, ${this.eyeDistanceCm.toFixed(1)} cm from it`,
    )
  }

  /** Play: the largest target, a UIKit Primary capsule with the media icon and its label. */
  private buildPlay(obj: SceneObject): void {
    const button = obj.createComponent(Button.getTypeName()) as Button
    button.setVariant({theme: "System3", shape: "Capsule", style: "Primary"})
    button.size = new vec3(PLAY_W, ICON_BUTTON, 1)
    button.initialize()
    const content = brandLabel(this, obj, Copy.play, Theme.textSize("label", this.eyeDistanceCm), this.font, Theme.fontWeight("label"))
    content.leadingIcon = this.iconPlay
    content.leadingIconSize = Layout.iconCm
    // U2: the most prominent control, never read as disabled: cue fill and border, text at full intensity.
    primaryStyle(button, content, "Play")
    this.wireFeedback(button)
    button.onTriggerUp.add(() => this.press("play/pause", () => this.player.togglePlay()))
    this.playButton = button
    this.playContent = content
  }

  /** Compose: a round 3 cm Secondary icon button with the sparkle glyph in `cue` (the AI glyph). */
  private buildCompose(obj: SceneObject): void {
    const button = this.iconButton(obj, false)
    button.onTriggerUp.add(() => this.press("compose", () => this.pressCompose()))
    this.composeButton = button
    this.composeObj = obj
    this.glyph(obj, "ComposeSparkle", this.iconSparkle, "cue")
  }

  /**
   * Sky (spec section 13, in place of Restart): a round 3 cm Secondary toggle
   * with the dome glyph in `text`. It is on while the swarm is in the sky.
   * The press shows the status at once: "Sky view · 175 m away" (the profile's distance) or "Table view".
   */
  private buildSky(obj: SceneObject): void {
    const button = this.iconButton(obj, true)
    button.onTriggerUp.add(() => this.press("sky", () => this.pressSky()))
    this.skyButton = button
    this.glyph(obj, "SkyDome", this.iconSky, "text")
  }

  /** One style for every icon button: UIKit System 3 Secondary, round, Layout.iconButtonCm. */
  private iconButton(obj: SceneObject, toggle: boolean): Button {
    const button = obj.createComponent(Button.getTypeName()) as Button
    button.setVariant({theme: "System3", shape: "Round", style: "Secondary"})
    if (toggle) {
      button.setIsToggleable(true)
    }
    button.size = new vec3(ICON_BUTTON, ICON_BUTTON, 1)
    button.initialize()
    this.wireFeedback(button)
    return button
  }

  private pressSky(): void {
    this.sky.toggle()
    this.flashStatus(this.sky.isSky ? Copy.skyView(this.sky.site.audienceDistanceM) : Copy.tableView, "text")
  }

  /** An original SVG glyph on a button, at the one icon size, tinted from a token. */
  private glyph(obj: SceneObject, name: string, icon: VectorComposite, token: TokenColorName): void {
    // A fade group that already exists must pick up the new glyph.
    iconGlyph(obj, name, icon, this.iconMaterial, token, Layout.iconCm, GLYPH_Z, () => this.fade?.refresh())
  }

  /** One segment of the segmented control: a UIKit Ghost capsule toggle filling half the track. */
  private segment(obj: SceneObject, label: string, on: boolean): Button {
    const button = obj.createComponent(Button.getTypeName()) as Button
    button.setVariant({theme: "System3", shape: "Capsule", style: "Ghost"})
    button.setIsToggleable(true)
    button.size = new vec3(SEGMENT.w, SEGMENT.h, 1)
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

  /** While composing every control pauses; while an issue is open the segments and Compose pause and recede. */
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
    // The chooser keeps Compose live (it closes the chooser) and pauses the segments.
    for (const chip of this.chips.values()) {
      chip.inputPaused = this.busy || this.issueOpen || mode !== "none"
    }
    if (this.composeButton) {
      this.composeButton.inputPaused = this.busy || this.issueOpen || logos
    }
    const dim = Intensity.consoleDimmed
    this.aimRecede(this.chipRecede, this.issueOpen || mode !== "none" ? dim : 1, "segments")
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
    print(
      `${TAG} press ${name} -> "${this.statusText}" / "${this.title}" [${this.pillState.text}] ${this.player.clock}` +
        `${this.player.isPlaying ? " playing" : " paused"}`,
    )
  }

  private hover(on: boolean): void {
    this.hoverCount = Math.max(0, this.hoverCount + (on ? 1 : -1))
    this.activity()
  }

  private activity(): void {
    this.lastActivity = getTime()
  }

  /** Eyebrow, title, pill, clock, icon and slider, right after any player change (well within 100 ms). */
  private refresh(): void {
    const p = this.player
    if (this.status && getTime() >= this.status.until) {
      const next = this.statusQueue.shift()
      this.status = next ? {...next, until: getTime() + Theme.MotionS.statusHold} : null
    }
    let rebaseline = this.refreshHeading()
    if (this.sceneLabel) {
      // Row 1: a status in its token and mixed case, or the eyebrow (caps, tracked, textMuted).
      const text = this.status ? this.status.text : this.eyebrowText
      const token: TokenColorName = this.status ? this.status.token : "textMuted"
      const tracked = this.status === null
      if (this.sceneLabel.text !== text) {
        this.sceneLabel.text = text
      }
      if (this.shownTracked !== tracked) {
        this.shownTracked = tracked
        this.sceneLabel.letterSpacing = tracked ? Theme.EYEBROW_LETTER_SPACING : 0
      }
      if (this.shownToken !== token) {
        this.shownToken = token
        this.sceneLabel.textFill.color = Theme.color(token)
        rebaseline = true
      }
    }
    rebaseline = this.refreshPill() || rebaseline
    if (rebaseline) {
      // The fade group replays the colors it captured; rebaseline after a tint change.
      this.fade?.refresh()
    }
    const ends = p.clockEnds
    if (this.elapsedLabel && this.elapsedLabel.text !== ends.elapsed) {
      this.elapsedLabel.text = ends.elapsed
    }
    if (this.totalLabel && this.totalLabel.text !== ends.total) {
      this.totalLabel.text = ends.total
    }
    if (this.playContent && this.shownPlaying !== p.isPlaying) {
      this.shownPlaying = p.isPlaying
      this.playContent.leadingIcon = p.isPlaying ? this.iconPause : this.iconPlay
      this.playContent.text = p.isPlaying ? Copy.pause : Copy.play
    }
    // Mirror the player: `isOn` is a silent set. `toggle()` is explicit, and the
    // group (all-off not allowed) would turn the last segment back on while a dev
    // show that has no segment is loaded.
    // Index loop over a list made once: iterating the Map made an iterator and a pair per chip every frame.
    // Sky is on while the swarm is in the sky (or on its way); a silent set, like the segments.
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

  /**
   * Eyebrow and title from the player's heading, rebuilt only when it changes
   * (the player caches it per segment). The show title is fitted into the
   * eyebrow and the scene title beside the pill with "…", never shrunk.
   */
  private refreshHeading(): boolean {
    const p = this.player
    const heading = p.heading
    const show = p.compiled
    if (heading === this.headingKey && show === this.headingShow) {
      return false
    }
    this.headingKey = heading
    this.headingShow = show
    const cap = Theme.capCm("label", this.eyeDistanceCm)
    const showCaps = show ? show.title.toUpperCase() : ""
    const tail = heading.where ? ` · ${heading.where}` : ""
    const measure = (s: string) => trackedWidthCm(s + tail, cap, Typography.eyebrowTracking)
    this.eyebrowText = show ? Copy.eyebrow(fitLabel(showCaps, CONTENT_W, measure), heading.where) : ""
    this.fitTitle()
    return false
  }

  /** The title in what the pill leaves of row 2. SemiBold runs about 4 % wider than the Medium metrics. */
  private fitTitle(): void {
    if (!this.titleLabel) {
      return
    }
    const cap = Theme.capCm("heading", this.eyeDistanceCm)
    const room = CONTENT_W - (this.pill ? this.pill.widthCm + PILL_GAP : 0)
    const title = fitLabel(this.player.heading.title, room, (s) => 1.04 * labelWidthCm(s, cap))
    if (this.titleText !== title) {
      this.titleText = title
      this.titleLabel.text = title
    }
  }

  /**
   * The pill shows the loaded show's verdict: "Checking…" (warn) while its check
   * runs or playback waits for it, "N issues" (conflict, N issue groups, as on
   * Fix all) or "Safe · 1.52 m" (safe, the card number rule).
   */
  private refreshPill(): boolean {
    if (!this.pill) {
      return false
    }
    const p = this.player
    const report = p.safety
    const waiting = p.isWaitingForCheck
    if (report === this.pillKey && waiting === this.pillWaiting) {
      return false
    }
    this.pillKey = report
    this.pillWaiting = waiting
    let changed: boolean
    if (waiting || !report) {
      changed = this.pill.set(Copy.checking, "warn")
    } else if (report.issues.length > 0) {
      changed = this.pill.set(Copy.pillIssues(groupIssues(report).length), "conflict")
    } else {
      changed = this.pill.set(Copy.pillSafe(report.closestPassM, report.limits.minSeparationM), "safe")
    }
    // The pill's width changed: the title gets what is left.
    this.fitTitle()
    return changed
  }

  private update(): void {
    if (!this.slider) {
      return
    }
    this.refresh()
    this.updateSlide()
    this.updateIntro()
    this.updateDim()
    this.updateRecede()
    this.card?.update()
  }

  /** U2: centered while no card is open, shifted left while one is; 220 ms smoothstep between. */
  private updateSlide(): void {
    if (!this.slideReady) {
      // First frame after the build: every card is closed; take the centered place at once.
      this.slideReady = true
      this.slide.level = 0
      this.slide.to = 0
      this.applySlide()
      print(`${TAG} slide: centered at x ${this.hostPos.x.toFixed(2)} cm; shifted place x ${this.shiftedX.toFixed(2)} cm while a card is open`)
      return
    }
    let open = this.card !== null && this.card.isVisible
    for (let i = 0; i < this.cardOpenChecks.length && !open; i++) {
      open = this.cardOpenChecks[i]()
    }
    const target = open ? 1 : 0
    const now = getTime()
    if (target !== this.slide.to) {
      this.slide.from = this.slide.level
      this.slide.to = target
      this.slide.start = now
      print(`${TAG} slide ${open ? "left (a card opened)" : "to center (the card closed)"}`)
    }
    if (this.stepRecede(this.slide, now)) {
      this.applySlide()
    }
  }

  private applySlide(): void {
    this.hostPos.x = this.shiftedX * this.slide.level
    this.getSceneObject().getTransform().setLocalPosition(this.hostPos)
  }

  /** Panel entry: 220 ms fade and 0.96 -> 1 scale, smoothstep, once after the build. */
  private updateIntro(): void {
    if (this.introAt < 0 || this.intro >= 1) {
      return
    }
    const k = smoothstep((getTime() - this.introAt) / Theme.MotionS.uiFade)
    this.intro = k
    const s = Theme.MotionS.uiScaleFrom + (1 - Theme.MotionS.uiScaleFrom) * k
    this.introScale.x = s
    this.introScale.y = s
    this.getSceneObject().getTransform().setLocalScale(this.introScale)
    this.fadeGroup().opacity = this.opacity * k
  }

  /**
   * Segments (issue open or chooser up) and Compose (issue open): 50 %, through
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
    group.opacity = this.opacity * this.intro
  }
}
