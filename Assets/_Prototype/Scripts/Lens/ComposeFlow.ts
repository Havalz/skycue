// ComposeFlow (spec v1, sections 3 and 8, P4).
//
// What the Compose button does (decision after P5r: typed prompt). A press
// opens the chooser on the prompt card: "Next: <sample>", "Use sample",
// "Your idea" and "Logos" (L1). The show pauses and the chips and the scrub
// pause and recede, so at most 6 targets are live (play, Sky, Compose, and the
// three choices);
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
// Logos (L1): the chooser's third choice. "Logos" opens the Logos card and
// lists the bucket (LogoLibrary): up to 4 tiles, or "No logos yet". While it
// is up the chips, Compose, play and scrub recede, so the live targets are
// Sky, the tiles and Back (at most 6); Back returns to the chooser. Picking a
// valid logo applies it to the authored spec of the loaded show (applyLogo:
// it replaces the show's logo scene, or adds one before landing), then the
// new show compiles, plays, is checked and gets its fixes like an AI show:
// status "Logo · <name>" (warn) while it compiles, then "Logo · <name> · N
// drones" (cue) with N the logo scene's lit drones, then the safety verdict;
// issues raise the usual card and Fix all. A rejected file shows "Logo
// rejected · <reason>" on the card for 3 s, then the tiles again. If the
// bucket cannot be listed, the card says "Logos unavailable · the show plays
// on" and the show plays on: no network is ever needed for the demo.
//
// Owned by ConsoleUI, which provides the status row and the input pause.

import {LogoReject, fitLogoName} from "../Core/SvgLogo"
import {OPENING} from "../Core/Presets"
import {type LogoApplied, applyLogo, validateShowSpec} from "../Core/ShowSpec"
import {Copy, type TokenColorName} from "../Core/Tokens"
import {type ChoreographClient, type ChoreographResult} from "./ChoreographClient"
import {type LogoEntry, type LogoLibrary} from "./LogoLibrary"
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

/**
 * What the card slot asks of the console (at most 6 live targets): "chooser"
 * (chips and scrub recede), "typing" (chips recede), "logos" (chips, Compose,
 * play and scrub recede), or "none".
 */
export type ChooseMode = "none" | "chooser" | "typing" | "logos"

export interface ComposeHooks {
  /** The chooser opened: anything in the card slot (a Fixed card) gives way to it. */
  began(): void
  /** The chooser, the keyboard or the Logos card is up: controls recede and pause so at most 6 targets are live. */
  setChoosing(mode: ChooseMode): void
  /** Runs `fn` after `seconds` (a DelayedCallbackEvent on the owner). */
  delay(seconds: number, fn: () => void): void
  /** The status row's width and label cap height, cm, to fit a logo's name (L1). */
  statusFit(): {widthCm: number; capCm: number}
  /** Pauses (or resumes) input on every console control without changing its look. */
  setBusy(busy: boolean): void
  /** Holds a status until replaced (Composing…). */
  holdStatus(text: string, token: TokenColorName): void
  /** Shows a status for the status hold time, then the next queued one, then the scene label. */
  flashStatus(text: string, token: TokenColorName, queue: boolean): void
  clearStatus(): void
}

export type ComposeOutcome = "" | "composing" | "ai" | "fallback" | "logo" | "logo rejected" | "logos unavailable"
/** "logoMessage": a "Logo rejected" or "Logos unavailable" message is on the card. */
export type ComposeStage = "idle" | "choosing" | "typing" | "composing" | "logos" | "logoMessage"

/** The latest logo picked (L1), for tests and the log. */
export interface LogoRun {
  id: string
  /** As shown on the status row. */
  name: string
  applied: LogoApplied
  /** Lit drones of the logo scene once compiled; -1 before. */
  drones: number
  /** The status row copy once it plays, "" before. */
  status: string
  staged: StagedResult | null
}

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
  private logoEntries: LogoEntry[] = []
  /** Bumped whenever the Logos card closes, so a late listing is ignored. */
  private logoTicket = 0
  private logoRun: LogoRun | null = null

  constructor(
    private readonly player: ShowPlayer,
    private readonly card: PromptCard,
    private readonly client: ChoreographClient,
    private readonly hooks: ComposeHooks,
    readonly library: LogoLibrary,
    private readonly droneCount: number = 300,
  ) {}

  /** The latest logo picked, or null (tests read this). */
  get lastLogo(): LogoRun | null {
    return this.logoRun
  }

  /** The listed logos on the Logos card (tests read this). */
  get logoList(): readonly LogoEntry[] {
    return this.logoEntries
  }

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
    if (this.stage === "choosing" || this.stage === "typing" || this.stage === "logos" || this.stage === "logoMessage") {
      this.cancel()
      return
    }
    this.stage = "choosing"
    this.resumeOnClose = this.player.isPlaying
    this.player.pause()
    this.hooks.began()
    this.hooks.setChoosing("chooser")
    this.card.showChooser(SAMPLE_TITLES[this.nextSampleIndex])
    print(`${TAG} chooser: next sample ${this.nextSampleIndex + 1} of ${SAMPLE_PROMPTS.length}, or your idea`)
  }

  /** Closes the chooser or the keyboard without composing; a show that was playing plays on. */
  cancel(): void {
    if (this.stage !== "choosing" && this.stage !== "typing" && this.stage !== "logos" && this.stage !== "logoMessage") {
      return
    }
    const typing = this.stage === "typing"
    this.stage = "idle"
    this.logoTicket++
    if (typing) {
      this.keyboard.close()
    }
    this.hooks.setChoosing("none")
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
    this.hooks.setChoosing("typing")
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
    this.hooks.setChoosing("chooser")
    this.card.showChooser(SAMPLE_TITLES[this.nextSampleIndex])
  }

  // ------------------------------------------------------------ logos (L1)

  /** "Logos": the Logos card, loading, then the listed tiles (or "No logos yet", or "Logos unavailable"). */
  logos(): void {
    if (this.stage !== "choosing") {
      return
    }
    this.stage = "logos"
    this.hooks.setChoosing("logos")
    this.logoEntries = []
    this.card.showLogos("loading", [])
    const ticket = ++this.logoTicket
    print(`${TAG} logos: listing`)
    this.library.list().then((r) => {
      if (ticket !== this.logoTicket || this.stage !== "logos") {
        return
      }
      if (!r.ok) {
        this.logosUnavailable(r.reason)
        return
      }
      this.logoEntries = r.entries
      this.card.showLogos(r.entries.length > 0 ? "list" : "empty", r.entries)
    })
  }

  /** Back on the Logos card: the chooser again. */
  logosBack(): void {
    if (this.stage !== "logos") {
      return
    }
    this.logoTicket++
    this.backToChooser()
  }

  /** A tile: a rejected file shows its reason; a valid logo becomes the show's finale. */
  pickLogo(index: number): void {
    if (this.stage !== "logos" || index < 0 || index >= this.logoEntries.length) {
      return
    }
    const entry = this.logoEntries[index]
    if (!entry.result.ok || !entry.result.logo) {
      this.logoRejected(entry)
      return
    }
    this.applyPicked(entry)
  }

  private logoRejected(entry: LogoEntry): void {
    this.stage = "logoMessage"
    this.outcome = "logo rejected"
    this.reason = entry.result.detail
    const [headline, detail] = Copy.cardLines(Copy.logoRejected(entry.result.reason))
    this.card.showMessage(headline, detail, "warn")
    const ticket = this.logoTicket
    print(`${TAG} logo rejected: ${entry.id} (${entry.result.detail})`)
    this.hooks.delay(RESULT_HOLD_S, () => {
      if (ticket === this.logoTicket && this.stage === "logoMessage") {
        this.stage = "logos"
        this.card.showLogos("list", this.logoEntries)
      }
    })
  }

  private logosUnavailable(reason: string): void {
    // Nothing to pick: the flow closes and a show that was playing plays on, as the card says.
    this.stage = "idle"
    this.logoTicket++
    this.outcome = "logos unavailable"
    this.reason = reason
    this.hooks.setChoosing("none")
    const [headline, detail] = Copy.cardLines(Copy.logosUnavailable)
    this.card.showMessage(headline, detail, "warn")
    this.card.hideAfter(RESULT_HOLD_S)
    if (this.resumeOnClose && !this.player.activeIssue) {
      this.player.play()
    }
    print(`${TAG} logos unavailable (${reason})`)
  }

  /** Applies the logo to the loaded show's authored spec and compiles it like an AI show. */
  private applyPicked(entry: LogoEntry): void {
    const raw = this.player.authoredSpec(this.player.presetId)
    const base = validateShowSpec(raw ?? OPENING).spec
    const applied = applyLogo(base, entry.id)
    const fit = this.hooks.statusFit()
    const pendingName = fitLogoName(entry.id, (n) => Copy.logoPending(n), fit.widthCm, fit.capCm)
    const run: LogoRun = {
      id: entry.id,
      name: fitLogoName(entry.id, (n) => Copy.logoStatus(n, 300), fit.widthCm, fit.capCm),
      applied,
      drones: -1,
      status: "",
      staged: null,
    }
    this.logoRun = run
    this.stage = "composing"
    this.logoTicket++
    this.busy = true
    this.outcome = "composing"
    this.reason = ""
    this.pressedAt = getTime()
    this.hooks.setChoosing("none")
    this.hooks.setBusy(true)
    this.hooks.holdStatus(Copy.logoPending(pendingName), "warn")
    this.card.hideNow()
    print(`${TAG} logo ${entry.id} on ${this.player.presetId}: ${applied.change}`)
    this.player.compileStaged(
      "logo",
      applied.spec,
      {},
      true,
      (staged) => {
        if (run === this.logoRun) {
          this.logoChecked(run, staged)
        }
      },
      (staged) => {
        if (run === this.logoRun) {
          this.logoPlaying(run, staged)
        }
      },
    )
  }

  private logoPlaying(run: LogoRun, staged: StagedResult): void {
    const show = staged.show ?? this.player.compiled
    run.drones = show && show.scenes[run.applied.sceneIndex] ? show.scenes[run.applied.sceneIndex].activeCount : 0
    run.status = Copy.logoStatus(run.name, run.drones)
    this.done("logo")
    this.hooks.flashStatus(run.status, "cue", false)
    if (staged.report && staged.report.issues.length === 0) {
      this.hooks.flashStatus(Copy.safe(staged.report.closestPassM, staged.report.limits.minSeparationM), "safe", true)
    }
    print(`${TAG} logo show playing ${(getTime() - this.pressedAt).toFixed(1)} s after the pick: "${run.status}"; safety check running`)
  }

  private logoChecked(run: LogoRun, staged: StagedResult): void {
    run.staged = staged
    if (!staged.ok || !staged.report) {
      // Never expected (the logo passed its checks); Opening plays, like the AI fallback.
      this.reason = `logo compile failed: ${staged.error}`
      this.done("logo rejected")
      this.player.load("opening", true)
      const [headline, detail] = Copy.cardLines(Copy.logoRejected(LogoReject.cannotFly))
      this.card.showMessage(headline, detail, "warn")
      this.card.hideAfter(RESULT_HOLD_S)
      print(`${TAG} ${this.reason}`)
      return
    }
    print(`${TAG} logo show checked: ${staged.report.issues.length} issues, report ${staged.checkMs.toFixed(0)} ms`)
  }

  private compose(prompt: string, source: "sample" | "typed"): void {
    this.stage = "composing"
    this.prompt = prompt
    this.hooks.setChoosing("none")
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
