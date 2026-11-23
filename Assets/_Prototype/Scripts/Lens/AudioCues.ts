// AudioCues (spec v1, sections 3 and 9).
//
// P2 has one cue: the soft UI tick on every console press, in low-latency
// playback mode (Specs defaults every AudioComponent to LowPower, which adds
// latency; button feedback needs LowLatency, and it is settable only from
// script). A small pool lets fast repeated presses overlap instead of cutting
// each other off. The swell, conflict tone and resolve chime arrive in P3.
//
// Sources stay well under the spec limit of 6 playing at once.

const TAG = "[AudioCues]"

/** Tick voices. Two is enough for double presses. */
const TICK_POOL = 2

@component
export class AudioCues extends BaseScriptComponent {
  /** Soft UI tick (Assets/_Prototype/Audio/ui_tick.wav, made with build-sfx). */
  @input tick: AudioTrackAsset

  /** Tick volume, 0..1. */
  @input tickVolume: number = 0.7

  private readonly voices: AudioComponent[] = []
  private next = 0
  private ticks = 0

  onAwake(): void {
    if (!this.tick) {
      print(`${TAG} ERROR: tick input is not wired`)
      return
    }
    for (let i = 0; i < TICK_POOL; i++) {
      const audio = this.getSceneObject().createComponent("Component.AudioComponent") as AudioComponent
      audio.audioTrack = this.tick
      audio.volume = this.tickVolume
      this.voices.push(audio)
    }
    // Property writes belong in OnStart (specs-audio).
    this.createEvent("OnStartEvent").bind(() => {
      for (const v of this.voices) {
        v.playbackMode = Audio.PlaybackMode.LowLatency
      }
      print(`${TAG} ${this.voices.length} tick voices, LowLatency`)
    })
  }

  /** Plays the UI tick. Safe to call on every press. */
  playTick(): void {
    if (this.voices.length === 0) {
      return
    }
    const v = this.voices[this.next]
    this.next = (this.next + 1) % this.voices.length
    if (v.isPlaying()) {
      v.stop(false)
    }
    v.play(1)
    this.ticks++
  }

  /** How many ticks have played since start (for tests and logs). */
  get tickCount(): number {
    return this.ticks
  }
}
