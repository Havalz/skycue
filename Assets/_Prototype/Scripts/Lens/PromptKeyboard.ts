// PromptKeyboard (decision after P5r: typed prompt, "Your idea").
//
// A thin wrapper around the system keyboard (global.textInputSystem). It
// opens a Text keyboard with its own preview and a Done key, and hands the
// owner every text change, the submitted text on Done, and a close without
// Done. The text it reports is cleaned like the server does (Core cleanPrompt:
// control characters out, at most 280 characters); each change also carries the
// cleaned length before the cut, so the card can show "Trimmed to 280
// characters" before Done (decision after P5t: nothing is cut silently).
//
// Verified in Preview 1 (SPECS 27 simulation, LS 5.25, Dec 3, 2026): the
// request opens the keyboard (onKeyboardStateChanged true), text typed on the
// Mac keyboard arrives key by key through onTextChanged, Done fires
// onReturnKeyPressed, and dismissKeyboard closes it. The hidden headless
// preview never opens it, and Lens Studio's injected key events do not reach
// it, so tests type through devType / devDone, which call the same handlers
// the system calls.

import {PROMPT_MAX_CHARS, cleanPrompt, collapsePrompt} from "../Core/ShowSpec"

const TAG = "[Keyboard]"

export interface PromptKeyboardHandlers {
  /**
   * Every keystroke: the text so far, cleaned (at most 280 characters, as it would be sent), and the
   * length of the cleaned text before the cut, so the card can count it and say when it will be trimmed.
   */
  changed(text: string, chars: number): void
  /** Done with the text, cleaned (may be empty). The keyboard is already dismissed. */
  submitted(text: string): void
  /** Closed without Done (the user dismissed it, or another request took it). */
  closed(): void
}

export class PromptKeyboard {
  private handlers: PromptKeyboardHandlers | null = null
  private raw = ""
  private requests = 0
  private systemOpen = false

  /** True between open() and Done or close (tests read this). */
  get isOpen(): boolean {
    return this.handlers !== null
  }

  /** True while the system reports the keyboard shown (tests read this; never true in a headless preview). */
  get isSystemOpen(): boolean {
    return this.systemOpen
  }

  /** How many times the system keyboard was requested (tests read this). */
  get requestCount(): number {
    return this.requests
  }

  open(handlers: PromptKeyboardHandlers): void {
    this.handlers = handlers
    this.raw = ""
    this.requests++
    const sys = (global as unknown as {textInputSystem?: TextInputSystem}).textInputSystem
    if (!sys) {
      print(`${TAG} ERROR: no textInputSystem in this runtime`)
      return
    }
    const o = new TextInputSystem.KeyboardOptions()
    o.keyboardType = TextInputSystem.KeyboardType.Text
    o.returnKeyType = TextInputSystem.ReturnKeyType.Done
    o.enablePreview = true
    o.initialText = ""
    o.onTextChanged = (text: string) => this.typed(text)
    o.onReturnKeyPressed = () => this.done()
    o.onKeyboardStateChanged = (open: boolean) => this.stateChanged(open)
    o.onError = (code: number, description: string) => print(`${TAG} error ${code}: ${description}`)
    sys.requestKeyboard(o)
    print(`${TAG} requested (Text, Done, preview on, max ${PROMPT_MAX_CHARS} characters)`)
  }

  /** Closes the keyboard without submitting (Compose pressed again, or an issue took the slot). */
  close(): void {
    if (!this.handlers) {
      return
    }
    const h = this.handlers
    this.handlers = null
    this.dismiss()
    h.closed()
  }

  /** Test only: what the system calls on a keystroke, with the whole text so far. */
  devType(text: string): void {
    this.typed(text)
  }

  /** Test only: what the system calls when Done is pressed. */
  devDone(): void {
    this.done()
  }

  // ------------------------------------------------------------ internals

  private typed(text: string): void {
    if (!this.handlers) {
      return
    }
    this.raw = text
    this.handlers.changed(cleanPrompt(text), collapsePrompt(text).length)
  }

  private done(): void {
    if (!this.handlers) {
      return
    }
    const h = this.handlers
    this.handlers = null
    const text = cleanPrompt(this.raw)
    this.dismiss()
    print(`${TAG} done: ${text.length} characters${this.raw.length > PROMPT_MAX_CHARS ? ` (cut from ${this.raw.length})` : ""}`)
    h.submitted(text)
  }

  private stateChanged(open: boolean): void {
    this.systemOpen = open
    print(`${TAG} ${open ? "opened" : "closed"}`)
    if (!open && this.handlers) {
      // Closed by the system or the user without Done.
      const h = this.handlers
      this.handlers = null
      h.closed()
    }
  }

  private dismiss(): void {
    const sys = (global as unknown as {textInputSystem?: TextInputSystem}).textInputSystem
    if (sys) {
      sys.dismissKeyboard()
    }
  }
}
