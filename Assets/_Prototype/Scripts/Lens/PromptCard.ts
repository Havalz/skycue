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
// It is not interactive. It gives way at once when a safety card needs the
// slot.
//
// Built at runtime under the console host; UIKit's Frame draws the plate.

import {VisibilityGroup} from "UIKit.lspkg/Scripts/Utility/VisibilityGroup"
import {createChildSceneObjectWithParentLayer} from "UIKit.lspkg/Scripts/Utility/SceneUtilities"

import {Layout, type TokenColorName, smoothstep} from "../Core/Tokens"
import * as Theme from "./SkycueTheme"
import {START_VIEWPOINT_LOCAL} from "./StagePlacement"
import {fixedFrame} from "./UiLayout"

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
} as const
const INNER_W = PROMPT_CARD.widthCm - 2 * PROMPT_CARD.marginCm
const INNER_H = PROMPT_CARD.heightCm - 2 * PROMPT_CARD.marginCm
const CONTENT_Z_LIFT = 0.6

export class PromptCard {
  private card: SceneObject | null = null
  private group: VisibilityGroup | null = null
  /** Reused for the per-frame fade scale. */
  private readonly scale = new vec3(1, 1, 1)
  private headline: Text | null = null
  private body: Text | null = null
  private headlineToken: TokenColorName = "warn"
  private ready = false
  private visible = false
  private shownAt = -1
  private hideAt = -1
  private holdUntil = -1
  private distanceCm = 98

  /**
   * @param consoleHost - The console's SceneObject (child of StageRoot); the card is built under it.
   * @param consoleWidthCm - Console width, to dock the card at its right edge.
   */
  constructor(
    private readonly consoleHost: SceneObject,
    private readonly consoleWidthCm: number,
  ) {}

  /** True while the card is shown or fading in (tests read this). */
  get isVisible(): boolean {
    return this.visible
  }

  /** The card's text as shown: [headline, body] (tests read this). */
  get text(): string[] {
    return [this.headline ? this.headline.text : "", this.body ? this.body.text : ""]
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
    this.body.verticalOverflow = VerticalOverflow.Overflow
    this.body.lineSpacing = PROMPT_CARD.lineSpacing
    this.layoutBody(false)
    this.logFit()
    print(
      `${TAG} built: ${PROMPT_CARD.widthCm} x ${PROMPT_CARD.heightCm} cm (inner ${INNER_W} x ${INNER_H}), docked ` +
        `${PROMPT_CARD.gapCm} cm right of the console, text for ${this.distanceCm.toFixed(1)} cm`,
    )
  }

  /** The active prompt, quoted, while the AI composes. Stays until hideAfter or hideNow. */
  showPrompt(prompt: string): void {
    this.setText("", `“${prompt}”`, "warn", false)
    this.holdUntil = Infinity
    this.appear()
  }

  /** A two-line message (the AI fallback): headline in `token`, the rest muted. */
  showMessage(headline: string, detail: string, token: TokenColorName): void {
    this.setText(headline, detail, token, true)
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
    // Built enabled so UIKit can initialize the Frame; hidden once ready.
    if (this.ready && !this.visible && this.hideAt < 0 && this.shownAt < 0 && this.card.enabled) {
      this.card.enabled = false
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

  private setText(headline: string, body: string, token: TokenColorName, withHeadline: boolean): void {
    if (!this.headline || !this.body) {
      return
    }
    this.headline.text = headline
    this.body.text = body
    this.body.textFill.color = Theme.color(withHeadline ? "textMuted" : "text")
    if (this.headlineToken !== token) {
      this.headlineToken = token
      this.headline.textFill.color = Theme.color(token)
    }
    this.layoutBody(withHeadline)
    // The fade group replays the colors it captured; rebaseline after a tint change.
    this.group?.refresh()
  }

  /** The body fills the card, or the space under the headline row. */
  private layoutBody(underHeadline: boolean): void {
    if (!this.body) {
      return
    }
    const top = INNER_H / 2 - (underHeadline ? PROMPT_CARD.headlineCm : 0)
    this.body.layoutRect = Rect.create(-INNER_W / 2, INNER_W / 2, -INNER_H / 2, top)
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
