/**
 * Dev only (stays disabled): checks that the system keyboard opens from a Lens
 * and returns text in the Preview. Requests the keyboard 1 s after start and
 * logs every callback. Type on the Mac keyboard with Preview 1 focused.
 */
@component
export class KeyboardProbe extends BaseScriptComponent {
  @input delayS: number = 1.0

  private text = ""

  onAwake(): void {
    const ev = this.createEvent("DelayedCallbackEvent")
    ev.bind(() => this.open())
    ev.reset(this.delayS)
  }

  private open(): void {
    const sys = (global as any).textInputSystem as TextInputSystem
    print("[KeyboardProbe] textInputSystem present: " + (sys != null))
    if (sys == null) return
    const o = new TextInputSystem.KeyboardOptions()
    o.keyboardType = TextInputSystem.KeyboardType.Text
    o.returnKeyType = TextInputSystem.ReturnKeyType.Done
    o.enablePreview = true
    o.onTextChanged = (t: string, r: vec2) => {
      this.text = t
      print("[KeyboardProbe] text changed: \"" + t + "\" len " + t.length)
    }
    o.onReturnKeyPressed = () => {
      print("[KeyboardProbe] return pressed, text: \"" + this.text + "\"")
      sys.dismissKeyboard()
    }
    o.onKeyboardStateChanged = (open: boolean) => {
      print("[KeyboardProbe] keyboard " + (open ? "opened" : "closed"))
    }
    o.onError = (code: number, desc: string) => {
      print("[KeyboardProbe] error " + code + ": " + desc)
    }
    sys.requestKeyboard(o)
    print("[KeyboardProbe] requestKeyboard called")
  }
}
