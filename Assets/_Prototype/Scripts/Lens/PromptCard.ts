// PromptCard (spec v1, sections 3 and 8, P4, L1; restyled in the UI polish).
//
// Every card that shows in the slot right of the console, other than the
// safety card: the Compose chooser, the Logos gallery, the prompt while the
// AI composes, the typing card and short messages (the AI fallback, a
// rejected logo, logos unavailable). It sits in the console's tilted plane
// with the console's height, so top and bottom edges align, and uses the
// shared panel style (PanelKit): 23 x 16 cm (U2), 1.2 cm padding, the shared
// corner radius and cue hairline. Inner area 20.6 x 13.6 cm.
//
// Hierarchy, as on the console and the safety card:
//   eyebrow   caps, +12 % tracking, textMuted, label size  ("COMPOSE", "LOGOS")
//   headline  0.9 deg SemiBold in its state color         ("Composing…" warn,
//             "Your idea" cue, "AI unavailable" warn)
//   meta/body label size: the prompt (text), a message's detail (textMuted)
//
//   prompt    COMPOSE / "Composing…" / the quoted prompt (wraps; start cut with "…")
//   message   eyebrow / headline in its token / the detail, muted
//   typing    COMPOSE / "Your idea" (cue) / the latest typed words (or the
//             hint) / the counter ("214 / 280", textMuted) or "Trimmed to 280
//             characters" in warn at the bottom (decision after P5t)
//   chooser   COMPOSE, then a list of three equal 3.85 cm rows (UIKit Rectangle
//             Secondary buttons) filling the card: icon + title + one muted
//             line each, on one grid, 0.32 cm clear of each row's border (U2).
//             Sample (sparkle, the next sample prompt cut with "…"), Your idea
//             (pen, "Type a prompt"), Logos (logo grid, "Add a client logo finale").
//   logos     Back (3 cm round icon button) beside LOGOS and "From Snap Cloud",
//             then a 2 x 2 grid of LogoTileView tiles (10.05 x 4.8 cm, filling
//             the card to its bottom edge; U2): the preview of glowing gold
//             drone dots on top (60 % of the tile), the name below it.
//             Loading: dim placeholder tiles pulsing slowly (no input). Empty:
//             "No logos yet" over "Upload SVG files to the logos bucket".
//             Rejected tile: warn "Rejected" badge over its one-line reason
//             (cut with "…"; the whole reason shows on tap), no preview. The picked
//             tile shows a cue outline while the card leaves. Logos
//             unavailable is a message card ("Logos unavailable" / "the show
//             plays on") and the flow closes.
//
// Motion: the card enters with the panel motion (220 ms fade, 0.96 -> 1
// scale, smoothstep) and leaves the same way; list items (rows, tiles) stagger
// 30 ms; a hovered row or tile lifts 0.3 cm toward the eye. At most 6 targets
// are live with the console (the chooser's 3 rows, or 4 tiles and Back).
//
// A typed prompt can be 280 characters, more than the card holds at the label
// size, so the card shows its start (or, while typing, its end) cut at a word
// with "…"; the whole prompt is what is sent. Lens Text drops a line unless the
// first line's whole line box (1.302 em) plus the pitch of each further line
// fits its rect, so the typing body rect is sized by whole lines and the
// footer takes the rest of the card.
//
// Built at runtime under the console host; UIKit's Frame draws the plate.

import {Button} from "UIKit.lspkg/Scripts/Components/Button/Button"
import {VisibilityGroup} from "UIKit.lspkg/Scripts/Utility/VisibilityGroup"
import {createChildSceneObjectWithParentLayer} from "UIKit.lspkg/Scripts/Utility/SceneUtilities"

import {fitLabel, labelWidthCm} from "../Core/LabelWidth"
import {PROMPT_MAX_CHARS} from "../Core/ShowSpec"
import {type SvgLogoResult} from "../Core/SvgLogo"
import {Copy, Intensity, Layout, type TokenColorName, Typography, smoothstep} from "../Core/Tokens"
import {LOGO_TILE, LogoTileView} from "./LogoTileView"
import {HoverLift, iconGlyph, lineText} from "./PanelKit"
import * as Theme from "./SkycueTheme"
import {START_VIEWPOINT_LOCAL} from "./StagePlacement"
import {fixedFrame} from "./UiLayout"

const TAG = "[PromptCard]"

export const PROMPT_CARD = {
  widthCm: Layout.cardWidthCm,
  heightCm: Layout.consoleHeightCm,
  gapCm: Layout.cardGapCm,
  marginCm: Layout.paddingCm,
  /** Heading block: the eyebrow row, then the headline row; the body starts headGapCm below it. */
  eyebrowCm: 1.5,
  headlineCm: 2.0,
  headGapCm: Layout.gridCm,
  /** Line pitch about 1.0 em: Text.lineSpacing is a multiple of the font's 1.302 em line box. */
  lineSpacing: 0.77,
  /**
   * Composing card: a prompt longer than this shows its start with "…". 74 is the longest sample
   * (prompt 1), measured in P4; every sample shows whole.
   */
  promptChars: 74,
  /** Typing card: the latest words between the headline and the one-line counter (2 lines). */
  typingChars: 28,
  typingLines: 2,
  /** Typing card over the limit: the latest words above the two-line "Trimmed to 280 characters" (1 line). */
  typingCharsTrimmed: 14,
  typingLinesTrimmed: 1,
  /**
   * Chooser list (U2): three equal rows under the eyebrow row, filling the inner height to the bottom
   * edge; each row keeps about 0.32 cm between its border and its two label lines (Layout.chooser*).
   */
  rowCm: Layout.chooserRowCm,
  rowGapCm: Layout.chooserRowGapCm,
  rowTopGapCm: Layout.chooserTopGapCm,
  /** Inside a row: padding, then the icon, then the same gap, then the title over the muted line (Layout.twoLine*). */
  rowPadCm: Layout.chooserRowPadCm,
  /** Logos card: header (Back and the eyebrow over the meta), then the 2 x 2 grid. */
  logosHeaderCm: Layout.iconButtonCm,
  tileGapCm: Layout.gridCm,
} as const
const INNER_W = PROMPT_CARD.widthCm - 2 * PROMPT_CARD.marginCm
const INNER_H = PROMPT_CARD.heightCm - 2 * PROMPT_CARD.marginCm
const TOP = INNER_H / 2
const LEFT = -INNER_W / 2
/** The body (prompt, detail, typed words) starts here, under the heading block. */
const BODY_TOP = TOP - PROMPT_CARD.eyebrowCm - PROMPT_CARD.headlineCm - PROMPT_CARD.headGapCm
const CONTENT_Z_LIFT = 0.6
/** Row and tile text, glyphs and dots sit just in front of the button's face. */
const FACE_Z = 0.55
const TILE_W = (INNER_W - PROMPT_CARD.tileGapCm) / 2
/** Width of a chooser row's text column: 20.6 - 2 x 0.5 - 1.5 - 0.5 = 17.6 cm ("Add a client logo finale" 17.2). */
const ROW_TEXT_W = INNER_W - 2 * PROMPT_CARD.rowPadCm - Layout.iconCm - PROMPT_CARD.rowPadCm

/** Press and hover feedback for the card's buttons (the console's tick and activity). */
export interface CardFeedback {
  tick(): void
  hover(on: boolean): void
}

/** Original glyphs for the card's rows and Back, and the material that tints them. */
export interface CardIcons {
  material: Material
  sparkle: VectorComposite
  idea: VectorComposite
  logos: VectorComposite
  back: VectorComposite
  droneDot: VectorComposite
}

export type PromptCardMode = "hidden" | "prompt" | "message" | "chooser" | "typing" | "logos"

/** Scene object names of the chooser's buttons (LEAF finds them by name). */
export const CHOOSER_NAMES = {useSample: "ComposeUseSample", yourIdea: "ComposeYourIdea", logos: "ComposeLogos"} as const

/** Scene object names on the Logos card (L1; LEAF finds them by name): tiles "LogoTile0".."LogoTile3" and Back. */
export const LOGO_CARD_NAMES = {tile: (i: number) => `LogoTile${i}`, back: "LogosBack"} as const
export const LOGO_TILES = 4

/** One tile on the Logos card. */
export interface LogoTile {
  /** File name in the bucket (the logoId). */
  id: string
  result: SvgLogoResult
}

/** What the Logos card shows: loading, the tiles, or an empty bucket. */
export type LogoCardState = "loading" | "list" | "empty"

interface ListItem {
  obj: SceneObject
  lift: HoverLift
}

export class PromptCard {
  private card: SceneObject | null = null
  private group: VisibilityGroup | null = null
  /** Reused for the per-frame fade scale. */
  private readonly scale = new vec3(1, 1, 1)
  private eyebrow: Text | null = null
  private headline: Text | null = null
  private body: Text | null = null
  private headlineToken: TokenColorName = "warn"
  private bodyToken: TokenColorName = "text"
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
  /** When the current list (rows or tiles) began to enter, for the stagger. */
  private itemsAt = -1
  private itemsSettled = true
  private distanceCm = 98
  private mode: PromptCardMode = "hidden"
  private chooser: SceneObject | null = null
  private sampleLine: Text | null = null
  private useSampleButton: Button | null = null
  private yourIdeaButton: Button | null = null
  private logosButton: Button | null = null
  private readonly rows: ListItem[] = []
  private readonly useSampleListeners: Array<() => void> = []
  private readonly yourIdeaListeners: Array<() => void> = []
  private readonly logosListeners: Array<() => void> = []
  private logosRoot: SceneObject | null = null
  private logosEyebrow: Text | null = null
  private logosNote: Text | null = null
  private logosHint: Text | null = null
  private backButton: Button | null = null
  private readonly tiles: LogoTileView[] = []
  private readonly tileIds: string[] = []
  private logoState: LogoCardState = "loading"
  private readonly pickListeners: Array<(index: number) => void> = []
  private readonly backListeners: Array<() => void> = []

  /**
   * @param consoleHost - The console's SceneObject (child of StageRoot); the card is built under it.
   * @param consoleWidthCm - Console width, to dock the card at its right edge.
   * @param owner - Hosts the label events (brandLabel).
   * @param font - The UI font.
   * @param feedback - The console's tick and activity for the buttons.
   * @param icons - Glyphs for the chooser rows, Back and the tile counts.
   */
  constructor(
    private readonly consoleHost: SceneObject,
    private readonly consoleWidthCm: number,
    private readonly owner: BaseScriptComponent,
    private readonly font: Font,
    private readonly feedback: CardFeedback,
    private readonly icons: CardIcons,
  ) {}

  /** True while the card is shown or fading in (tests read this). */
  get isVisible(): boolean {
    return this.visible
  }

  /**
   * The card's text as shown (tests read this): [headline, body] for the prompt,
   * message and typing cards; [eyebrow, the Sample row's muted line] in the
   * chooser; [eyebrow, the tile-area note] on the Logos card.
   */
  get text(): string[] {
    if (this.mode === "chooser") {
      return [Copy.eyebrowCompose, this.sampleLine ? this.sampleLine.text : ""]
    }
    if (this.mode === "logos") {
      const note = this.logosNote && this.logosNote.getSceneObject().enabled ? this.logosNote.text : ""
      return [this.logosEyebrow ? this.logosEyebrow.text : "", note]
    }
    return [this.headline ? this.headline.text : "", this.body ? this.body.text : ""]
  }

  /** The eyebrow over the card as shown (tests read this). */
  get eyebrowText(): string {
    if (this.mode === "logos") {
      return this.logosEyebrow ? this.logosEyebrow.text : ""
    }
    return this.eyebrow ? this.eyebrow.text : ""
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

  /** The card's buttons that take input now, by scene object name (tests read this). */
  get liveTargets(): string[] {
    if (!this.visible) {
      return []
    }
    const out: string[] = []
    const add = (name: string, b: Button | null) => {
      if (b && !b.inputPaused) {
        out.push(name)
      }
    }
    add(CHOOSER_NAMES.useSample, this.useSampleButton)
    add(CHOOSER_NAMES.yourIdea, this.yourIdeaButton)
    add(CHOOSER_NAMES.logos, this.logosButton)
    for (let i = 0; i < this.tiles.length; i++) {
      add(LOGO_CARD_NAMES.tile(i), this.tiles[i].button)
    }
    add(LOGO_CARD_NAMES.back, this.backButton)
    return out
  }

  /**
   * The Logos card's tiles as shown (tests read this): file id, the name shown
   * ("" for a rejected file), the main line's token (text; warn for the
   * Rejected badge), the dots drawn and the reason shown ("" unless rejected).
   */
  get logoTiles(): Array<{id: string; name: string; token: TokenColorName; dots: number; reason: string}> {
    if (!this.visible || this.mode !== "logos") {
      return []
    }
    return this.tileIds.map((id, i) => {
      const t = this.tiles[i]
      return {id, name: t.name, token: t.token, dots: t.dots, reason: t.reason}
    })
  }

  /** The Logos card's state (tests read this). */
  get logoCardState(): LogoCardState {
    return this.logoState
  }

  onUseSample(cb: () => void): void {
    this.useSampleListeners.push(cb)
  }

  onYourIdea(cb: () => void): void {
    this.yourIdeaListeners.push(cb)
  }

  onLogos(cb: () => void): void {
    this.logosListeners.push(cb)
  }

  /** A tile was picked: its index in the last showLogos list. */
  onLogoPick(cb: (index: number) => void): void {
    this.pickListeners.push(cb)
  }

  onLogosBack(cb: () => void): void {
    this.backListeners.push(cb)
  }

  build(): void {
    const card = createChildSceneObjectWithParentLayer("PromptCard", this.consoleHost)
    const panel = createChildSceneObjectWithParentLayer("PromptPanel", card)
    const content = createChildSceneObjectWithParentLayer("PromptContent", card)
    this.card = card

    const x = this.consoleWidthCm / 2 + PROMPT_CARD.gapCm + PROMPT_CARD.widthCm / 2
    card.getTransform().setLocalPosition(new vec3(x, 0, 0))
    this.distanceCm = this.eyeWorld().distance(card.getTransform().getWorldPosition())
    const d = this.distanceCm

    fixedFrame(panel, INNER_W, INNER_H, PROMPT_CARD.marginCm, () => {}, () => {
      this.ready = true
      this.group?.refresh()
    })
    content.getTransform().setLocalPosition(new vec3(0, 0, CONTENT_Z_LIFT))

    // Heading block: eyebrow over headline.
    const eyebrowObj = createChildSceneObjectWithParentLayer("PromptEyebrow", content)
    eyebrowObj.getTransform().setLocalPosition(new vec3(0, TOP - PROMPT_CARD.eyebrowCm / 2, 0))
    this.eyebrow = lineText(eyebrowObj, "label", "textMuted", d, INNER_W, PROMPT_CARD.eyebrowCm)
    Theme.styleEyebrowAt(this.eyebrow, d)
    const headlineObj = createChildSceneObjectWithParentLayer("PromptHeadline", content)
    headlineObj.getTransform().setLocalPosition(new vec3(0, TOP - PROMPT_CARD.eyebrowCm - PROMPT_CARD.headlineCm / 2, 0))
    this.headline = lineText(headlineObj, "heading", this.headlineToken, d, INNER_W, PROMPT_CARD.headlineCm)

    const bodyObj = createChildSceneObjectWithParentLayer("PromptBody", content)
    this.body = bodyObj.createComponent("Component.Text") as Text
    Theme.styleTextAt(this.body, "label", "text", d)
    this.body.horizontalAlignment = HorizontalAlignment.Left
    this.body.verticalAlignment = VerticalAlignment.Top
    this.body.horizontalOverflow = HorizontalOverflow.Wrap
    // A long typed prompt is cut to fit before it is set; Truncate is the safety net, so text never leaves the card.
    this.body.verticalOverflow = VerticalOverflow.Truncate
    this.body.lineSpacing = PROMPT_CARD.lineSpacing
    this.lineBoxCm = (Theme.capCm("label", d) / Theme.FONT_CAP_TO_EM) * Theme.FONT_LINE_BOX_EM
    this.linePitchCm = this.lineBoxCm * PROMPT_CARD.lineSpacing

    // The typing footer: label size, wraps (the notice takes two lines), never truncated so the notice always shows.
    const footerObj = createChildSceneObjectWithParentLayer("PromptFooter", content)
    this.footer = footerObj.createComponent("Component.Text") as Text
    Theme.styleTextAt(this.footer, "label", this.footerToken, d)
    this.footer.horizontalAlignment = HorizontalAlignment.Left
    this.footer.verticalAlignment = VerticalAlignment.Bottom
    this.footer.horizontalOverflow = HorizontalOverflow.Wrap
    this.footer.verticalOverflow = VerticalOverflow.Overflow
    this.footer.lineSpacing = PROMPT_CARD.lineSpacing
    footerObj.enabled = false

    this.layoutBody()
    this.buildChooser(content)
    this.buildLogos(content)
    this.logFit()
    print(
      `${TAG} built: ${PROMPT_CARD.widthCm} x ${PROMPT_CARD.heightCm} cm (inner ${INNER_W} x ${INNER_H}), docked ` +
        `${PROMPT_CARD.gapCm} cm right of the console, text for ${d.toFixed(1)} cm; chooser rows ${INNER_W} x ${PROMPT_CARD.rowCm} cm ` +
        `(text column ${ROW_TEXT_W.toFixed(1)} cm), tiles ${TILE_W} x ${LOGO_TILE.heightCm} cm`,
    )
  }

  /** The active prompt, quoted, while the AI composes. Stays until hideAfter or hideNow. */
  showPrompt(prompt: string): void {
    this.setMode("prompt")
    this.setHeading(Copy.eyebrowCompose, Copy.composing, "warn")
    this.setBody(`“${Copy.promptForCard(prompt, PROMPT_CARD.promptChars)}”`, "text")
    this.holdUntil = Infinity
    this.appear()
  }

  /** A short message: the headline in `token`, the detail muted, under `eyebrow` (COMPOSE by default). */
  showMessage(headline: string, detail: string, token: TokenColorName, eyebrow: string = Copy.eyebrowCompose): void {
    this.setMode("message")
    this.setHeading(eyebrow, headline, token)
    this.setBody(detail, "textMuted")
    this.holdUntil = Infinity
    this.appear()
  }

  /** The Compose chooser: Sample (the next sample prompt, cut with "…"), Your idea and Logos. */
  showChooser(samplePrompt: string): void {
    this.setMode("chooser")
    this.setEyebrow(Copy.eyebrowCompose)
    if (this.sampleLine) {
      this.sampleLine.text = fitWords(samplePrompt, ROW_TEXT_W, Theme.capCm("label", this.distanceCm))
    }
    this.group?.refresh()
    this.holdUntil = Infinity
    this.appear()
  }

  /**
   * The Logos card (L1): Back, LOGOS and "From Snap Cloud", then the tiles
   * (state "list"), dim pulsing placeholders while loading, or "No logos yet"
   * with its hint. Stays until replaced or hidden.
   */
  showLogos(state: LogoCardState, tiles: readonly LogoTile[]): void {
    this.setMode("logos")
    this.logoState = state
    const empty = state === "empty"
    if (this.logosNote && this.logosHint) {
      this.logosNote.getSceneObject().enabled = empty
      this.logosHint.getSceneObject().enabled = empty
    }
    this.tileIds.length = 0
    const shown = state === "list" ? tiles.slice(0, LOGO_TILES) : []
    for (let i = 0; i < this.tiles.length; i++) {
      const t = this.tiles[i]
      t.setSelected(false)
      t.lift.reset()
      if (state === "loading") {
        t.showLoading()
      } else if (i < shown.length) {
        this.tileIds.push(shown[i].id)
        t.showLogo(shown[i].id, shown[i].result)
      } else {
        t.hide()
      }
    }
    this.pauseButtons(true, false)
    this.restartItems()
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
    this.setHeading(Copy.eyebrowCompose, Copy.yourIdea, "cue")
    this.setBody(body, text.length > 0 ? "text" : "textMuted")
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
    // The buttons stop taking input at once; they fade with the card.
    this.pauseButtons(true, true)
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
    if (this.visible) {
      this.updateItems(now)
    }
    // Built enabled so UIKit can initialize the Frame and the buttons; hidden once ready.
    if (this.ready && !this.visible && this.hideAt < 0 && this.shownAt < 0 && this.card.enabled) {
      this.card.enabled = false
      if (this.chooser && this.mode !== "chooser") {
        this.chooser.enabled = false
      }
      if (this.logosRoot && this.mode !== "logos") {
        this.logosRoot.enabled = false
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
      this.restartItems()
    }
    this.visible = true
    this.hideAt = -1
  }

  /** The current list (chooser rows or tiles) enters again with the stagger. */
  private restartItems(): void {
    this.itemsAt = getTime()
    this.itemsSettled = false
  }

  /** The list's staggered entry (30 ms apart), the loading pulse, and the hover lifts. */
  private updateItems(now: number): void {
    const list = this.mode === "chooser" ? this.rows : this.mode === "logos" ? this.tileItems() : null
    if (!list || !this.group) {
      return
    }
    const loading = this.mode === "logos" && this.logoState === "loading"
    if (!this.itemsSettled || loading) {
      let settled = true
      const pulse = loading
        ? Intensity.loadingMin + (Intensity.loadingMax - Intensity.loadingMin) * (0.5 + 0.5 * Math.sin(2 * Math.PI * Theme.MotionS.loadingPulseHz * (now - this.itemsAt)))
        : 1
      for (let i = 0; i < list.length; i++) {
        const k = smoothstep((now - this.itemsAt - i * Theme.MotionS.uiStagger) / Theme.MotionS.uiFade)
        settled = settled && k >= 1
        this.group.setOpacityScale(list[i].obj, k * pulse)
      }
      this.itemsSettled = settled
    }
    for (let i = 0; i < list.length; i++) {
      list[i].lift.update(now)
    }
  }

  private tileItemsCache: ListItem[] | null = null

  private tileItems(): ListItem[] {
    if (!this.tileItemsCache) {
      this.tileItemsCache = this.tiles.map((t) => ({obj: t.obj, lift: t.lift}))
    }
    return this.tileItemsCache
  }

  /** Which parts show in each mode. */
  private setMode(mode: PromptCardMode): void {
    const listChanged = mode !== this.mode && (mode === "chooser" || mode === "logos")
    this.mode = mode
    const chooser = mode === "chooser"
    const logos = mode === "logos"
    if (this.chooser) {
      this.chooser.enabled = chooser
    }
    if (this.logosRoot) {
      this.logosRoot.enabled = logos
    }
    if (this.eyebrow) {
      this.eyebrow.getSceneObject().enabled = !logos
    }
    if (this.headline && this.body) {
      this.headline.getSceneObject().enabled = !chooser && !logos
      this.body.getSceneObject().enabled = !chooser && !logos
    }
    if (this.footer) {
      this.footer.getSceneObject().enabled = mode === "typing"
    }
    if (mode !== "typing") {
      this.bodyLines = 0
    }
    for (const r of this.rows) {
      r.lift.reset()
    }
    this.pauseButtons(!chooser, !logos)
    if (listChanged) {
      this.restartItems()
    }
    // The fade group must pick up what was just enabled.
    this.group?.refresh()
  }

  /** Chooser buttons, and the Logos card's Back and tiles (a tile also needs a logo to show: showLogos). */
  private pauseButtons(chooserPaused: boolean, logosPaused: boolean): void {
    for (const b of [this.useSampleButton, this.yourIdeaButton, this.logosButton]) {
      if (b) {
        b.inputPaused = chooserPaused
      }
    }
    if (this.backButton) {
      this.backButton.inputPaused = logosPaused
    }
    for (let i = 0; i < this.tiles.length; i++) {
      this.tiles[i].button.inputPaused = logosPaused || i >= this.tileIds.length
    }
  }

  /**
   * The chooser: COMPOSE, then three list rows filling the card. Each row is a
   * UIKit System 3 Rectangle Secondary button with its glyph, a SemiBold title
   * and one muted line. The fix button stays the only Primary on a card.
   */
  private buildChooser(content: SceneObject): void {
    const root = createChildSceneObjectWithParentLayer("PromptChooser", content)
    // Row i from the top, under the eyebrow row; the third row's bottom is the inner bottom edge.
    const y = (i: number) =>
      TOP - PROMPT_CARD.eyebrowCm - PROMPT_CARD.rowTopGapCm - PROMPT_CARD.rowCm / 2 - i * (PROMPT_CARD.rowCm + PROMPT_CARD.rowGapCm)
    const sample = this.listRow(root, CHOOSER_NAMES.useSample, y(0), this.icons.sparkle, "cue", Copy.sampleRow, "", this.useSampleListeners)
    this.useSampleButton = sample.button
    this.sampleLine = sample.line
    this.yourIdeaButton = this.listRow(root, CHOOSER_NAMES.yourIdea, y(1), this.icons.idea, "text", Copy.yourIdea, Copy.yourIdeaLine, this.yourIdeaListeners).button
    this.logosButton = this.listRow(root, CHOOSER_NAMES.logos, y(2), this.icons.logos, "text", Copy.logos, Copy.logosLine, this.logosListeners).button
    this.chooser = root
  }

  private listRow(
    parent: SceneObject,
    name: string,
    y: number,
    icon: VectorComposite,
    iconToken: TokenColorName,
    title: string,
    line: string,
    listeners: Array<() => void>,
  ): {button: Button; line: Text} {
    const obj = createChildSceneObjectWithParentLayer(name, parent)
    obj.getTransform().setLocalPosition(new vec3(0, y, 0))
    const button = obj.createComponent(Button.getTypeName()) as Button
    button.setVariant({theme: "System3", shape: "Rectangle", style: "Secondary"})
    button.size = new vec3(INNER_W, PROMPT_CARD.rowCm, 1)
    button.initialize()
    const lift = new HoverLift(obj)
    this.rows.push({obj, lift})
    this.wireButton(button, lift, () => {
      if (this.visible && this.mode === "chooser") {
        listeners.forEach((cb) => cb())
      }
    })
    const face = createChildSceneObjectWithParentLayer("RowFace", obj)
    face.getTransform().setLocalPosition(new vec3(0, 0, FACE_Z))
    const iconX = LEFT + PROMPT_CARD.rowPadCm + Layout.iconCm / 2
    iconGlyph(face, "RowIcon", icon, this.icons.material, iconToken, Layout.iconCm, 0, (o) => {
      o.getTransform().setLocalPosition(new vec3(iconX, 0, 0))
      this.group?.refresh()
    })
    const textX = LEFT + PROMPT_CARD.rowPadCm + Layout.iconCm + PROMPT_CARD.rowPadCm + ROW_TEXT_W / 2
    const titleObj = createChildSceneObjectWithParentLayer("RowTitle", face)
    titleObj.getTransform().setLocalPosition(new vec3(textX, Layout.twoLineUpCm, 0))
    const titleText = lineText(titleObj, "label", "text", this.distanceCm, ROW_TEXT_W, 1.4)
    titleText.weight = Typography.weightTitle
    titleText.text = title
    const lineObj = createChildSceneObjectWithParentLayer("RowLine", face)
    lineObj.getTransform().setLocalPosition(new vec3(textX, -Layout.twoLineDownCm, 0))
    const lineT = lineText(lineObj, "label", "textMuted", this.distanceCm, ROW_TEXT_W, 1.4)
    lineT.text = line
    return {button, line: lineT}
  }

  private wireButton(button: Button, lift: HoverLift | null, up: () => void): void {
    button.onTriggerDown.add(() => this.feedback.tick())
    button.onHoverEnter.add(() => {
      lift?.set(true)
      this.feedback.hover(true)
    })
    button.onHoverExit.add(() => {
      lift?.set(false)
      this.feedback.hover(false)
    })
    button.onTriggerUp.add(up)
    button.inputPaused = true
  }

  /** The Logos card: Back beside the eyebrow and meta, then the 2 x 2 grid, and the empty-state note. */
  private buildLogos(content: SceneObject): void {
    const root = createChildSceneObjectWithParentLayer("PromptLogos", content)
    const d = this.distanceCm
    const header = PROMPT_CARD.logosHeaderCm

    // Back: one icon button style (UIKit System 3 Secondary, round, Layout.iconButtonCm), the back glyph in text.
    const backObj = createChildSceneObjectWithParentLayer(LOGO_CARD_NAMES.back, root)
    backObj.getTransform().setLocalPosition(new vec3(LEFT + header / 2, TOP - header / 2, 0))
    const back = backObj.createComponent(Button.getTypeName()) as Button
    back.setVariant({theme: "System3", shape: "Round", style: "Secondary"})
    back.size = new vec3(header, header, 1)
    back.initialize()
    this.wireButton(back, null, () => {
      if (this.visible && this.mode === "logos") {
        this.backListeners.forEach((cb) => cb())
      }
    })
    iconGlyph(backObj, "BackGlyph", this.icons.back, this.icons.material, "text", Layout.iconCm, 0.3, () => this.group?.refresh())
    this.backButton = back

    const textLeft = LEFT + header + PROMPT_CARD.headGapCm
    const textW = INNER_W - header - PROMPT_CARD.headGapCm
    const eyebrowObj = createChildSceneObjectWithParentLayer("LogosEyebrow", root)
    eyebrowObj.getTransform().setLocalPosition(new vec3(textLeft + textW / 2, TOP - header / 4, 0))
    this.logosEyebrow = lineText(eyebrowObj, "label", "textMuted", d, textW, header / 2)
    Theme.styleEyebrowAt(this.logosEyebrow, d)
    this.logosEyebrow.text = Copy.eyebrowLogos
    const metaObj = createChildSceneObjectWithParentLayer("LogosMeta", root)
    metaObj.getTransform().setLocalPosition(new vec3(textLeft + textW / 2, TOP - (3 * header) / 4, 0))
    lineText(metaObj, "label", "textMuted", d, textW, header / 2).text = Copy.logosSource

    // The grid: two columns, two rows, under the header.
    const gridTop = TOP - header - PROMPT_CARD.headGapCm
    const glow = requireAsset("../../Materials/GlowDot.mat") as Material
    for (let i = 0; i < LOGO_TILES; i++) {
      const col = i % 2
      const row = Math.floor(i / 2)
      const x = LEFT + TILE_W / 2 + col * (TILE_W + PROMPT_CARD.tileGapCm)
      // U2: two rows of LOGO_TILE.heightCm fill the card from the header to the inner bottom edge.
      const y = gridTop - LOGO_TILE.heightCm / 2 - row * (LOGO_TILE.heightCm + PROMPT_CARD.tileGapCm)
      const tile = new LogoTileView(root, LOGO_CARD_NAMES.tile(i), x, y, TILE_W, d, glow)
      this.wireButton(tile.button, tile.lift, () => {
        if (this.visible && this.mode === "logos" && i < this.tileIds.length) {
          tile.setSelected(tile.state === "logo")
          this.pickListeners.forEach((cb) => cb(i))
        }
      })
      this.tiles.push(tile)
    }

    // Empty bucket: "No logos yet" over its hint, in the grid area.
    const gridH = 2 * LOGO_TILE.heightCm + PROMPT_CARD.tileGapCm
    const noteObj = createChildSceneObjectWithParentLayer("LogosNote", root)
    noteObj.getTransform().setLocalPosition(new vec3(0, gridTop - gridH / 2 + 1.6, 0))
    this.logosNote = lineText(noteObj, "label", "text", d, INNER_W, 1.5, HorizontalAlignment.Center)
    this.logosNote.text = Copy.noLogos
    const hintObj = createChildSceneObjectWithParentLayer("LogosHint", root)
    hintObj.getTransform().setLocalPosition(new vec3(0, gridTop - gridH / 2 - 1.2, 0))
    this.logosHint = lineText(hintObj, "label", "textMuted", d, INNER_W, 3.2, HorizontalAlignment.Center)
    this.logosHint.horizontalOverflow = HorizontalOverflow.Wrap
    this.logosHint.lineSpacing = PROMPT_CARD.lineSpacing
    this.logosHint.text = Copy.noLogosHint
    noteObj.enabled = false
    hintObj.enabled = false

    root.enabled = true
    this.logosRoot = root
  }

  private setEyebrow(text: string): void {
    if (this.eyebrow && this.eyebrow.text !== text) {
      this.eyebrow.text = text
    }
  }

  /** Eyebrow and headline (the headline in `token`); rebaselines the fade group after a tint change. */
  private setHeading(eyebrow: string, headline: string, token: TokenColorName): void {
    this.setEyebrow(eyebrow)
    if (!this.headline) {
      return
    }
    this.headline.text = headline
    if (this.headlineToken !== token) {
      this.headlineToken = token
      this.headline.textFill.color = Theme.color(token)
      this.group?.refresh()
    }
  }

  private setBody(text: string, token: TokenColorName): void {
    if (!this.body) {
      return
    }
    this.body.text = text
    if (this.bodyToken !== token) {
      this.bodyToken = token
      this.body.textFill.color = Theme.color(token)
      this.group?.refresh()
    }
    this.layoutBody()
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
      this.group?.refresh()
    }
  }

  /**
   * The body fills the card under the heading block. While typing it holds exactly `bodyLines` lines (the first
   * line's whole line box plus the pitch of each further line, and 0.05 cm to spare), and the footer,
   * bottom-aligned, takes the rest of the card down to the inner edge.
   */
  private layoutBody(): void {
    if (!this.body) {
      return
    }
    const top = BODY_TOP
    let bottom = -INNER_H / 2
    if (this.bodyLines > 0) {
      bottom = top - (this.lineBoxCm + (this.bodyLines - 1) * this.linePitchCm + 0.05)
      if (this.footer) {
        this.footer.layoutRect = Rect.create(LEFT, -LEFT, -INNER_H / 2, bottom)
      }
    }
    this.body.layoutRect = Rect.create(LEFT, -LEFT, bottom, top)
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

/** `text` cut at a word with "…" so it fits `widthCm` at the label size (a character cut when no word fits). */
function fitWords(text: string, widthCm: number, capCm: number): string {
  const measure = (s: string) => labelWidthCm(s, capCm)
  if (measure(text) <= widthCm) {
    return text
  }
  const words = text.split(" ")
  for (let n = words.length - 1; n >= 1; n--) {
    const s = `${words.slice(0, n).join(" ").replace(/[\s,.;:!-]+$/, "")}…`
    if (measure(s) <= widthCm) {
      return s
    }
  }
  return fitLabel(text, widthCm, measure)
}
