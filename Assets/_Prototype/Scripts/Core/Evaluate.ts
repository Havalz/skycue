// Show player math (spec v1, section 5): evaluate(compiled, t).
//
// Core module: engine-agnostic, no Lens APIs.
//
// A pure function of time: the same show and t always give the same positions,
// colors and LED levels, whatever was evaluated before. The Lens renderer, the
// safety sampler (P3), LEAF and the later web viewer all use it, which is why
// scrubbing is exact. Every drone moves on a straight line with the same
// smoothstep timing (Tokens.smoothstep); colors and LED levels blend with the
// same curve.

import type {CompiledShow, Segment} from "./Compiler"
import {Copy, Motion, smoothstep} from "./Tokens"

export interface ShowFrame {
  /** Show time this frame was evaluated at, seconds (clamped to the show). */
  t: number
  /** Meters, xyz per drone. */
  positions: Float32Array
  /** 0..1 rgb per drone. */
  colors: Float32Array
  /** LED level per drone: 1 = on, 0 = off, in between while fading. */
  ledOn: Float32Array
  /** Index into compiled.segments. */
  segmentIndex: number
}

/** Allocates a frame once; pass it to evaluate() every update to avoid garbage. */
export function createShowFrame(show: CompiledShow): ShowFrame {
  const n = show.droneCount
  return {
    t: 0,
    positions: new Float32Array(n * 3),
    colors: new Float32Array(n * 3),
    ledOn: new Float32Array(n),
    segmentIndex: 0,
  }
}

/** Clamps t into [0, duration]. NaN reads as 0. */
export function clampTime(show: CompiledShow, t: number): number {
  return t > 0 ? (t < show.duration ? t : show.duration) : 0
}

/** The segment that contains t. A boundary belongs to the later segment, except at the end. */
export function segmentIndexAt(show: CompiledShow, t: number): number {
  const segs = show.segments
  const time = clampTime(show, t)
  let lo = 0
  let hi = segs.length - 1
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1
    if (segs[mid].t0 <= time) {
      lo = mid
    } else {
      hi = mid - 1
    }
  }
  return lo
}

/**
 * Playback rate at show time t: Motion.padPlaybackRate during takeoff and
 * landing, 1 for the scenes (decision after P5r). It scales only how fast
 * playback moves through show time; show time itself stays real.
 */
export function playbackRateAt(show: CompiledShow, t: number): number {
  const kind = show.segments[segmentIndexAt(show, t)].kind
  return kind === "takeoff" || kind === "landing" ? Motion.padPlaybackRate : 1
}

/**
 * Show time after `realDt` seconds of playback from t, at each segment's
 * playback rate: a frame that crosses from takeoff into the first scene plays
 * the takeoff part at 4x and the rest at 1x, so the result does not depend on
 * the frame rate. Stops at the show's end. No allocation (called every frame).
 */
export function advanceShowTime(show: CompiledShow, t: number, realDt: number): number {
  const segs = show.segments
  let time = clampTime(show, t)
  let remaining = realDt > 0 ? realDt : 0
  let index = segmentIndexAt(show, time)
  while (remaining > 0 && time < show.duration) {
    const seg = segs[index]
    const kind = seg.kind
    const rate = kind === "takeoff" || kind === "landing" ? Motion.padPlaybackRate : 1
    const realLeft = (seg.t1 - time) / rate
    if (realLeft > remaining || index === segs.length - 1) {
      time += remaining * rate
      remaining = 0
    } else {
      time = seg.t1
      remaining -= realLeft
      index++
    }
  }
  return time < show.duration ? time : show.duration
}

/** Positions, colors and LED levels of every drone at time t. */
export function evaluate(show: CompiledShow, t: number, out: ShowFrame = createShowFrame(show)): ShowFrame {
  const time = clampTime(show, t)
  const index = segmentIndexAt(show, time)
  const seg = show.segments[index]
  const a = show.keyframes[seg.from]
  const b = show.keyframes[seg.to]
  const e = blendFactor(seg, time)
  const n = show.droneCount

  const pa = a.positions
  const pb = b.positions
  const ca = a.colors
  const cb = b.colors
  const pos = out.positions
  const col = out.colors
  for (let k = 0; k < n * 3; k++) {
    pos[k] = pa[k] + (pb[k] - pa[k]) * e
    col[k] = ca[k] + (cb[k] - ca[k]) * e
  }
  const la = a.led
  const lb = b.led
  const led = out.ledOn
  for (let i = 0; i < n; i++) {
    led[i] = la[i] + (lb[i] - la[i]) * e
  }
  out.t = time
  out.segmentIndex = index
  return out
}

/** Smoothstep progress through a segment; holds are always 0. */
function blendFactor(seg: Segment, t: number): number {
  if (seg.from === seg.to) {
    return 0
  }
  const dur = seg.t1 - seg.t0
  return dur > 0 ? smoothstep((t - seg.t0) / dur) : 1
}

/**
 * The console's scene label at time t (spec copy table): idle copy on the pad,
 * "Takeoff · 4×" on the way up, "Scene i of n · Name" while a scene forms or
 * holds, and "Landing · 4×" on the way down (both play at Motion.padPlaybackRate).
 */
export function sceneLabelAt(show: CompiledShow, t: number): string {
  if (!(t > 0) || t >= show.duration) {
    return Copy.idle(show.droneCount)
  }
  const seg = show.segments[segmentIndexAt(show, t)]
  if (seg.kind === "takeoff") {
    return Copy.takeoff
  }
  if (seg.kind === "landing") {
    return Copy.landing
  }
  const scene = show.scenes[seg.sceneIndex]
  return Copy.playing(seg.sceneIndex + 1, show.scenes.length, scene.label)
}

/**
 * The console heading (UI polish) at time t: where playback is, for the eyebrow after the show
 * title ("2 OF 4", "4×" on the pad, "READY" before and after), and the title under it (the scene
 * name, "Takeoff", "Landing", or "300 drones"). The same segments as sceneLabelAt.
 */
export function consoleHeadingAt(show: CompiledShow, t: number): {where: string; title: string} {
  if (!(t > 0) || t >= show.duration) {
    return {where: Copy.eyebrowReady, title: Copy.titleIdle}
  }
  const seg = show.segments[segmentIndexAt(show, t)]
  if (seg.kind === "takeoff" || seg.kind === "landing") {
    return {where: Copy.eyebrowPad, title: seg.kind === "takeoff" ? Copy.titleTakeoff : Copy.titleLanding}
  }
  return {where: Copy.eyebrowScene(seg.sceneIndex + 1, show.scenes.length), title: show.scenes[seg.sceneIndex].label}
}

/** Elapsed and total as two strings, for the scrub row's two ends (UI polish). */
export function formatClockEnds(t: number, duration: number): {elapsed: string; total: string} {
  return {elapsed: formatClock(t), total: formatClock(duration)}
}

/** Elapsed and total, "0:31 / 1:12" (spec section 3). */
export function formatClockPair(t: number, duration: number): string {
  return Copy.clock(formatClock(t), formatClock(duration))
}

/** "m:ss" with tabular digits in the UI font. */
export function formatClock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds + 1e-6))
  const m = Math.floor(s / 60)
  const r = s % 60
  return `${m}:${r < 10 ? "0" : ""}${r}`
}
