// ComposeFlow (spec v1, sections 3 and 8, P4).
//
// What the Compose button does (decision after P5r: typed prompt). A press
// opens the chooser on the prompt card: "Next: <sample>", "Use sample" and
// "Your idea". The show pauses and the chips pause and recede, so at most 6
// targets are live (play, restart, scrub, Compose, and the two choices);
// pressing Compose again closes the chooser and resumes a show that was
// playing. "Use sample" sends the next of the three sample prompts (they still
// cycle). "Your idea" opens the system keyboard (PromptKeyboard); the card
// shows the latest typed words and a counter ("214 / 280"), or "Trimmed to 280
// characters" once the text is longer; Done sends the typed text (cleaned like
// the server does, at most 280 characters) and shows it on the prompt card. Done
// with nothing typed, or closing the keyboard, goes back to the chooser.
// Either way the prompt goes to the Edge Function the same way:
//
//   Composing   status "Composing…" (warn); the loaded show pauses; every
//               console control keeps its look but stops taking input
//               (Element.inputPaused).
//   AI show     the spec is compiled at runtime in budgeted chunks
//               (ShowPlayer.compileStaged) and plays as soon as the compile
//               is done; the safety check and fixes go on during takeoff
//               (decision after the P4 review). Status "Composed by AI ·
//               6.2 s" (press to playing), then the safety verdict when the
//               check is done (ConsoleUI, ShowPlayer.onReport).
//   Fallback    on any failure (network, sign-in, function, timeout, an
//               unreadable answer, a compile error) Opening plays and the
//               card says "AI unavailable / playing Opening".
//
// Owned by ConsoleUI, which provides the status row and the input pause.

import {Copy, type TokenColorName} from "../Core/Tokens"
import {type ChoreographClient, type ChoreographResult} from "./ChoreographClient"
import {type PromptCard} from "./PromptCard"
import {PromptKeyboard} from "./PromptKeyboard"
import {type ShowPlayer, type StagedResult} from "./ShowPlayer"

const TAG = "[Compose]"

/** The three sample prompts (spec section 8), cycled by the Compose button. */
export const SAMPLE_PROMPTS: readonly string[] = [
  "A calm wedding opening: two rings that become a heart, then the word LOVE.",
  "A product launch: a rising spiral, a starburst, then the word LAUNCH.",
  "New Year: a countdown 3, 2, 1, then a starburst and 2027.",
]

/** Short titles of the sample prompts, for the chooser's one line ("Next: Wedding"). */
export const SAMPLE_TITLES: readonly string[] = ["Wedding", "Launch", "New Year"]

/** How long the prompt card and the AI verdict stay after the show starts, seconds. */
const RESULT_HOLD_S = 3

export interface ComposeHooks {
  /** The chooser opened: anything in the card slot (a Fixed card) gives way to it. */
  began(): void
  /** The chooser (or the keyboard) is up: the chips pause and recede, so at most 6 targets are live. */
  setChoosing(on: boolean): void
  /** Pauses (or resumes) input on every console control without changing its look. */
  setBusy(busy: boolean): void
  /** Holds a status until replaced (Composing…). */
  holdStatus(text: string, token: TokenColorName): void
  /** Shows a status for the status hold time, then the next queued one, then the scene label. */
  flashStatus(text: string, token: TokenColorName, queue: boolean): void
  clearStatus(): void
}

export type ComposeOutcome = "" | "composing" | "ai" | "fallback"
export type ComposeStage = "idle" | "choosing" | "typing" | "composing"

/** What the latest press did, for tests and the live G5 report. */
export interface ComposeRun {
  /** 1-based sample prompt number, or 0 for a typed prompt. */
  prompt: number
  /** The prompt as sent (cleaned). */
  text: string
  source: "sample" | "typed"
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
  private stage: ComposeStage = "idle"
  private resumeOnClose = false
  private prompt = ""
  readonly keyboard = new PromptKeyboard()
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

  /** The prompt of the latest compose (sample or typed), or "" before the first. */
  get activePrompt(): string {
    return this.prompt
  }

  /** Where the Compose control is: idle, the chooser, the keyboard, or composing (tests read this). */
  get currentStage(): ComposeStage {
    return this.stage
  }

  /** The sample "Use sample" sends next, 0-based. */
  get nextSampleIndex(): number {
    return (this.index + 1) % SAMPLE_PROMPTS.length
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

  /** The Compose button: opens the chooser, or closes it (and the keyboard) when it is up. */
  press(): void {
    if (this.busy) {
      return
    }
    if (this.stage === "choosing" || this.stage === "typing") {
      this.cancel()
      return
    }
    this.stage = "choosing"
    this.resumeOnClose = this.player.isPlaying
    this.player.pause()
    this.hooks.began()
    this.hooks.setChoosing(true)
    this.card.showChooser(SAMPLE_TITLES[this.nextSampleIndex])
    print(`${TAG} chooser: next sample ${this.nextSampleIndex + 1} of ${SAMPLE_PROMPTS.length}, or your idea`)
  }

  /** Closes the chooser or the keyboard without composing; a show that was playing plays on. */
  cancel(): void {
    if (this.stage !== "choosing" && this.stage !== "typing") {
      return
    }
    const typing = this.stage === "typing"
    this.stage = "idle"
    if (typing) {
      this.keyboard.close()
    }
    this.hooks.setChoosing(false)
    this.card.hideNow()
    if (this.resumeOnClose && !this.player.activeIssue) {
      this.player.play()
    }
    print(`${TAG} closed without composing`)
  }

  /** "Use sample": the next of the three sample prompts. */
  useSample(): void {
    if (this.stage !== "choosing") {
      return
    }
    this.index = this.nextSampleIndex
    this.compose(SAMPLE_PROMPTS[this.index], "sample")
  }

  /** "Your idea": opens the system keyboard; Done sends the typed text. */
  yourIdea(): void {
    if (this.stage !== "choosing") {
      return
    }
    this.stage = "typing"
    this.card.showTyping("", 0)
    this.keyboard.open({
      changed: (text, chars) => {
        if (this.stage === "typing") {
          this.card.showTyping(text, chars)
        }
      },
      submitted: (text) => {
        if (this.stage !== "typing") {
          return
        }
        if (text.length === 0) {
          // Done with nothing typed: back to the choices.
          this.backToChooser()
          return
        }
        this.compose(text, "typed")
      },
      closed: () => {
        if (this.stage === "typing") {
          this.backToChooser()
        }
      },
    })
    print(`${TAG} your idea: keyboard requested`)
  }

  private backToChooser(): void {
    this.stage = "choosing"
    this.card.showChooser(SAMPLE_TITLES[this.nextSampleIndex])
  }

  private compose(prompt: string, source: "sample" | "typed"): void {
    this.stage = "composing"
    this.prompt = prompt
    this.hooks.setChoosing(false)
    this.busy = true
    this.outcome = "composing"
    this.reason = ""
    this.pressedAt = getTime()
    this.run = {prompt: source === "sample" ? this.index + 1 : 0, text: prompt, source, pressToPlayingS: -1, result: null, staged: null}
    this.player.pause()
    this.hooks.setBusy(true)
    this.hooks.holdStatus(Copy.composing, "warn")
    this.card.showPrompt(prompt)
    print(
      source === "sample"
        ? `${TAG} prompt ${this.index + 1} of ${SAMPLE_PROMPTS.length}`
        : `${TAG} your idea: ${prompt.length} characters`,
    )
    this.client
      .compose(prompt, this.droneCount)
      .then((r) => {
        if (this.run) {
          this.run.result = r
        }
        if (r.ok && r.spec) {
          // Compose unlocks once the show plays, so a later press can replace this job: only the latest run counts.
          const run = this.run
          this.player.compileStaged(
            "ai",
            r.spec,
            {},
            true,
            (staged) => {
              if (run === this.run) {
                this.checked(staged)
              }
            },
            (staged) => {
              if (run === this.run) {
                this.playing(staged)
              }
            },
          )
        } else {
          this.fallback(r.reason)
        }
      })
      .catch((e) => this.fallback(`thrown: ${e}`))
  }

  /** The compile is done and the AI show plays; its check goes on. */
  private playing(staged: StagedResult): void {
    const seconds = getTime() - this.pressedAt
    if (this.run) {
      this.run.pressToPlayingS = seconds
    }
    this.done("ai")
    this.hooks.flashStatus(Copy.aiSuccess(seconds), "cue", false)
    if (staged.report && staged.report.issues.length === 0) {
      // A show whose check ended before it loaded: its verdict follows (otherwise ConsoleUI queues it on the report).
      this.hooks.flashStatus(Copy.safe(staged.report.closestPassM, staged.report.limits.minSeparationM), "safe", true)
    }
    this.card.hideAfter(RESULT_HOLD_S)
    print(
      `${TAG} AI show playing ${seconds.toFixed(1)} s after the press (compile ${staged.playingMs.toFixed(0)} ms wall, ` +
        `${staged.frames} frames, longest frame ${staged.longestFrameMs.toFixed(1)} ms); safety check running`,
    )
  }

  /** The whole staged job ended: compile, check and fixes (or a failure at any stage). */
  private checked(staged: StagedResult): void {
    if (this.run) {
      this.run.staged = staged
    }
    if (!staged.ok || !staged.report) {
      // Before playing, or a check that failed after the show began: either way Opening plays.
      this.fallback(`compile failed: ${staged.error}`)
      return
    }
    print(
      `${TAG} AI show checked: report ${staged.checkMs.toFixed(0)} ms and fixes ${staged.wallMs.toFixed(0)} ms after the ` +
        `request, longest frame ${staged.longestFrameMs.toFixed(1)} ms`,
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
    this.stage = "idle"
    this.outcome = outcome
    this.hooks.clearStatus()
    this.hooks.setBusy(false)
  }
}
