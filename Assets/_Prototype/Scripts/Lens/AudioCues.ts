// AudioCues (spec v1, sections 3 and 9, P2 and P3).
//
// Every sound is original, made with the CLAD build-sfx skill
// (Assets/_Prototype/Audio). No music.
//
//   tick      soft UI tick on every console press, low latency, 2 voices
//   swell     gentle swell when a show starts from 0:00
//   conflict  low two-note tone, mono, spatialized at the conflict location
//             (its voice moves to the ring; the camera has the AudioListener)
//   chime     soft resolve chime after a fix
//   sky swell the same swell, mono, spatialized at the show in the sky, when
//             the lift to Sky view ends (S2); direction only, no distance effect
//
// Six voices in total, at the spec limit of 6 sources at once. Button
// feedback (tick, chime) and the swell use LowLatency; the conflict tone
// keeps the Specs default LowPower, where a few tens of ms do not matter.
// The swell moved to LowLatency after the P4 review decisions: in LowPower,
// play() blocked the script for 48 to 160 ms in the preview, and an AI show
// now starts while its safety check still runs under the 50 ms frame limit.
// After P5 the swell became show_swell_short.wav (1.5 s mono, 132 KB, was
// 4.2 s stereo, 740 KB): the start step that plays it fell from 38.8-46.0 ms
// to 8.9-14.6 ms in the preview, so it still plays in the same frame as the
// playback start (no extra frame of delay).
// The sky swell keeps the Specs default LowPower, like the conflict tone (it is
// not tied to a press), and is warmed at start like the swell.
// Specs settings (playbackMode, spatial audio) are written in OnStart.

const TAG = "[AudioCues]"

/** Tick voices. Two is enough for double presses. */
const TICK_POOL = 2

@component
export class AudioCues extends BaseScriptComponent {
  /** Soft UI tick (ui_tick.wav). */
  @input tick: AudioTrackAsset
  /** Show-start swell (show_swell_short.wav, 1.5 s mono). */
  @input swell: AudioTrackAsset
  /** Low two-note conflict tone, mono (conflict_tone.wav). */
  @input conflictTone: AudioTrackAsset
  /** Soft resolve chime (resolve_chime.wav). */
  @input chime: AudioTrackAsset

  /** Tick volume, 0..1. */
  @input tickVolume: number = 0.7
  @input swellVolume: number = 0.45
  @input conflictVolume: number = 0.8
  @input chimeVolume: number = 0.6

  private readonly voices: AudioComponent[] = []
  private swellVoice: AudioComponent | null = null
  private chimeVoice: AudioComponent | null = null
  private conflictVoice: AudioComponent | null = null
  private conflictObject: SceneObject | null = null
  private skySwellVoice: AudioComponent | null = null
  private skySwellObject: SceneObject | null = null
  private next = 0
  private lastSwellMs = 0
  private readonly counts = {tick: 0, swell: 0, conflict: 0, chime: 0, skySwell: 0}

  onAwake(): void {
    if (!this.tick || !this.swell || !this.conflictTone || !this.chime) {
      print(`${TAG} ERROR: an input is not wired (tick, swell, conflictTone, chime)`)
      return
    }
    const host = this.getSceneObject()
    for (let i = 0; i < TICK_POOL; i++) {
      this.voices.push(this.voice(host, this.tick, this.tickVolume))
    }
    this.swellVoice = this.voice(host, this.swell, this.swellVolume)
    this.chimeVoice = this.voice(host, this.chime, this.chimeVolume)
    // The conflict voice sits on its own object so it can move to the conflict.
    this.conflictObject = global.scene.createSceneObject("ConflictTone")
    this.conflictObject.setParent(host)
    this.conflictVoice = this.voice(this.conflictObject, this.conflictTone, this.conflictVolume)
    // The sky swell also sits on its own object, moved to the show in the sky before it plays.
    this.skySwellObject = global.scene.createSceneObject("SkySwell")
    this.skySwellObject.setParent(host)
    this.skySwellVoice = this.voice(this.skySwellObject, this.swell, this.swellVolume)

    this.createEvent("OnStartEvent").bind(() => {
      for (const v of this.voices) {
        v.playbackMode = Audio.PlaybackMode.LowLatency
      }
      ;(this.chimeVoice as AudioComponent).playbackMode = Audio.PlaybackMode.LowLatency
      ;(this.swellVoice as AudioComponent).playbackMode = Audio.PlaybackMode.LowLatency
      const spatial = (this.conflictVoice as AudioComponent).spatialAudio
      spatial.enabled = true
      spatial.positionEffect.enabled = true
      spatial.distanceEffect.enabled = false
      spatial.directivityEffect.enabled = false
      const skySpatial = (this.skySwellVoice as AudioComponent).spatialAudio
      skySpatial.enabled = true
      skySpatial.positionEffect.enabled = true
      skySpatial.distanceEffect.enabled = false
      skySpatial.directivityEffect.enabled = false
      print(
        `${TAG} ${this.voices.length + 4} voices: ${this.voices.length} ticks + chime + swell LowLatency, conflict tone and sky swell spatial`,
      )
      // The first play() of the swell blocked the script for about 45 ms in the preview. Warm it now,
      // silent, while nothing time-critical runs, so a show start never pays it inside a frame budget.
      const sw = this.swellVoice as AudioComponent
      const w0 = getRealTimeNanos()
      sw.volume = 0
      sw.play(1)
      sw.stop(false)
      sw.volume = this.swellVolume
      const sky = this.skySwellVoice as AudioComponent
      sky.volume = 0
      sky.play(1)
      sky.stop(false)
      sky.volume = this.swellVolume
      print(`${TAG} swell and sky swell warmed in ${((getRealTimeNanos() - w0) / 1e6).toFixed(1)} ms`)
    })
  }

  /** Plays the UI tick. Safe to call on every press. */
  playTick(): void {
    if (this.voices.length === 0) {
      return
    }
    const v = this.voices[this.next]
    this.next = (this.next + 1) % this.voices.length
    restart(v)
    this.counts.tick++
  }

  /** Gentle swell when a show starts. */
  playSwell(): void {
    if (this.swellVoice) {
      const t0 = getRealTimeNanos()
      restart(this.swellVoice)
      this.counts.swell++
      this.lastSwellMs = (getRealTimeNanos() - t0) / 1e6
    }
  }

  /**
   * The show-start swell from a world position (cm): the show in the sky, when
   * the lift to Sky view ends. Direction only: the distance effect is off.
   */
  playSwellFrom(worldPosition: vec3): void {
    if (this.skySwellVoice && this.skySwellObject) {
      const t0 = getRealTimeNanos()
      this.skySwellObject.getTransform().setWorldPosition(worldPosition)
      restart(this.skySwellVoice)
      this.counts.skySwell++
      this.lastSwellMs = (getRealTimeNanos() - t0) / 1e6
    }
  }

  /** Where the sky swell plays from, world cm (tests read this). */
  get skySwellPosition(): vec3 {
    return this.skySwellObject ? this.skySwellObject.getTransform().getWorldPosition() : vec3.zero()
  }

  /** How long the last swell play() call took, ms (for the frame-budget report). */
  get lastSwellPlayMs(): number {
    return this.lastSwellMs
  }

  /** Low two-note tone from a world position (cm), the conflict location. */
  playConflictAt(worldPosition: vec3): void {
    if (!this.conflictVoice || !this.conflictObject) {
      return
    }
    this.conflictObject.getTransform().setWorldPosition(worldPosition)
    restart(this.conflictVoice)
    this.counts.conflict++
  }

  /**
   * Moves the conflict tone without restarting it (Sky view: it follows the
   * ring into the sky). Direction only: the distance effect is off.
   */
  moveConflictTo(worldPosition: vec3): void {
    if (this.conflictObject) {
      this.conflictObject.getTransform().setWorldPosition(worldPosition)
    }
  }

  /** Where the conflict tone plays from, world cm (tests read this). */
  get conflictPosition(): vec3 {
    return this.conflictObject ? this.conflictObject.getTransform().getWorldPosition() : vec3.zero()
  }

  /** Stops the conflict tone (issue cleared). */
  stopConflict(): void {
    if (this.conflictVoice && this.conflictVoice.isPlaying()) {
      this.conflictVoice.stop(true)
    }
  }

  /** Soft resolve chime. */
  playChime(): void {
    if (this.chimeVoice) {
      restart(this.chimeVoice)
      this.counts.chime++
    }
  }

  /** How many ticks have played since start (for tests and logs). */
  get tickCount(): number {
    return this.counts.tick
  }

  /** Cue counts since start: tick, swell, conflict, chime (for tests and logs). */
  get cueCounts(): Readonly<{tick: number; swell: number; conflict: number; chime: number; skySwell: number}> {
    return this.counts
  }

  private voice(obj: SceneObject, track: AudioTrackAsset, volume: number): AudioComponent {
    const audio = obj.createComponent("Component.AudioComponent") as AudioComponent
    audio.audioTrack = track
    audio.volume = volume
    return audio
  }
}

function restart(v: AudioComponent): void {
  if (v.isPlaying()) {
    v.stop(false)
  }
  v.play(1)
}
