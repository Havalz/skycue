// SafetyView (spec v1, sections 3 and 6, P3 and the P3 review).
//
// Appears while an issue is raised (ShowPlayer.onIssue):
//   - a ring at the worst location, in `conflict`, pulsing at 1.2 Hz
//     (intensity and scale; it recedes by intensity, never by darkening),
//   - the low two-note tone from that same spot (AudioCues, spatial),
//   - a thin `cue` leader line from the ring to the card,
//   - the card, right of the console in the same tilted plane, with the
//     console's height so their top and bottom edges align, in the shared
//     panel style (UI polish: 23 x 14 cm, 1.2 cm padding, the shared corner
//     radius and cue hairline): the eyebrow "SAFETY", the headline ("Too
//     dense" in `conflict`, 0.9 deg SemiBold), the detail as one meta line
//     ("0.1 m apart · min 1.5 m", textMuted; broken at its own separators
//     only when it is wider than the card) and the one fix button, full
//     width in UIKit's Primary style: "Respace" or "Slow down", or "Fix all ·
//     N" when the show has N > 1 issue groups (P4 review). Every issue the
//     checker can raise has a fix, so the button is always there.
// The card fades in over 220 ms with a 0.96 -> 1 scale (theme motion).
//
// Pressing the fix button swaps in the prepared fix (ShowPlayer.applyActiveFix),
// then one green ripple (600 ms, `safe`) and the chime play at the ring, the
// leader fades with the ripple, and the show plays on. The same card turns to
// "Fixed" (in `safe`) with the result and its cost ("Closest 1.58 m · 69 of
// 300 lit", "Peak 4.8 m/s · show +23 s", after Fix all the total cost
// "Closest 1.57 m · show +25 s") and no button. It stays until the
// next scene begins, or until a scrub, restart or preset change.
//
// "Fixed" only when the show has zero issues (decision after the P4 review).
// A fix that leaves issues turns the card to "Partly fixed" (in `warn`), then
// "N issues left · <worst value>", with no button; there is no ripple and no
// chime, and the ring moves to the worst issue left and keeps pulsing, with
// its tone from there. That card stays until another show loads or Compose.
//
// The ring and the leader line are additive vertex-color ribbons drawn with
// a per-view clone of the BlueprintLine material; their intensity is the
// clone's baseColor. The card hosts are authored in the scene under
// Console > SafetyCard and found by name.
//
// Sky view (spec section 13): the ring sits at the real issue location in the
// sky, at its true depth, with a constant visual diameter of about 2 deg
// (blended from the table size during the lift); the conflict tone moves with
// it (direction only: AudioCues has the distance effect off). The leader is
// world-space geometry from the ring at its true depth to the card on the
// console, tapered so its visual width stays constant (0.047 deg) along its
// length. Because the ring and the leader are real 3D geometry at the
// drones' depth, each eye's projection of them matches the drones in that
// eye: they stay locked in both eyes without any per-eye work. SkyView moves
// the swarm in LateUpdate and calls followSky() in the same pass, so the ring
// never lags the drones by a frame. The card and its fix work as on the table.

import {Button} from "UIKit.lspkg/Scripts/Components/Button/Button"
import {type ElementContent} from "UIKit.lspkg/Scripts/Components/Content/ElementContent"
import {createChildSceneObjectWithParentLayer} from "UIKit.lspkg/Scripts/Utility/SceneUtilities"
import {VisibilityGroup} from "UIKit.lspkg/Scripts/Utility/VisibilityGroup"

import type {CompiledShow} from "../Core/Compiler"
import {type FixResult, cardAfterFix} from "../Core/Fixes"
import {labelWidthCm} from "../Core/LabelWidth"
import {type SafetyIssue} from "../Core/Safety"
import {Copy, Layout, type TokenColorName, smoothstep} from "../Core/Tokens"
import {Sky, blendedSize} from "../Core/SiteProfile"
import {CM_PER_M} from "../Core/Venue"
import {AudioCues} from "./AudioCues"
import {CONSOLE_ZONE, ConsoleUI} from "./ConsoleUI"
import {type RaisedIssue, ShowPlayer} from "./ShowPlayer"
import * as Theme from "./SkycueTheme"
import {SkyView} from "./SkyView"
import {START_VIEWPOINT_LOCAL} from "./StagePlacement"
import {lineText, primaryStyle} from "./PanelKit"
import {brandLabel, findChild, fixedFrame} from "./UiLayout"
import {RibbonMesh} from "./VenueBlueprint"

const TAG = "[SafetyView]"

/**
 * Card docked right of the console with the console's height, so top and
 * bottom edges align, cm (UI polish: the shared card size and padding). The
 * heading block (eyebrow 1.5 cm over the 2 cm headline) is the console's, then
 * the meta line(s) 1.5 cm each, and the 3 cm fix button at the bottom, full
 * width. The meta is one line when it fits the 20.6 cm inner width at the
 * label size ("0.1 m apart · min 1.5 m" 17.4 cm); a longer one ("Closest
 * 1.58 m · 69 of 300 lit", 21.5 cm) breaks at its own separators. The text
 * never shrinks below the label size.
 */
export const CARD = {
  widthCm: Layout.cardWidthCm,
  heightCm: Layout.consoleHeightCm,
  gapCm: Layout.cardGapCm,
  marginCm: Layout.paddingCm,
  eyebrow: 1.5,
  headline: 2.0,
  line: 1.5,
} as const
const CARD_INNER_W = CARD.widthCm - 2 * CARD.marginCm
const CARD_INNER_H = CARD.heightCm - 2 * CARD.marginCm
const FIX_BUTTON = {w: CARD_INNER_W, h: Layout.primaryButtonMinHeightCm}
const CONTENT_Z_LIFT = 0.6

/** Conflict ring: radius and stroke in cm (about 4.5 m and 0.4 m at 1:250). */
const RING = {radiusCm: 1.8, strokeCm: 0.15, segments: 48, pulseScale: 0.12, intensityMin: 0.6}
/** Resolve ripple grows to this scale while fading out. */
const RIPPLE_SCALE = 2.6
const LEADER = {widthCm: 0.08, intensity: 0.85}
/** Sky view leader: segments, spaced so each covers about the same visual angle (distance grows geometrically). */
const SKY_LEADER_SEGMENTS = 48

@component
export class SafetyView extends BaseScriptComponent {
  @input player: ShowPlayer
  @input audio: AudioCues
  @input console: ConsoleUI
  /** The Swarm object: show-space meters map to its local cm. */
  @input swarm: SceneObject
  /** Additive vertex-color line material (BlueprintLine.mat); cloned per element. */
  @input lineMaterial: Material
  /** Sky view: the ring, leader and tone follow the swarm into the sky (spec section 13). */
  @input sky: SkyView

  @input
  @hint("Assets/_Prototype/Fonts/RethinkSans-Variable.ttf, for the fix button label")
  font: Font

  private ring: SceneObject | null = null
  /** Reused every frame by the fade, pulse and ripple, so they allocate nothing. */
  private readonly cardScale = new vec3(1, 1, 1)
  private readonly ringScale = new vec3(1, 1, 1)
  private readonly rippleScale = new vec3(1, 1, 1)
  private readonly leaderColor = new vec4(0, 0, 0, 1)
  private readonly ringColor = new vec4(0, 0, 0, 1)
  private readonly rippleColor = new vec4(0, 0, 0, 1)
  private ringMat: Material | null = null
  private ripple: SceneObject | null = null
  private rippleMat: Material | null = null
  private leader: SceneObject | null = null
  private leaderVisual: RenderMeshVisual | null = null
  private leaderMat: Material | null = null

  private card: SceneObject | null = null
  private cardGroup: VisibilityGroup | null = null
  private eyebrowText: Text | null = null
  private headlineText: Text | null = null
  private metaText: Text | null = null
  private headlineToken: TokenColorName = "conflict"
  /** The card copy as logical lines: [headline, ...detail split at its separators] (tests read this). */
  private copyLines: string[] = []
  private fixObj: SceneObject | null = null
  private fixButton: Button | null = null
  private fixContent: ElementContent | null = null
  private cardReady = false
  private cardDistanceCm = 98

  private shown: RaisedIssue | null = null
  /** The Fixed card: scene index it belongs to (it hides when another scene begins). */
  private fixedScene: number | null = null
  /** The Partly fixed card: the worst issue left, where the ring stays. */
  private partialIssue: SafetyIssue | null = null
  private ringWorld = new vec3(0, 0, 0)
  /** Ring and ripple size factor: 1 on the table, a constant visual size in the sky. */
  private ringK = 1
  /** Last pulse scale, so a sky follow keeps the pulse. */
  private pulseNow = 1
  /** The leader's ends as last drawn, world cm (tests read them). */
  private leaderFrom = new vec3(0, 0, 0)
  private leaderTo = new vec3(0, 0, 0)
  private shownAt = -1
  private hideAt = -1
  private rippleAt = -1
  /** The issue the resolve ripple plays at (it follows the swarm in the sky). */
  private lastRippleIssue: SafetyIssue | null = null
  private fixes = 0
  private wasSliding = false

  onAwake(): void {
    this.createEvent("OnStartEvent").bind(() => this.start())
    this.createEvent("UpdateEvent").bind(() => this.update())
    // U2: the console (and this card) slides; the leader's card end follows after every update has run.
    this.createEvent("LateUpdateEvent").bind(() => this.followSlide())
  }

  /** True while the ring, leader and card are visible for a raised issue (tests read this). */
  get isShowing(): boolean {
    return this.shown !== null
  }

  /** True while the card shows the Fixed state (tests read this). */
  get isFixedCard(): boolean {
    return this.fixedScene !== null
  }

  /** True while the card shows the Partly fixed state (tests read this). */
  get isPartlyFixedCard(): boolean {
    return this.partialIssue !== null
  }

  /** True while the conflict ring is on (tests read this). */
  get isRingOn(): boolean {
    return this.ring !== null && this.ring.enabled
  }

  /** The ring's place in show meters while it is on, or null (tests read this). */
  get ringIssue(): SafetyIssue | null {
    return this.partialIssue ?? (this.shown ? this.shown.shown : null)
  }

  /** The issue on the card, or null (tests read this). */
  get issue(): SafetyIssue | null {
    return this.shown ? this.shown.shown : null
  }

  /**
   * The card copy as lines (tests read this): the headline, then the detail
   * split at its separators. The detail shows as one meta line when it fits.
   */
  get cardText(): string[] {
    return this.copyLines.slice()
  }

  /** Fix button label, or "" when the issue has no fix (tests read this). */
  get fixLabel(): string {
    return this.fixContent && this.fixObj && this.fixObj.enabled ? this.fixContent.text : ""
  }

  /** The ring's center, world cm (tests read this). */
  get ringWorldPosition(): vec3 {
    return this.ringWorld
  }

  /** The ring's radius as drawn now (without the pulse), world cm (tests read this). */
  get ringRadiusWorldCm(): number {
    return RING.radiusCm * this.ringK
  }

  /** The leader line's ends as last drawn (ring side, card side), world cm (tests read this). */
  get leaderEnds(): [vec3, vec3] {
    return [this.leaderFrom, this.leaderTo]
  }

  /** True while the leader line is drawn (tests read this). */
  get isLeaderOn(): boolean {
    return this.leader !== null && this.leader.enabled
  }

  /** Fixes applied from the card since start (tests read this). */
  get fixCount(): number {
    return this.fixes
  }

  // ------------------------------------------------------------ build

  private start(): void {
    if (!this.player || !this.audio || !this.console || !this.swarm || !this.lineMaterial || !this.font) {
      print(`${TAG} ERROR: an input is not wired (player, audio, console, swarm, lineMaterial, font)`)
      return
    }
    const consoleHost = this.console.getSceneObject()
    const card = findChild(consoleHost, "SafetyCard")
    const names = ["CardPanel", "CardContent", "CardHeadline", "CardValue", "CardLimit", "CardFix"]
    const nodes = card ? names.map((n) => findChild(card, n)) : []
    if (!card || nodes.length !== names.length || nodes.some((n) => n === null)) {
      print(`${TAG} ERROR: card hosts missing in the scene (Console > SafetyCard > CardPanel, CardContent, lines, CardFix)`)
      return
    }
    const [panel, content, headline, value, limit, fixObj] = nodes as SceneObject[]
    this.card = card
    this.fixObj = fixObj

    this.ring = this.ribbonObject("ConflictRing", (m) => circle(m, RING.radiusCm, RING.strokeCm, RING.segments))
    this.ringMat = this.materialOf(this.ring)
    this.ripple = this.ribbonObject("ResolveRipple", (m) => circle(m, RING.radiusCm, RING.strokeCm, RING.segments))
    this.rippleMat = this.materialOf(this.ripple)
    this.leader = this.ribbonObject("LeaderLine", null)
    this.leaderVisual = this.leader.getComponent("Component.RenderMeshVisual") as RenderMeshVisual
    this.leaderMat = this.materialOf(this.leader)
    for (const o of [this.ring, this.ripple, this.leader]) {
      o.enabled = false
    }

    // UI polish: the detail is one meta line (CardValue); CardLimit stays empty, the eyebrow is made at runtime.
    limit.enabled = false
    this.buildCard(card, panel, content, headline, value, fixObj)

    this.player.onIssue((issue) => (issue ? this.show(issue) : this.hide()))
    if (this.sky) {
      this.sky.onPose(() => this.followSky())
    }
    this.player.onFix((fix, before, raised) => this.resolved(fix, before, raised))
    // The Fixed card leaves on a scrub, restart or preset change.
    this.player.onSeek(() => this.dismissFixed("scrub or restart"))
    this.player.onLoad(() => {
      this.dismissFixed("show loaded")
      this.dismissPartial("show loaded")
    })
    // U2: the console slides left while this card is open (fading in, shown, Fixed or Partly fixed).
    this.console.registerCardSlot(() => this.shown !== null || this.fixedScene !== null || this.partialIssue !== null)
    // ...and when Compose begins, so the prompt card has the slot.
    this.console.onComposeStart(() => {
      this.dismissFixed("Compose pressed")
      this.dismissPartial("Compose pressed")
    })
    print(
      `${TAG} ready: ring ${RING.radiusCm} cm at ${Theme.MotionS.conflictPulseHz} Hz, card ${CARD.widthCm} x ${CARD.heightCm} cm ` +
        `docked ${CARD.gapCm} cm right of the console, card text for ${this.cardDistanceCm.toFixed(1)} cm`,
    )
  }

  /** A child object with a ribbon mesh and its own clone of the line material. */
  private ribbonObject(name: string, draw: ((m: RibbonMesh) => void) | null): SceneObject {
    const obj = global.scene.createSceneObject(name)
    obj.setParent(this.getSceneObject())
    const rmv = obj.createComponent("Component.RenderMeshVisual") as RenderMeshVisual
    rmv.mainMaterial = this.lineMaterial.clone()
    if (draw) {
      // Drawn in the XY plane with the viewer on +Z; the object then faces the eye.
      const mesh = new RibbonMesh({x: 0, y: 0, z: 1000})
      draw(mesh)
      rmv.mesh = mesh.finish()
    }
    return obj
  }

  private materialOf(obj: SceneObject): Material {
    return (obj.getComponent("Component.RenderMeshVisual") as RenderMeshVisual).mainMaterial
  }

  private buildCard(card: SceneObject, panel: SceneObject, content: SceneObject, headlineObj: SceneObject, metaObj: SceneObject, fixObj: SceneObject): void {
    // Docked to the console's right edge, top and bottom edges aligned, in the console's tilted plane.
    const x = CONSOLE_ZONE.widthCm / 2 + CARD.gapCm + CARD.widthCm / 2
    card.getTransform().setLocalPosition(new vec3(x, (CONSOLE_ZONE.heightCm - CARD.heightCm) / 2, 0))
    const eye = this.eyeWorld()
    this.cardDistanceCm = eye.distance(card.getTransform().getWorldPosition())
    const d = this.cardDistanceCm
    // The console host is placed after this card is built; measure the fit on the next frame.
    const fit = this.createEvent("DelayedCallbackEvent")
    fit.bind(() => this.logFit(card))
    fit.reset(0)

    fixedFrame(panel, CARD_INNER_W, CARD_INNER_H, CARD.marginCm, (on) => this.console.noteHover(on), () => {
      this.cardReady = true
      this.cardGroup?.refresh()
    })
    content.getTransform().setLocalPosition(new vec3(0, 0, CONTENT_Z_LIFT))
    const top = CARD_INNER_H / 2
    const eyebrowObj = createChildSceneObjectWithParentLayer("CardEyebrow", content)
    eyebrowObj.getTransform().setLocalPosition(new vec3(0, top - CARD.eyebrow / 2, 0))
    this.eyebrowText = lineText(eyebrowObj, "label", "textMuted", d, CARD_INNER_W, CARD.eyebrow)
    Theme.styleEyebrowAt(this.eyebrowText, d)
    this.eyebrowText.text = Copy.eyebrowSafety
    headlineObj.getTransform().setLocalPosition(new vec3(0, top - CARD.eyebrow - CARD.headline / 2, 0))
    this.headlineText = lineText(headlineObj, "heading", this.headlineToken, d, CARD_INNER_W, CARD.headline)
    // Meta: one or two lines from the top of its row, left aligned, never shrunk.
    const metaTop = top - CARD.eyebrow - CARD.headline
    metaObj.getTransform().setLocalPosition(new vec3(0, 0, 0))
    const meta = metaObj.createComponent("Component.Text") as Text
    Theme.styleTextAt(meta, "label", "textMuted", d)
    meta.horizontalAlignment = HorizontalAlignment.Left
    meta.verticalAlignment = VerticalAlignment.Top
    meta.horizontalOverflow = HorizontalOverflow.Overflow
    meta.verticalOverflow = VerticalOverflow.Overflow
    meta.lineSpacing = 0.77
    meta.layoutRect = Rect.create(-CARD_INNER_W / 2, CARD_INNER_W / 2, metaTop - 2 * CARD.line - 0.5, metaTop)
    this.metaText = meta

    fixObj.getTransform().setLocalPosition(new vec3(0, -CARD_INNER_H / 2 + FIX_BUTTON.h / 2, 0))
    const button = fixObj.createComponent(Button.getTypeName()) as Button
    button.setVariant({theme: "System3", shape: "Capsule", style: "Primary"})
    button.size = new vec3(FIX_BUTTON.w, FIX_BUTTON.h, 1)
    button.initialize()
    this.fixContent = brandLabel(this, fixObj, Copy.respace, Theme.textSize("label", d), this.font, Theme.fontWeight("label"))
    // U2: the fix is the most prominent control on the card: cue fill and border, text at full intensity.
    primaryStyle(button, this.fixContent, "Fix")
    button.onTriggerDown.add(() => {
      this.audio.playTick()
      this.console.notePress()
    })
    button.onHoverEnter.add(() => this.console.noteHover(true))
    button.onHoverExit.add(() => this.console.noteHover(false))
    button.onTriggerUp.add(() => this.pressFix())
    this.fixButton = button
  }

  /** Horizontal and vertical angles of the card's far corners from the start pose at 0 and -20 deg gaze. */
  private logFit(card: SceneObject): void {
    const stage = this.getSceneObject().getParent()
    if (!stage) {
      return
    }
    const toLocal = stage.getTransform().getInvertedWorldTransform()
    const w = card.getTransform().getWorldTransform()
    const eye = new vec3(START_VIEWPOINT_LOCAL.x, START_VIEWPOINT_LOCAL.y, START_VIEWPOINT_LOCAL.z)
    // The card only shows with the console at its shifted place (U2 slide): measure it there.
    const slide = new vec3(this.console.slideOffsetXCm, 0, 0)
    const corners = [
      new vec3(CARD.widthCm / 2, CARD.heightCm / 2, 0),
      new vec3(CARD.widthCm / 2, -CARD.heightCm / 2, 0),
    ].map((c) => toLocal.multiplyPoint(w.multiplyPoint(c)).sub(slide).sub(eye))
    const report = (gazeDeg: number): string => {
      const g = (gazeDeg * Math.PI) / 180
      const f = new vec3(0, Math.sin(g), -Math.cos(g))
      const u = new vec3(0, Math.cos(g), Math.sin(g))
      const deg = (r: number) => ((r * 180) / Math.PI).toFixed(1)
      return corners
        .map((v) => `(${deg(Math.atan2(v.x, v.dot(f)))}, ${deg(Math.atan2(v.dot(u), v.dot(f)))})`)
        .join(" ")
    }
    print(`${TAG} card far corners (horizontal, vertical) deg: gaze 0 ${report(0)}; gaze -20 ${report(-20)}; view half-angles 16.0 x 18.5`)
  }

  // ------------------------------------------------------------ behavior

  private show(raised: RaisedIssue): void {
    if (!this.ring || !this.leader || !this.card) {
      return
    }
    const issue = raised.shown
    this.shown = raised
    this.fixedScene = null
    this.partialIssue = null
    this.placeRing(issue)

    // Card copy: the headline, the detail on two lines, and one fix button matching the issue type.
    const [headline, detail] =
      issue.type === "density"
        ? [Copy.tooDenseHeadline, Copy.tooDense(issue.value, issue.limit)]
        : issue.type === "speed"
          ? [Copy.tooFastHeadline, Copy.tooFast(issue.value, issue.limit)]
          : [Copy.outOfBoundsHeadline, Copy.outOfBounds(issue.value)]
    const copy = [headline, ...Copy.cardLines(detail)]
    this.setLines(copy, "conflict")
    if (this.fixObj && this.fixContent) {
      this.fixObj.enabled = issue.fix !== null
      this.fixContent.text = raised.groups > 1 ? Copy.fixAll(raised.groups) : issue.fix === "slowDown" ? Copy.slowDown : Copy.respace
    }
    this.card.enabled = true
    this.drawLeader()
    this.leader.enabled = true
    if (!this.cardGroup) {
      this.cardGroup = new VisibilityGroup(this.card)
    }
    this.shownAt = getTime()
    this.hideAt = -1
    this.audio.playConflictAt(this.ringWorld)
    print(
      `${TAG} showing ${issue.type} card "${copy.join(" / ")}"${issue.fix ? ` with ${this.fixContent?.text}` : " (no fix)"}; ring at ` +
        `(${this.ringWorld.x.toFixed(1)}, ${this.ringWorld.y.toFixed(1)}, ${this.ringWorld.z.toFixed(1)}) cm world`,
    )
  }

  private hide(): void {
    if (!this.shown) {
      return
    }
    this.shown = null
    this.audio.stopConflict()
    if (this.ring) {
      this.ring.enabled = false
    }
    this.hideAt = getTime()
  }

  /** Puts the ring (and the ripple) at an issue's location, facing the eye, and turns it on. */
  private placeRing(issue: SafetyIssue): void {
    if (!this.ring) {
      return
    }
    this.poseRing(issue)
    this.ring.getTransform().setLocalScale(this.setScale(this.ringScale, this.ringK))
    ;(this.ripple as SceneObject).getTransform().setLocalScale(this.setScale(this.rippleScale, this.ringK))
    this.ring.enabled = true
  }

  /** Ring and ripple at an issue's location, facing the eye, with the size factor for the sky. */
  private poseRing(issue: SafetyIssue): void {
    this.ringWorld = this.showToWorld(issue.location)
    this.ringK = this.ringSizeK(issue)
    const eye = this.eyeWorld()
    const facing = quat.lookAt(eye.sub(this.ringWorld).normalize(), vec3.up())
    for (const o of [this.ring as SceneObject, this.ripple as SceneObject]) {
      const t = o.getTransform()
      t.setWorldPosition(this.ringWorld)
      t.setWorldRotation(facing)
    }
  }

  /**
   * 1 on the table. During the lift and in the sky, the factor that blends the
   * ring's table visual size into a constant Sky.ringAngleDeg diameter at its
   * real distance.
   */
  private ringSizeK(issue: SafetyIssue): number {
    const sky = this.sky
    const u = sky ? sky.progress : 0
    if (!sky || u <= 0) {
      return 1
    }
    const eye = sky.eyeWorld
    const local = new vec3(issue.location.x * CM_PER_M, issue.location.y * CM_PER_M, issue.location.z * CM_PER_M)
    const tableDist = eye.distance(sky.tableWorldPoint(local))
    const nowDist = eye.distance(this.ringWorld)
    return blendedSize(2 * RING.radiusCm, tableDist, Sky.ringAngleDeg, nowDist, u) / (2 * RING.radiusCm)
  }

  /**
   * SkyView moved the swarm (LateUpdate, before rendering): the ring, the
   * ripple, the tone and the leader follow in the same pass.
   */
  private followSky(): void {
    const issue = this.ringIssue
    const rippling = this.rippleAt >= 0
    if (!issue && !rippling) {
      return
    }
    if (issue) {
      this.poseRing(issue)
      this.ring?.getTransform().setLocalScale(this.setScale(this.ringScale, this.pulseNow * this.ringK))
      this.audio.moveConflictTo(this.ringWorld)
    } else if (this.ripple && this.lastRippleIssue) {
      this.ringWorld = this.showToWorld(this.lastRippleIssue.location)
      this.ringK = this.ringSizeK(this.lastRippleIssue)
      this.ripple.getTransform().setWorldPosition(this.ringWorld)
    }
    if (this.leader && this.leader.enabled) {
      this.drawLeader()
    }
  }

  /** Hides the Partly fixed card (fade out) with its ring and tone. */
  private dismissPartial(why: string): void {
    if (this.partialIssue === null) {
      return
    }
    this.partialIssue = null
    this.audio.stopConflict()
    if (this.ring) {
      this.ring.enabled = false
    }
    this.hideAt = getTime()
    print(`${TAG} Partly fixed card hidden: ${why}`)
  }

  /** Hides the Fixed card (fade out). */
  private dismissFixed(why: string): void {
    if (this.fixedScene === null) {
      return
    }
    this.fixedScene = null
    this.hideAt = getTime()
    print(`${TAG} Fixed card hidden: ${why}`)
  }

  /**
   * Writes the card: the headline in `headlineToken`, the detail as one meta
   * line when it fits the card, else broken at its separators. `lines` is
   * [headline, ...detail split at its separators]. Rebaselines the fade group after a tint change.
   */
  private setLines(lines: string[], headlineToken: TokenColorName): void {
    this.copyLines = lines.slice()
    if (this.headlineText) {
      this.headlineText.text = lines[0] ?? ""
    }
    if (this.metaText) {
      const detail = lines.slice(1)
      const one = detail.join(" · ")
      const fits = labelWidthCm(one, Theme.capCm("label", this.cardDistanceCm)) <= CARD_INNER_W
      this.metaText.text = fits ? one : detail.join("\n")
    }
    if (this.headlineText && this.headlineToken !== headlineToken) {
      this.headlineToken = headlineToken
      this.headlineText.textFill.color = Theme.color(headlineToken)
      this.cardGroup?.refresh()
    }
  }

  private pressFix(): void {
    if (!this.shown) {
      return
    }
    const computing = this.player.isFixComputing
    const fix = this.player.applyActiveFix()
    if (!fix && computing) {
      // ShowPlayer applies it the moment it is ready; resolved() then runs as usual.
      return
    }
    if (!fix) {
      print(`${TAG} ERROR: fix pressed, but the issue has no fix`)
    }
  }

  private resolved(fix: FixResult, before: CompiledShow, raised: RaisedIssue): void {
    this.fixes++
    // The issue is still raised here; ShowPlayer clears it right after (hide() then sees no issue).
    this.shown = null
    this.audio.stopConflict()
    const card = cardAfterFix(before, raised.shown, fix)
    if (card.partial && card.worst) {
      // Issues left: never "Fixed". No ripple and no chime; the ring moves to the worst issue left.
      const copy = [card.headline, ...Copy.cardLines(card.detail)]
      this.setLines(copy, "warn")
      if (this.fixObj) {
        this.fixObj.enabled = false
      }
      this.partialIssue = card.worst
      this.placeRing(card.worst)
      this.drawLeader()
      this.audio.playConflictAt(this.ringWorld)
      this.hideAt = -1
      print(
        `${TAG} partly fixed: ${fix.change}; card "${copy.join(" / ")}", no button; ring on the worst issue left ` +
          `(${card.worst.type} ${card.worst.value.toFixed(2)} at ${card.worst.time.toFixed(2)} s)`,
      )
      return
    }
    if (this.ring) {
      this.ring.enabled = false
    }
    if (this.ripple && this.rippleMat) {
      this.lastRippleIssue = raised.shown
      this.ripple.getTransform().setWorldPosition(this.ringWorld)
      this.ripple.enabled = true
      this.rippleAt = getTime()
    }
    this.audio.playChime()
    // The same card turns to Fixed, with the result and its cost, and no button.
    const copy = [card.headline, ...Copy.cardLines(card.detail)]
    this.setLines(copy, "safe")
    if (this.fixObj) {
      this.fixObj.enabled = false
    }
    this.fixedScene = this.player.sceneIndexNow
    this.hideAt = -1
    print(`${TAG} resolved: ${fix.change}; ripple and chime; card "${copy.join(" / ")}" until scene ${this.fixedScene + 1} ends`)
  }

  /** Redraws the leader while the console slides (and once on the frame it stops). */
  private followSlide(): void {
    const sliding = this.console.isSliding
    if ((sliding || this.wasSliding) && this.leader && this.leader.enabled) {
      this.drawLeader()
    }
    this.wasSliding = sliding
  }

  private drawLeader(): void {
    if (!this.leaderVisual || !this.card) {
      return
    }
    const toLocal = this.getSceneObject().getTransform().getInvertedWorldTransform()
    const cardW = this.card.getTransform().getWorldTransform()
    // Anchor: the card's left edge, at the headline row.
    const anchorLocalY = CARD.heightCm / 2 - CARD.marginCm - CARD.eyebrow - CARD.headline / 2
    const anchor = cardW.multiplyPoint(new vec3(-CARD.widthCm / 2, anchorLocalY, CONTENT_Z_LIFT))
    const dir = anchor.sub(this.ringWorld).normalize()
    const from = this.ringWorld.add(dir.uniformScale((RING.radiusCm * (1 + RING.pulseScale) + 0.2) * this.ringK))
    this.leaderFrom = from
    this.leaderTo = anchor
    const a = toLocal.multiplyPoint(from)
    const b = toLocal.multiplyPoint(anchor)
    const eyeW = this.eyeWorld()
    const viewer = toLocal.multiplyPoint(eyeW)
    const mesh = new RibbonMesh({x: viewer.x, y: viewer.y, z: viewer.z})
    if (!this.sky || this.sky.progress <= 0) {
      mesh.segment({x: a.x, y: a.y, z: a.z}, {x: b.x, y: b.y, z: b.z}, LEADER.widthCm, vec4.one())
    } else {
      // Sky: one world-space line from the ring at its true depth to the card, tapered so every part
      // keeps the card end's visual width. Segment ends are spaced so their distance from the card grows
      // geometrically (each segment covers about the same visual angle), from the card (s = 0) to the ring.
      const cardDist = Math.max(1, viewer.distance(b))
      const length = a.distance(b)
      const n = SKY_LEADER_SEGMENTS
      let prev = b
      for (let i = 1; i <= n; i++) {
        const s = cardDist * (Math.pow(1 + length / cardDist, i / n) - 1)
        const next = b.add(a.sub(b).uniformScale(Math.min(1, s / length)))
        const mid = prev.add(next).uniformScale(0.5)
        const w = LEADER.widthCm * (viewer.distance(mid) / cardDist)
        mesh.segment({x: prev.x, y: prev.y, z: prev.z}, {x: next.x, y: next.y, z: next.z}, w, vec4.one())
        prev = next
      }
    }
    this.leaderVisual.mesh = mesh.finish()
  }

  /** Writes a uniform x/y scale (z 1) into a reused vector and returns it. */
  private setScale(v: vec3, s: number): vec3 {
    v.x = s
    v.y = s
    v.z = 1
    return v
  }

  private update(): void {
    const now = getTime()
    // The Fixed card stays until the next scene begins.
    if (this.fixedScene !== null && this.player.sceneIndexNow !== this.fixedScene) {
      this.dismissFixed(`next scene began (${this.player.label})`)
    }
    // Card and leader: fade in over the UI fade with a 0.96 -> 1 scale; fade out on hide.
    if (this.card && this.cardGroup) {
      let k = -1
      if ((this.shown || this.fixedScene !== null || this.partialIssue) && this.shownAt >= 0) {
        k = smoothstep((now - this.shownAt) / Theme.MotionS.uiFade)
      } else if (this.hideAt >= 0) {
        k = 1 - smoothstep((now - this.hideAt) / Theme.MotionS.uiFade)
        if (k <= 0) {
          this.hideAt = -1
          this.card.enabled = false
          if (this.leader) {
            this.leader.enabled = false
          }
        }
      }
      if (k >= 0) {
        this.cardGroup.opacity = k
        const s = Theme.MotionS.uiScaleFrom + (1 - Theme.MotionS.uiScaleFrom) * k
        this.card.getTransform().setLocalScale(this.setScale(this.cardScale, s))
        if (this.leaderMat && this.rippleAt < 0 && this.fixedScene === null) {
          this.leaderMat.mainPass.baseColor = Theme.lightInto(this.leaderColor, "cue", LEADER.intensity * k)
        }
      }
    }
    // Ring pulse: 1.2 Hz in intensity and scale (on a raised issue, or the worst issue a fix left).
    if ((this.shown || this.partialIssue) && this.ring && this.ringMat) {
      const p = 0.5 - 0.5 * Math.cos(2 * Math.PI * Theme.MotionS.conflictPulseHz * (now - this.shownAt))
      this.ringMat.mainPass.baseColor = Theme.lightInto(this.ringColor, "conflict", RING.intensityMin + (1 - RING.intensityMin) * p)
      const s = 1 + RING.pulseScale * p
      this.pulseNow = s
      this.ring.getTransform().setLocalScale(this.setScale(this.ringScale, s * this.ringK))
    }
    // Resolve ripple: one green ring growing and fading out over 600 ms; the leader fades with it.
    if (this.rippleAt >= 0 && this.ripple && this.rippleMat) {
      const k = smoothstep((now - this.rippleAt) / Theme.MotionS.resolveRipple)
      const s = 1 + (RIPPLE_SCALE - 1) * k
      this.ripple.getTransform().setLocalScale(this.setScale(this.rippleScale, s * this.ringK))
      this.rippleMat.mainPass.baseColor = Theme.lightInto(this.rippleColor, "safe", 1 - k)
      if (this.leaderMat) {
        this.leaderMat.mainPass.baseColor = Theme.lightInto(this.leaderColor, "cue", LEADER.intensity * (1 - k))
      }
      if (k >= 1) {
        this.rippleAt = -1
        this.ripple.enabled = false
        if (this.leader) {
          this.leader.enabled = false
        }
      }
    }
    // The card is built enabled so UIKit can initialize it; hide it once ready.
    if (
      this.cardReady &&
      !this.shown &&
      this.fixedScene === null &&
      !this.partialIssue &&
      this.hideAt < 0 &&
      this.card &&
      this.card.enabled &&
      this.shownAt < 0
    ) {
      this.card.enabled = false
    }
  }

  // ------------------------------------------------------------ helpers

  private showToWorld(m: {x: number; y: number; z: number}): vec3 {
    return this.swarm.getTransform().getWorldTransform().multiplyPoint(new vec3(m.x * CM_PER_M, m.y * CM_PER_M, m.z * CM_PER_M))
  }

  private eyeWorld(): vec3 {
    const stage = this.getSceneObject().getParent()
    const local = new vec3(START_VIEWPOINT_LOCAL.x, START_VIEWPOINT_LOCAL.y, START_VIEWPOINT_LOCAL.z)
    return stage ? stage.getTransform().getWorldTransform().multiplyPoint(local) : local
  }
}

/** A closed circle of `n` segments in the XY plane. */
function circle(mesh: RibbonMesh, r: number, stroke: number, n: number): void {
  const pts: Array<{x: number; y: number; z: number}> = []
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2
    pts.push({x: r * Math.cos(a), y: r * Math.sin(a), z: 0})
  }
  mesh.polyline(pts, stroke, vec4.one(), true)
}
