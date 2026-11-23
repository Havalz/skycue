// SafetyView (spec v1, sections 3 and 6, P3).
//
// Appears only while an issue is raised (ShowPlayer.onIssue):
//   - a ring at the worst location, in `conflict`, pulsing at 1.2 Hz
//     (intensity and scale; it recedes by intensity, never by darkening),
//   - the low two-note tone from that same spot (AudioCues, spatial),
//   - a thin `cue` leader line from the ring to the card,
//   - the card, docked to the console's right edge in the same tilted plane:
//     three lines of issue copy and one fix button matching the issue type.
// The card fades in over 180 ms with a 0.96 -> 1 scale (theme motion).
//
// Pressing the fix button applies the fix (ShowPlayer.applyActiveFix: partial
// recompile and recheck), then one green ripple (600 ms, `safe`) and the chime
// play at the ring, and the show plays on. The status row says
// "Fixed · closest pass …" (ConsoleUI).
//
// The ring and the leader line are additive vertex-color ribbons drawn with
// a per-view clone of the BlueprintLine material; their intensity is the
// clone's baseColor. The card hosts are authored in the scene under
// Console > SafetyCard and found by name.

import {Button} from "UIKit.lspkg/Scripts/Components/Button/Button"
import {type ElementContent} from "UIKit.lspkg/Scripts/Components/Content/ElementContent"
import {VisibilityGroup} from "UIKit.lspkg/Scripts/Utility/VisibilityGroup"

import {type FixResult} from "../Core/Fixes"
import {type SafetyIssue} from "../Core/Safety"
import {Copy, Layout, type TokenColorName, smoothstep} from "../Core/Tokens"
import {CM_PER_M} from "../Core/Venue"
import {AudioCues} from "./AudioCues"
import {CONSOLE_ZONE, ConsoleUI} from "./ConsoleUI"
import {type RaisedIssue, ShowPlayer} from "./ShowPlayer"
import * as Theme from "./SkycueTheme"
import {START_VIEWPOINT_LOCAL} from "./StagePlacement"
import {FlexAlign, FlexDirection, brandLabel, findChild, fixedFrame, flex, item} from "./UiLayout"
import {RibbonMesh} from "./VenueBlueprint"

const TAG = "[SafetyView]"

/**
 * Card docked right of the console, top edges aligned, cm. It is 1 cm taller
 * than the console so the three label lines get 1.7 cm rows (about 1.1 em
 * leading at the label size) above the 3 cm fix button: 3 x 1.7 + 3 x 0.1 + 3
 * = 8.4 of the 8.5 cm inner height.
 */
export const CARD = {
  widthCm: 12,
  heightCm: Layout.consoleHeightCm + 1,
  gapCm: 0.5,
  marginCm: Layout.paddingCm,
  line: 1.7,
  rowGap: 0.1,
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

@component
export class SafetyView extends BaseScriptComponent {
  @input player: ShowPlayer
  @input audio: AudioCues
  @input console: ConsoleUI
  /** The Swarm object: show-space meters map to its local cm. */
  @input swarm: SceneObject
  /** Additive vertex-color line material (BlueprintLine.mat); cloned per element. */
  @input lineMaterial: Material

  @input
  @hint("Assets/_Prototype/Fonts/RethinkSans-Variable.ttf, for the fix button label")
  font: Font

  private ring: SceneObject | null = null
  private ringMat: Material | null = null
  private ripple: SceneObject | null = null
  private rippleMat: Material | null = null
  private leader: SceneObject | null = null
  private leaderVisual: RenderMeshVisual | null = null
  private leaderMat: Material | null = null

  private card: SceneObject | null = null
  private cardGroup: VisibilityGroup | null = null
  private lines: Text[] = []
  private fixObj: SceneObject | null = null
  private fixButton: Button | null = null
  private fixContent: ElementContent | null = null
  private cardReady = false
  private cardDistanceCm = 98

  private shown: RaisedIssue | null = null
  private ringWorld = new vec3(0, 0, 0)
  private shownAt = -1
  private hideAt = -1
  private rippleAt = -1
  private fixes = 0

  onAwake(): void {
    this.createEvent("OnStartEvent").bind(() => this.start())
    this.createEvent("UpdateEvent").bind(() => this.update())
  }

  /** True while the ring, leader and card are visible (tests read this). */
  get isShowing(): boolean {
    return this.shown !== null
  }

  /** The issue on the card, or null (tests read this). */
  get issue(): SafetyIssue | null {
    return this.shown ? this.shown.shown : null
  }

  /** Card lines as shown (tests read this). */
  get cardText(): string[] {
    return this.lines.map((t) => t.text)
  }

  /** Fix button label, or "" when the issue has no fix (tests read this). */
  get fixLabel(): string {
    return this.fixContent && this.fixObj && this.fixObj.enabled ? this.fixContent.text : ""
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

    this.buildCard(card, panel, content, [headline, value, limit], fixObj)

    this.player.onIssue((issue) => (issue ? this.show(issue) : this.hide()))
    this.player.onFix((fix) => this.resolved(fix))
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

  private buildCard(card: SceneObject, panel: SceneObject, content: SceneObject, lineObjs: SceneObject[], fixObj: SceneObject): void {
    // Docked to the console's right edge, top aligned, in the console's tilted plane.
    const x = CONSOLE_ZONE.widthCm / 2 + CARD.gapCm + CARD.widthCm / 2
    card.getTransform().setLocalPosition(new vec3(x, (CONSOLE_ZONE.heightCm - CARD.heightCm) / 2, 0))
    const eye = this.eyeWorld()
    this.cardDistanceCm = eye.distance(card.getTransform().getWorldPosition())
    this.logFit(card)

    fixedFrame(panel, CARD_INNER_W, CARD_INNER_H, CARD.marginCm, (on) => this.console.noteHover(on), () => {
      this.cardReady = true
    })
    content.getTransform().setLocalPosition(new vec3(0, 0, CONTENT_Z_LIFT))
    const column = flex(content, FlexDirection.Column, CARD_INNER_W, CARD_INNER_H, 0)
    column.alignItems = FlexAlign.Stretch
    column.rowGap = CARD.rowGap
    const tokens: TokenColorName[] = ["conflict", "text", "textMuted"]
    this.lines = lineObjs.map((o, i) => {
      const t = o.createComponent("Component.Text") as Text
      Theme.styleTextAt(t, "label", tokens[i], this.cardDistanceCm)
      t.horizontalAlignment = HorizontalAlignment.Left
      t.verticalAlignment = VerticalAlignment.Center
      t.horizontalOverflow = HorizontalOverflow.Shrink
      t.verticalOverflow = VerticalOverflow.Overflow
      t.layoutRect = Rect.create(-CARD_INNER_W / 2, CARD_INNER_W / 2, -CARD.line / 2, CARD.line / 2)
      return t
    })

    const button = fixObj.createComponent(Button.getTypeName()) as Button
    button.setVariant({theme: "System3", shape: "Capsule", style: "Primary"})
    button.size = new vec3(FIX_BUTTON.w, FIX_BUTTON.h, 1)
    button.initialize()
    this.fixContent = brandLabel(this, fixObj, Copy.respace, Theme.textSize("label", this.cardDistanceCm), this.font, Theme.fontWeight("label"))
    button.onTriggerDown.add(() => {
      this.audio.playTick()
      this.console.notePress()
    })
    button.onHoverEnter.add(() => this.console.noteHover(true))
    button.onHoverExit.add(() => this.console.noteHover(false))
    button.onTriggerUp.add(() => this.pressFix())
    this.fixButton = button

    column.addItems([
      ...lineObjs.map((o) => item(o, CARD_INNER_W, CARD.line)),
      item(fixObj, FIX_BUTTON.w, FIX_BUTTON.h),
    ])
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
    const corners = [
      new vec3(CARD.widthCm / 2, CARD.heightCm / 2, 0),
      new vec3(CARD.widthCm / 2, -CARD.heightCm / 2, 0),
    ].map((c) => toLocal.multiplyPoint(w.multiplyPoint(c)).sub(eye))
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
    this.ringWorld = this.showToWorld(issue.location)
    const eye = this.eyeWorld()
    for (const o of [this.ring, this.ripple as SceneObject]) {
      const t = o.getTransform()
      t.setWorldPosition(this.ringWorld)
      t.setWorldRotation(quat.lookAt(eye.sub(this.ringWorld).normalize(), vec3.up()))
      t.setLocalScale(vec3.one())
    }
    this.ring.enabled = true

    // Card copy: three lines and one fix button matching the issue type.
    const copy =
      issue.type === "density"
        ? Copy.tooDenseLines(issue.value, issue.limit)
        : issue.type === "speed"
          ? Copy.tooFastLines(issue.value, issue.limit)
          : Copy.outOfBoundsLines(issue.value)
    copy.forEach((line, i) => (this.lines[i].text = line))
    if (this.fixObj && this.fixContent) {
      this.fixObj.enabled = issue.fix !== null
      this.fixContent.text = issue.fix === "slowDown" ? Copy.slowDown : Copy.respace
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

  private pressFix(): void {
    if (!this.shown) {
      return
    }
    const fix = this.player.applyActiveFix()
    if (!fix) {
      print(`${TAG} fix pressed, but the issue has no fix`)
    }
  }

  private resolved(fix: FixResult): void {
    this.fixes++
    // ShowPlayer cleared the issue just before this (onIssue(null) -> hide()).
    if (this.ripple && this.rippleMat) {
      this.ripple.getTransform().setWorldPosition(this.ringWorld)
      this.ripple.enabled = true
      this.rippleAt = getTime()
    }
    this.audio.playChime()
    print(`${TAG} resolved: ${fix.change}; ripple and chime`)
  }

  private drawLeader(): void {
    if (!this.leaderVisual || !this.card) {
      return
    }
    const toLocal = this.getSceneObject().getTransform().getInvertedWorldTransform()
    const cardW = this.card.getTransform().getWorldTransform()
    // Anchor: the card's left edge, at the headline row.
    const anchorLocalY = CARD.heightCm / 2 - CARD.marginCm - CARD.line / 2
    const anchor = cardW.multiplyPoint(new vec3(-CARD.widthCm / 2, anchorLocalY, CONTENT_Z_LIFT))
    const dir = anchor.sub(this.ringWorld).normalize()
    const from = this.ringWorld.add(dir.uniformScale(RING.radiusCm * (1 + RING.pulseScale) + 0.2))
    const a = toLocal.multiplyPoint(from)
    const b = toLocal.multiplyPoint(anchor)
    const viewer = toLocal.multiplyPoint(this.eyeWorld())
    const mesh = new RibbonMesh({x: viewer.x, y: viewer.y, z: viewer.z})
    mesh.segment({x: a.x, y: a.y, z: a.z}, {x: b.x, y: b.y, z: b.z}, LEADER.widthCm, vec4.one())
    this.leaderVisual.mesh = mesh.finish()
  }

  private update(): void {
    const now = getTime()
    // Card and leader: fade in over the UI fade with a 0.96 -> 1 scale; fade out on hide.
    if (this.card && this.cardGroup) {
      let k = -1
      if (this.shown && this.shownAt >= 0) {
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
        this.card.getTransform().setLocalScale(new vec3(s, s, 1))
        if (this.leaderMat) {
          this.leaderMat.mainPass.baseColor = Theme.light("cue", LEADER.intensity * k)
        }
      }
    }
    // Ring pulse: 1.2 Hz in intensity and scale.
    if (this.shown && this.ring && this.ringMat) {
      const p = 0.5 - 0.5 * Math.cos(2 * Math.PI * Theme.MotionS.conflictPulseHz * (now - this.shownAt))
      this.ringMat.mainPass.baseColor = Theme.light("conflict", RING.intensityMin + (1 - RING.intensityMin) * p)
      const s = 1 + RING.pulseScale * p
      this.ring.getTransform().setLocalScale(new vec3(s, s, 1))
    }
    // Resolve ripple: one green ring growing and fading out over 600 ms.
    if (this.rippleAt >= 0 && this.ripple && this.rippleMat) {
      const k = smoothstep((now - this.rippleAt) / Theme.MotionS.resolveRipple)
      const s = 1 + (RIPPLE_SCALE - 1) * k
      this.ripple.getTransform().setLocalScale(new vec3(s, s, 1))
      this.rippleMat.mainPass.baseColor = Theme.light("safe", 1 - k)
      if (k >= 1) {
        this.rippleAt = -1
        this.ripple.enabled = false
      }
    }
    // The card is built enabled so UIKit can initialize it; hide it once ready.
    if (this.cardReady && !this.shown && this.hideAt < 0 && this.card && this.card.enabled && this.shownAt < 0) {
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
