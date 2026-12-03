// PromptCard (spec v1, sections 3 and 8, P4).
//
// Shows the active sample prompt while the AI composes, and the AI fallback
// message. It sits in the card slot right of the console (where the safety
// card appears), in the console's tilted plane, with the console's height so
// the top and bottom edges align. 16 x 10.5 cm with the 1 cm padding: the
// longest sample prompt wraps to 5 lines at the label size on the 14 cm inner
// width (measured in Rethink Sans 500), and the right edge stays inside the
// view at -20 deg gaze (logged at build).
//
// The fallback copy "AI unavailable · playing Opening" is wider than the
// console's status row at the label size, so it shows here instead, broken at
// its own separator: "AI unavailable" in `warn`, "playing Opening" muted.
// The card fades in over the UI fade (0.96 -> 1 scale), holds, and fades out.
// It gives way at once when a safety card needs the slot.
//
// Compose chooser (decision after P5r): pressing Compose shows the chooser
// here: "Next: <sample title>" on one line, then two 14 x 3 cm buttons, "Use
// sample" and "Your idea". They are the only targets the card ever has, and
// they exist only while the chooser is up (the chips are paused then, so at
// most 6 targets are live). "Your idea" opens the system keyboard; while it is
// open the card shows "Your idea" and the latest typed words. A typed prompt
// can be 280 characters, more than the card holds at the label size, so the
// card shows its start (or, while typing, its end) cut at a word with "…";
// the whole prompt is what is sent.
//
// Typing counter (decision after P5t): while typing, a footer row counts the
// cleaned characters against the limit ("214 / 280", textMuted). Once the text
// is longer than 280, the footer reads "Trimmed to 280 characters" in warn
// before Done sends the cut text, so nothing is cut silently. The counter
// (7.4 cm) does not fit beside "Your idea" (7.2 cm) on the 14 cm headline row,
// and the notice (20.8 cm) wraps to two lines, so the footer sits at the bottom
// and the typed words above it keep 2 lines (counter) or 1 line (notice);
// the typed words shown are the end of what will be sent. Lens Text drops a
// line unless the first line's whole line box (1.302 em) plus the pitch of
// each further line fits its rect, so the body rect is sized by whole lines
// and the footer takes the rest of the card.
//
// Built at runtime under the console host; UIKit's Frame draws the plate.

import {Button} from "UIKit.lspkg/Scripts/Components/Button/Button"
import {VisibilityGroup} from "UIKit.lspkg/Scripts/Utility/VisibilityGroup"
import {createChildSceneObjectWithParentLayer} from "UIKit.lspkg/Scripts/Utility/SceneUtilities"

import {PROMPT_MAX_CHARS} from "../Core/ShowSpec"
import {Copy, Layout, type TokenColorName, smoothstep} from "../Core/Tokens"
import * as Theme from "./SkycueTheme"
import {START_VIEWPOINT_LOCAL} from "./StagePlacement"
import {brandLabel, fixedFrame} from "./UiLayout"

const TAG = "[PromptCard]"

export const PROMPT_CARD = {
  widthCm: 16,
  heightCm: Layout.consoleHeightCm,
  gapCm: 0.5,
  marginCm: Layout.paddingCm,
  /** Headline row of the fallback message. */
  headlineCm: 1.7,
  /** Line pitch about 1.0 em: Text.lineSpacing is a multiple of the font's 1.302 em line box. */
  lineSpacing: 0.77,
  /**
   * Composing card: a prompt longer than this shows its start with "…". 74 is the longest sample
   * (prompt 1), measured in P4 to fit 5 label-size lines with its quotes; every sample shows whole.
   */
  promptChars: 74,
  /** Typing card: the latest words between the headline and the one-line counter (2 lines of about 14). */
  typingChars: 28,
  typingLines: 2,
  /** Typing card over the limit: the latest words above the two-line "Trimmed to 280 characters" (1 line). */
  typingCharsTrimmed: 14,
  typingLinesTrimmed: 1,
  /** Chooser: the top line, then two full-width primary-size buttons. */
  chooserLineCm: 1.75,
  buttonCm: Layout.primaryButtonMinHeightCm,
} as const
const INNER_W = PROMPT_CARD.widthCm - 2 * PROMPT_CARD.marginCm
const INNER_H = PROMPT_CARD.heightCm - 2 * PROMPT_CARD.marginCm
const CONTENT_Z_LIFT = 0.6
/** Chooser rows share what is left of the inner height: (8.5 - 1.75 - 2 x 3) / 2 = 0.375 cm (at least 0.3). */
const CHOOSER_GAP = (INNER_H - PROMPT_CARD.chooserLineCm - 2 * PROMPT_CARD.buttonCm) / 2

/** Press and hover feedback for the card's buttons (the console's tick and activity). */
export interface CardFeedback {
  tick(): void
  hover(on: boolean): void
}

export type PromptCardMode = "hidden" | "prompt" | "message" | "chooser" | "typing"

/** Scene object names of the chooser's buttons (LEAF finds them by name). */
export const CHOOSER_NAMES = {useSample: "ComposeUseSample", yourIdea: "ComposeYourIdea"} as const

export class PromptCard {
  private card: SceneObject | null = null
  private group: VisibilityGroup | null = null
  /** Reused for the per-frame fade scale. */
  private readonly scale = new vec3(1, 1, 1)
  private headline: Text | null = null
  private body: Text | null = null
  private headlineToken: TokenColorName = "warn"
  private footer: Text | null = null
  private footerToken: TokenColorName = "textMuted"
  /** Body lines while typing (the footer takes the rest of the card); 0 = the body fills its space. */
  private bodyLines = 0
  /** Label line box and line pitch on this card, cm (set at build from the real distance). */
  private lineBoxCm = 2.16
  private linePitchCm = 1.67
  private ready = false
  private visible = false
  private shownAt = -1
  private hideAt = -1
  private holdUntil = -1
  private distanceCm = 98
  private mode: PromptCardMode = "hidden"
  private chooser: SceneObject | null = null
  private chooserLine: Text | null = null
  private useSampleButton: Button | null = null
  private yourIdeaButton: Button | null = null
  private readonly useSampleListeners: Array<() => void> = []
  private readonly yourIdeaListeners: Array<() => void> = []

  /**
   * @param consoleHost - The console's SceneObject (child of StageRoot); the card is built under it.
   * @param consoleWidthCm - Console width, to dock the card at its right edge.
   * @param owner - Hosts the label events (brandLabel).
   * @param font - The UI font for the button labels.
   * @param feedback - The console's tick and activity for the buttons.
   */
  constructor(
    private readonly consoleHost: SceneObject,
    private readonly consoleWidthCm: number,
    private readonly owner: BaseScriptComponent,
    private readonly font: Font,
    private readonly feedback: CardFeedback,
  ) {}

  /** True while the card is shown or fading in (tests read this). */
  get isVisible(): boolean {
    return this.visible
  }

  /** The card's text as shown: [headline, body] (tests read this). In the chooser: [top line, ""]. */
  get text(): string[] {
    if (this.mode === "chooser") {
      return [this.chooserLine ? this.chooserLine.text : "", ""]
    }
    return [this.headline ? this.headline.text : "", this.body ? this.body.text : ""]
  }

  /** The typing footer as shown: the counter or the trim notice, and its color token; "" when not typing (tests read this). */
  get footerText(): {text: string; token: TokenColorName} {
    const on = this.visible && this.mode === "typing" && this.footer !== null
    return {text: on ? this.footer!.text : "", token: this.footerToken}
  }

  /** What the card shows now (tests read this). */
  get shownMode(): PromptCardMode {
    return this.visible ? this.mode : "hidden"
  }

  /** The chooser's buttons that take input now, by scene object name (tests read this). */
  get liveTargets(): string[] {
    if (!this.visible || this.mode !== "chooser") {
      return []
    }
    const out: string[] = []
    if (this.useSampleButton && !this.useSampleButton.inputPaused) {
      out.push(CHOOSER_NAMES.useSample)
    }
    if (this.yourIdeaButton && !this.yourIdeaButton.inputPaused) {
      out.push(CHOOSER_NAMES.yourIdea)
    }
    return out
  }

  onUseSample(cb: () => void): void {
    this.useSampleListeners.push(cb)
  }

  onYourIdea(cb: () => void): void {
    this.yourIdeaListeners.push(cb)
  }

  build(): void {
    const card = createChildSceneObjectWithParentLayer("PromptCard", this.consoleHost)
    const panel = createChildSceneObjectWithParentLayer("PromptPanel", card)
    const content = createChildSceneObjectWithParentLayer("PromptContent", card)
    const headlineObj = createChildSceneObjectWithParentLayer("PromptHeadline", content)
    const bodyObj = createChildSceneObjectWithParentLayer("PromptBody", content)
    this.card = card

    const x = this.consoleWidthCm / 2 + PROMPT_CARD.gapCm + PROMPT_CARD.widthCm / 2
    card.getTransform().setLocalPosition(new vec3(x, 0, 0))
    this.distanceCm = this.eyeWorld().distance(card.getTransform().getWorldPosition())

    fixedFrame(panel, INNER_W, INNER_H, PROMPT_CARD.marginCm, () => {}, () => {
      this.ready = true
    })
    content.getTransform().setLocalPosition(new vec3(0, 0, CONTENT_Z_LIFT))

    this.headline = headlineObj.createComponent("Component.Text") as Text
    Theme.styleTextAt(this.headline, "label", this.headlineToken, this.distanceCm)
    this.headline.horizontalAlignment = HorizontalAlignment.Left
    this.headline.verticalAlignment = VerticalAlignment.Center
    this.headline.horizontalOverflow = HorizontalOverflow.Shrink
    this.headline.layoutRect = Rect.create(-INNER_W / 2, INNER_W / 2, INNER_H / 2 - PROMPT_CARD.headlineCm, INNER_H / 2)

    this.body = bodyObj.createComponent("Component.Text") as Text
    Theme.styleTextAt(this.body, "label", "text", this.distanceCm)
    this.body.horizontalAlignment = HorizontalAlignment.Left
    this.body.verticalAlignment = VerticalAlignment.Top
    this.body.horizontalOverflow = HorizontalOverflow.Wrap
    // A long typed prompt is cut to fit before it is set; Truncate is the safety net, so text never leaves the card.
    this.body.verticalOverflow = VerticalOverflow.Truncate
    this.body.lineSpacing = PROMPT_CARD.lineSpacing
    this.lineBoxCm = (Theme.capCm("label", this.distanceCm) / Theme.FONT_CAP_TO_EM) * Theme.FONT_LINE_BOX_EM
    this.linePitchCm = this.lineBoxCm * PROMPT_CARD.lineSpacing

    // The typing footer: label size, wraps (the notice takes two lines), never truncated so the notice always shows.
    const footerObj = createChildSceneObjectWithParentLayer("PromptFooter", content)
    this.footer = footerObj.createComponent("Component.Text") as Text
    Theme.styleTextAt(this.footer, "label", this.footerToken, this.distanceCm)
    this.footer.horizontalAlignment = HorizontalAlignment.Left
    this.footer.verticalAlignment = VerticalAlignment.Bottom
    this.footer.horizontalOverflow = HorizontalOverflow.Wrap
    this.footer.verticalOverflow = VerticalOverflow.Overflow
    this.footer.lineSpacing = PROMPT_CARD.lineSpacing
    footerObj.enabled = false

    this.layoutBody(false)
    this.buildChooser(content)
    this.logFit()
    print(
      `${TAG} built: ${PROMPT_CARD.widthCm} x ${PROMPT_CARD.heightCm} cm (inner ${INNER_W} x ${INNER_H}), docked ` +
        `${PROMPT_CARD.gapCm} cm right of the console, text for ${this.distanceCm.toFixed(1)} cm`,
    )
  }

  /** The active prompt, quoted, while the AI composes. Stays until hideAfter or hideNow. */
  showPrompt(prompt: string): void {
    this.setMode("prompt")
    this.setText("", `“${Copy.promptForCard(prompt, PROMPT_CARD.promptChars)}”`, "warn", false)
    this.holdUntil = Infinity
    this.appear()
  }

  /** A two-line message (the AI fallback): headline in `token`, the rest muted. */
  showMessage(headline: string, detail: string, token: TokenColorName): void {
    this.setMode("message")
    this.setText(headline, detail, token, true)
    this.holdUntil = Infinity
    this.appear()
  }

  /** The Compose chooser: the next sample's title, "Use sample" and "Your idea". Stays until replaced or hidden. */
  showChooser(sampleTitle: string): void {
    this.setMode("chooser")
    if (this.chooserLine) {
      this.chooserLine.text = Copy.nextSample(sampleTitle)
    }
    this.group?.refresh()
    this.holdUntil = Infinity
    this.appear()
  }

  /**
   * While the keyboard is open: "Your idea" in `cue`, then the latest typed words (or the hint), then the
   * counter ("214 / 280", textMuted), or "Trimmed to 280 characters" in warn once `chars` (the cleaned
   * length before the cut) is over the limit. `text` is the cleaned text as it would be sent.
   */
  showTyping(text: string, chars: number): void {
    if (this.mode !== "typing") {
      this.setMode("typing")
    }
    const over = chars > PROMPT_MAX_CHARS
    this.setFooter(over ? Copy.promptTrimmed(PROMPT_MAX_CHARS) : Copy.promptCount(chars, PROMPT_MAX_CHARS), over ? "warn" : "textMuted")
    this.bodyLines = over ? PROMPT_CARD.typingLinesTrimmed : PROMPT_CARD.typingLines
    const keep = over ? PROMPT_CARD.typingCharsTrimmed : PROMPT_CARD.typingChars
    const body = text.length > 0 ? `“${Copy.promptForCard(text, keep, true)}”` : Copy.typeHint
    // setText lays the body out above the footer and rebaselines the fade group after the tint changes.
    this.setText(Copy.yourIdea, body, "cue", text.length > 0 ? "text" : "textMuted")
    this.holdUntil = Infinity
    this.appear()
  }

  /** Fades out after `seconds`. */
  hideAfter(seconds: number): void {
    if (this.visible) {
      this.holdUntil = getTime() + seconds
    }
  }

  /** Fades out now (an issue card needs the slot, or a new state replaces it). */
  hideNow(): void {
    if (!this.visible) {
      return
    }
    this.visible = false
    this.holdUntil = -1
    this.hideAt = getTime()
    // The chooser's buttons stop taking input at once; they fade with the card.
    this.pauseButtons(true)
  }

  /** Per frame, from the owner's UpdateEvent. */
  update(): void {
    if (!this.card) {
      return
    }
    const now = getTime()
    if (this.visible && now >= this.holdUntil) {
      this.hideNow()
    }
    let k = -1
    if (this.visible && this.shownAt >= 0) {
      k = smoothstep((now - this.shownAt) / Theme.MotionS.uiFade)
    } else if (this.hideAt >= 0) {
      k = 1 - smoothstep((now - this.hideAt) / Theme.MotionS.uiFade)
      if (k <= 0) {
        this.hideAt = -1
        this.card.enabled = false
      }
    }
    if (k >= 0 && this.group) {
      this.group.opacity = k
      const s = Theme.MotionS.uiScaleFrom + (1 - Theme.MotionS.uiScaleFrom) * k
      // One vector reused every frame: the fade allocates nothing.
      this.scale.x = s
      this.scale.y = s
      this.card.getTransform().setLocalScale(this.scale)
    }
    // Built enabled so UIKit can initialize the Frame and the buttons; hidden once ready.
    if (this.ready && !this.visible && this.hideAt < 0 && this.shownAt < 0 && this.card.enabled) {
      this.card.enabled = false
      if (this.chooser && this.mode !== "chooser") {
        this.chooser.enabled = false
      }
    }
  }

  // ------------------------------------------------------------ internals

  private appear(): void {
    if (!this.card) {
      return
    }
    this.card.enabled = true
    if (!this.group) {
      this.group = new VisibilityGroup(this.card)
    }
    if (!this.visible) {
      this.shownAt = getTime()
    }
    this.visible = true
    this.hideAt = -1
  }

  /** Text rows for the prompt, message and typing modes; the chooser rows for the chooser. */
  private setMode(mode: PromptCardMode): void {
    this.mode = mode
    const chooser = mode === "chooser"
    if (this.chooser) {
      this.chooser.enabled = chooser
    }
    if (this.headline && this.body) {
      this.headline.getSceneObject().enabled = !chooser
      this.body.getSceneObject().enabled = !chooser
    }
    if (this.footer) {
      this.footer.getSceneObject().enabled = mode === "typing"
    }
    if (mode !== "typing") {
      this.bodyLines = 0
    }
    this.pauseButtons(!chooser)
    // The fade group must pick up what was just enabled.
    this.group?.refresh()
  }

  private pauseButtons(paused: boolean): void {
    if (this.useSampleButton) {
      this.useSampleButton.inputPaused = paused
    }
    if (this.yourIdeaButton) {
      this.yourIdeaButton.inputPaused = paused
    }
  }

  /**
   * The chooser: "Next: <title>" (label size, one line), then "Use sample" and
   * "Your idea", each 14 x 3 cm (primary size), 0.375 cm apart. UIKit System 3
   * Secondary capsules, so the fix button stays the only Primary on a card.
   */
  private buildChooser(content: SceneObject): void {
    const root = createChildSceneObjectWithParentLayer("PromptChooser", content)
    const lineObj = createChildSceneObjectWithParentLayer("ChooserNext", root)
    const line = lineObj.createComponent("Component.Text") as Text
    Theme.styleTextAt(line, "label", "textMuted", this.distanceCm)
    line.horizontalAlignment = HorizontalAlignment.Left
    line.verticalAlignment = VerticalAlignment.Center
    line.horizontalOverflow = HorizontalOverflow.Truncate
    line.verticalOverflow = VerticalOverflow.Overflow
    const top = INNER_H / 2
    line.layoutRect = Rect.create(-INNER_W / 2, INNER_W / 2, top - PROMPT_CARD.chooserLineCm, top)
    this.chooserLine = line

    const buttonY = (row: number): number =>
      top - PROMPT_CARD.chooserLineCm - CHOOSER_GAP - PROMPT_CARD.buttonCm / 2 - row * (PROMPT_CARD.buttonCm + CHOOSER_GAP)
    this.useSampleButton = this.chooserButton(root, CHOOSER_NAMES.useSample, Copy.useSample, buttonY(0), this.useSampleListeners)
    this.yourIdeaButton = this.chooserButton(root, CHOOSER_NAMES.yourIdea, Copy.yourIdea, buttonY(1), this.yourIdeaListeners)
    this.chooser = root
  }

  private chooserButton(parent: SceneObject, name: string, label: string, y: number, listeners: Array<() => void>): Button {
    const obj = createChildSceneObjectWithParentLayer(name, parent)
    obj.getTransform().setLocalPosition(new vec3(0, y, 0))
    const button = obj.createComponent(Button.getTypeName()) as Button
    button.setVariant({theme: "System3", shape: "Capsule", style: "Secondary"})
    button.size = new vec3(INNER_W, PROMPT_CARD.buttonCm, 1)
    button.initialize()
    brandLabel(this.owner, obj, label, Theme.textSize("label", this.distanceCm), this.font, Theme.fontWeight("label"))
    button.onTriggerDown.add(() => this.feedback.tick())
    button.onHoverEnter.add(() => this.feedback.hover(true))
    button.onHoverExit.add(() => this.feedback.hover(false))
    button.onTriggerUp.add(() => {
      if (this.visible && this.mode === "chooser") {
        listeners.forEach((cb) => cb())
      }
    })
    button.inputPaused = true
    return button
  }

  private setText(headline: string, body: string, token: TokenColorName, withHeadline: boolean | "text" | "textMuted"): void {
    if (!this.headline || !this.body) {
      return
    }
    this.headline.text = headline
    this.body.text = body
    this.body.textFill.color = Theme.color(withHeadline === true ? "textMuted" : withHeadline === false ? "text" : withHeadline)
    if (this.headlineToken !== token) {
      this.headlineToken = token
      this.headline.textFill.color = Theme.color(token)
    }
    this.layoutBody(withHeadline !== false)
    // The fade group replays the colors it captured; rebaseline after a tint change.
    this.group?.refresh()
  }

  /** The typing footer's text and color (the counter in textMuted, the trim notice in warn). */
  private setFooter(text: string, token: TokenColorName): void {
    if (!this.footer) {
      return
    }
    this.footer.text = text
    if (this.footerToken !== token) {
      this.footerToken = token
      this.footer.textFill.color = Theme.color(token)
    }
  }

  /**
   * The body fills the card, or the space under the headline row. While typing it holds exactly `bodyLines`
   * lines (the first line's whole line box plus the pitch of each further line, and 0.05 cm to spare), and the
   * footer, bottom-aligned, takes the rest of the card down to the inner edge.
   */
  private layoutBody(underHeadline: boolean): void {
    if (!this.body) {
      return
    }
    const top = INNER_H / 2 - (underHeadline ? PROMPT_CARD.headlineCm : 0)
    let bottom = -INNER_H / 2
    if (this.bodyLines > 0) {
      bottom = top - (this.lineBoxCm + (this.bodyLines - 1) * this.linePitchCm + 0.05)
      if (this.footer) {
        this.footer.layoutRect = Rect.create(-INNER_W / 2, INNER_W / 2, -INNER_H / 2, bottom)
      }
    }
    this.body.layoutRect = Rect.create(-INNER_W / 2, INNER_W / 2, bottom, top)
  }

  private eyeWorld(): vec3 {
    const stage = this.consoleHost.getParent()
    const local = new vec3(START_VIEWPOINT_LOCAL.x, START_VIEWPOINT_LOCAL.y, START_VIEWPOINT_LOCAL.z)
    return stage ? stage.getTransform().getWorldTransform().multiplyPoint(local) : local
  }

  /** Horizontal and vertical angles of the card's right corners from the start pose at 0 and -20 deg gaze. */
  private logFit(): void {
    const stage = this.consoleHost.getParent()
    if (!stage || !this.card) {
      return
    }
    const toLocal = stage.getTransform().getInvertedWorldTransform()
    const w = this.card.getTransform().getWorldTransform()
    const eye = new vec3(START_VIEWPOINT_LOCAL.x, START_VIEWPOINT_LOCAL.y, START_VIEWPOINT_LOCAL.z)
    const corners = [
      new vec3(PROMPT_CARD.widthCm / 2, PROMPT_CARD.heightCm / 2, 0),
      new vec3(PROMPT_CARD.widthCm / 2, -PROMPT_CARD.heightCm / 2, 0),
    ].map((c) => toLocal.multiplyPoint(w.multiplyPoint(c)).sub(eye))
    const report = (gazeDeg: number): string => {
      const g = (gazeDeg * Math.PI) / 180
      const f = new vec3(0, Math.sin(g), -Math.cos(g))
      const u = new vec3(0, Math.cos(g), Math.sin(g))
      const deg = (r: number) => ((r * 180) / Math.PI).toFixed(1)
      return corners.map((v) => `(${deg(Math.atan2(v.x, v.dot(f)))}, ${deg(Math.atan2(v.dot(u), v.dot(f)))})`).join(" ")
    }
    print(`${TAG} right corners (horizontal, vertical) deg: gaze 0 ${report(0)}; gaze -20 ${report(-20)}; view half-angles 16.0 x 18.5`)
  }
}
