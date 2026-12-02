// ComposeFlow (spec v1, sections 3 and 8, P4).
//
// What the Compose button does. Each press takes the next of the three
// sample prompts (typed prompts come in the full build), shows it on the
// prompt card, and asks the Edge Function for a show:
//
//   Composing   status "Composing…" (warn); the loaded show pauses; every
//               console control keeps its look but stops taking input
//               (Element.inputPaused).
//   AI show     the spec is compiled at runtime, one stage per frame
//               (ShowPlayer.compileStaged), then plays. Status "Composed by
//               AI · 6.2 s" (press to playing), then the safety verdict.
//   Fallback    on any failure (network, sign-in, function, timeout, an
//               unreadable answer, a compile error) Opening plays and the
//               card says "AI unavailable / playing Opening".
//
// Owned by ConsoleUI, which provides the status row and the input pause.

import {Copy, type TokenColorName} from "../Core/Tokens"
import {type ChoreographClient, type ChoreographResult} from "./ChoreographClient"
import {type PromptCard} from "./PromptCard"
import {type ShowPlayer, type StagedResult} from "./ShowPlayer"

const TAG = "[Compose]"

/** The three sample prompts (spec section 8), cycled by the Compose button. */
export const SAMPLE_PROMPTS: readonly string[] = [
  "A calm wedding opening: two rings that become a heart, then the word LOVE.",
  "A product launch: a rising spiral, a starburst, then the word LAUNCH.",
  "New Year: a countdown 3, 2, 1, then a starburst and 2027.",
]

/** How long the prompt card and the AI verdict stay after the show starts, seconds. */
const RESULT_HOLD_S = 3

export interface ComposeHooks {
  /** A compose began: anything in the card slot (a Fixed card) gives way to the prompt. */
  began(): void
  /** Pauses (or resumes) input on every console control without changing its look. */
  setBusy(busy: boolean): void
  /** Holds a status until replaced (Composing…). */
  holdStatus(text: string, token: TokenColorName): void
  /** Shows a status for the status hold time, then the next queued one, then the scene label. */
  flashStatus(text: string, token: TokenColorName, queue: boolean): void
  clearStatus(): void
}

export type ComposeOutcome = "" | "composing" | "ai" | "fallback"

/** What the latest press did, for tests and the live G5 report. */
export interface ComposeRun {
  /** 1-based sample prompt number. */
  prompt: number
  /** Press to the AI show (or Opening) playing, seconds; -1 while composing. */
  pressToPlayingS: number
  /** The client's answer (null until the call settles). */
  result: ChoreographResult | null
  /** The staged compile of the AI show (null on a failed call). */
  staged: StagedResult | null
}

export class ComposeFlow {
  private index = -1
  private busy = false
  private outcome: ComposeOutcome = ""
  private reason = ""
  private pressedAt = 0
  private run: ComposeRun | null = null

  constructor(
    private readonly player: ShowPlayer,
    private readonly card: PromptCard,
    private readonly client: ChoreographClient,
    private readonly hooks: ComposeHooks,
    private readonly droneCount: number = 300,
  ) {}

  get isBusy(): boolean {
    return this.busy
  }

  /** The prompt of the latest press, or "" before the first. */
  get activePrompt(): string {
    return this.index >= 0 ? SAMPLE_PROMPTS[this.index] : ""
  }

  /** Where the latest press ended (tests read this). */
  get lastOutcome(): ComposeOutcome {
    return this.outcome
  }

  /** The latest press: prompt, answer, compile and timing (tests read this). */
  get lastRun(): ComposeRun | null {
    return this.run
  }

  /** Why the latest press fell back, or "" (tests read this). */
  get lastFailure(): string {
    return this.reason
  }

  press(): void {
    if (this.busy) {
      return
    }
    this.index = (this.index + 1) % SAMPLE_PROMPTS.length
    const prompt = SAMPLE_PROMPTS[this.index]
    this.busy = true
    this.outcome = "composing"
    this.reason = ""
    this.pressedAt = getTime()
    this.run = {prompt: this.index + 1, pressToPlayingS: -1, result: null, staged: null}
    this.player.pause()
    this.hooks.began()
    this.hooks.setBusy(true)
    this.hooks.holdStatus(Copy.composing, "warn")
    this.card.showPrompt(prompt)
    print(`${TAG} prompt ${this.index + 1} of ${SAMPLE_PROMPTS.length}`)
    this.client
      .compose(prompt, this.droneCount)
      .then((r) => {
        if (this.run) {
          this.run.result = r
        }
        if (r.ok && r.spec) {
          this.player.compileStaged("ai", r.spec, {}, true, (staged) => this.compiled(staged))
        } else {
          this.fallback(r.reason)
        }
      })
      .catch((e) => this.fallback(`thrown: ${e}`))
  }

  private compiled(staged: StagedResult): void {
    if (this.run) {
      this.run.staged = staged
    }
    if (!staged.ok || !staged.report) {
      this.fallback(`compile failed: ${staged.error}`)
      return
    }
    const seconds = getTime() - this.pressedAt
    if (this.run) {
      this.run.pressToPlayingS = seconds
    }
    this.done("ai")
    this.hooks.flashStatus(Copy.aiSuccess(seconds), "cue", false)
    if (staged.report.issues.length === 0) {
      this.hooks.flashStatus(Copy.safe(staged.report.closestPassM), "safe", true)
    }
    this.card.hideAfter(RESULT_HOLD_S)
    print(
      `${TAG} AI show playing ${seconds.toFixed(1)} s after the press (staged compile: ${staged.frames} frames, longest ` +
        `frame ${staged.longestFrameMs.toFixed(1)} ms)`,
    )
  }

  private fallback(reason: string): void {
    this.reason = reason
    this.done("fallback")
    // Opening loads, plays, and flashes its own safety verdict (ConsoleUI.onLoad).
    this.player.load("opening", true)
    if (this.run) {
      this.run.pressToPlayingS = getTime() - this.pressedAt
    }
    const [headline, detail] = Copy.cardLines(Copy.aiFallback)
    this.card.showMessage(headline, detail, "warn")
    this.card.hideAfter(RESULT_HOLD_S)
    print(`${TAG} fallback: "${Copy.aiFallback}" (${reason})`)
  }

  private done(outcome: ComposeOutcome): void {
    this.busy = false
    this.outcome = outcome
    this.hooks.clearStatus()
    this.hooks.setBusy(false)
  }
}
