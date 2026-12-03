// SKYCUE design tokens (spec v1, section 3).
//
// Core module: engine-agnostic, no Lens APIs, so it also runs in Node tests and,
// later, in the web viewer. Colors are plain hex strings. The Lens theme
// (Scripts/Lens/SkycueTheme.ts) converts them; nothing else may define a color.
//
// Principle: warm light is the show, cool light is the tool. The display is
// additive, so black is transparent. Things recede by lowering intensity or
// opacity, never by darkening toward black.

/** Interface chrome. `cue` is the only accent. */
export const ChromeColors = {
  /** Primary actions, focus, AI glyph, leader lines. The only accent. */
  cue: "#5FE6FF",
  /** Venue lines, drawn at 35 to 45 % intensity. */
  blueprint: "#9FB4FF",
  /** Primary text. */
  text: "#F5F7FF",
  /** Secondary text. Never dimmer than this. */
  textMuted: "#B7C2E6",
} as const

/** Safety states. `conflict` appears only for a safety issue. */
export const SafetyColors = {
  /** Safe status, resolve ripple. */
  safe: "#6BFFB3",
  /** Composing and attention states. */
  warn: "#FFC94D",
  /** Safety issues only. */
  conflict: "#FF6464",
} as const

/** Drone colors a show can choose. */
export const ShowPalette = {
  white: "#F4F7FF",
  warm: "#FFE3B0",
  gold: "#FFC24D",
  coral: "#FF7A6B",
  rose: "#FF8FD1",
  violet: "#B89BFF",
  sky: "#7FD8FF",
  mint: "#7DFFC4",
} as const

export type ChromeColorName = keyof typeof ChromeColors
export type SafetyColorName = keyof typeof SafetyColors
export type ShowColorName = keyof typeof ShowPalette
export type TokenColorName = ChromeColorName | SafetyColorName | ShowColorName

/** Drones default to warm white. */
export const DEFAULT_SHOW_COLOR: ShowColorName = "warm"

/** Ordered show palette names, for UI lists and validation. */
export const SHOW_COLOR_NAMES: readonly ShowColorName[] = [
  "white",
  "warm",
  "gold",
  "coral",
  "rose",
  "violet",
  "sky",
  "mint",
]

/** Every token by name, in display order: chrome, safety, show. */
export const AllColors: Readonly<Record<TokenColorName, string>> = {
  ...ChromeColors,
  ...SafetyColors,
  ...ShowPalette,
}

/** Intensity rules for additive light. Values are 0..1 multipliers, never darkening. */
export const Intensity = {
  /** Venue blueprint lines are drawn at 35 to 45 % intensity. */
  blueprintMin: 0.35,
  blueprintMax: 0.45,
  /** Console opacity after 4 s without hover during playback. */
  consoleDimmed: 0.5,
  /** Soft fill behind a status pill or card: the token at low intensity. */
  pillFill: 0.16,
} as const

/**
 * Typography (spec section 3). Text is sized by visual angle, not by a fixed
 * distance: cap heights are degrees seen from the start pose, and the Lens
 * theme converts them to cm at each text's real distance from the eye.
 */
export const Typography = {
  /**
   * UI family (OFL). The spec prefers Manrope, but Lens Text has no OpenType `tnum`
   * switch and Manrope's default digits are proportional. Rethink Sans has tabular
   * digits by default and a 400 to 800 variable weight axis, so it is the spec's
   * fallback: "the closest OFL grotesk that has tabular numerals".
   */
  family: "Rethink Sans",
  /** Body text weight. Nothing below 500: thin strokes disappear on waveguides. */
  weightBody: 500,
  /** Title weight. */
  weightTitle: 600,
  /** Lowest allowed weight. */
  weightMin: 500,
  /** Cap height, degrees of visual angle from the start pose. */
  titleCapDeg: 1.15,
  bodyCapDeg: 0.74,
  /** Labels and numbers: at least this. */
  labelCapDeg: 0.68,
  /** Wordmark letter spacing, as a fraction of the em. */
  wordmarkTracking: 0.08,
  /** Review boards in _DevTests are read at about this distance; product UI uses its real distance. */
  reviewDistanceCm: 70,
} as const

/** Layout and targets (spec section 3). All values in cm. */
export const Layout = {
  /** Console Frame, cm (spec section 3: 18 x 8, grown to 21 x 10.5 for visual-angle text and row spacing after P3). */
  consoleWidthCm: 21,
  consoleHeightCm: 10.5,
  /** Rows of the console stay at least this far apart (P3 review). */
  rowGapMinCm: 0.3,
  paddingCm: 1,
  gridCm: 0.5,
  primaryButtonMinHeightCm: 3,
  /** At most this many interactive targets visible at once. */
  maxVisibleTargets: 6,
} as const

/** Motion (spec section 3). Durations in ms, rates in Hz. */
export const Motion = {
  uiFadeMs: 180,
  uiScaleFrom: 0.96,
  uiStaggerMs: 30,
  dronePowerOnMs: 300,
  /** Twinkle: +/- 8 % brightness. It must stay subtle. */
  twinkleAmplitude: 0.08,
  twinkleHzMin: 0.6,
  twinkleHzMax: 1.2,
  conflictPulseHz: 1.2,
  resolveRippleMs: 600,
  consoleDimDelayMs: 4000,
  /** How long a status verdict ("Safe · …", "Composed by AI · …") holds on the status row before the scene label returns. */
  statusHoldMs: 3000,
  /** Peak of d/dt smoothstep(t) on [0, 1]. The speed check must use this exact factor. */
  smoothstepPeakSpeedFactor: 1.5,
} as const

/**
 * The single easing function for drone transitions: 3t^2 - 2t^3, clamped to [0, 1].
 * The safety speed check relies on its peak speed factor (Motion.smoothstepPeakSpeedFactor).
 */
export function smoothstep(t: number): number {
  const x = t <= 0 ? 0 : t >= 1 ? 1 : t
  return x * x * (3 - 2 * x)
}

/** UI copy (spec section 3). English, calm and short. */
export const Copy = {
  idle: (droneCount: number): string => `${droneCount} drones ready`,
  playing: (sceneIndex: number, sceneCount: number, sceneName: string): string =>
    `Scene ${sceneIndex} of ${sceneCount} · ${sceneName}`,
  takeoff: "Takeoff",
  landing: "Landing",
  composing: "Composing…",
  aiSuccess: (seconds: number): string => `Composed by AI · ${seconds.toFixed(1)} s`,
  aiFallback: "AI unavailable · playing Opening",
  safe: (closestPassM: number): string => `Safe · closest pass ${closestText(closestPassM)}`,
  // Safety card (spec section 3, P3 review): a headline, then one detail
  // line. The card is narrower than the detail at the label size, so it
  // breaks the detail at its own " · " separator (cardLines); the words never
  // change.
  tooDenseHeadline: "Too dense",
  tooDense: (valueM: number, minM: number): string => `${formatNumber(valueM)} m apart · min ${formatNumber(minM)} m`,
  tooFastHeadline: "Too fast",
  tooFast: (valueMs: number, maxMs: number): string => `${formatNumber(valueMs)} m/s · max ${formatNumber(maxMs)} m/s`,
  /** Not in the spec's copy table: bounds issues cannot occur by construction (dev and test only). */
  outOfBoundsHeadline: "Out of bounds",
  outOfBounds: (valueM: number): string => `${formatNumber(valueM)} m out · flight envelope`,
  /** The same card after the fix (in `safe`), with the result and its cost. No button. */
  fixedHeadline: "Fixed",
  /** The "lit" part appears only when Respace turned drones off (P4 review). */
  respaced: (closestPassM: number, lit: number, litBefore: number): string =>
    lit < litBefore
      ? `Closest ${closestText(closestPassM)} · ${lit} of ${litBefore} lit`
      : `Closest ${closestText(closestPassM)}`,
  slowedDown: (peakMps: number, addedS: number): string => `Peak ${formatNumber(peakMps)} m/s · show +${formatNumber(addedS)} s`,
  /** Fix all's button: one button for every issue group in the show (P4 review). */
  fixAll: (groups: number): string => `Fix all · ${groups}`,
  /**
   * The Fixed card after Fix all: the total cost (time added, and lit drones
   * when Respace turned some off), with the closest pass when there is room.
   */
  fixedAll: (closestPassM: number, addedS: number, lit: number, litBefore: number): string => {
    const time = `show ${addedS < 0 ? "-" : "+"}${formatNumber(Math.abs(addedS))} s`
    if (lit < litBefore) {
      return addedS !== 0 ? `Show ${time.slice(5)} · ${lit} of ${litBefore} lit` : `Closest ${closestText(closestPassM)} · ${lit} of ${litBefore} lit`
    }
    return `Closest ${closestText(closestPassM)} · ${time}`
  },
  /**
   * The card after a fix that could not clear every issue (decision after the
   * P4 review: never "Fixed" unless the show has zero issues). Headline in
   * `warn`, then how many issues are left and the worst one's value. No button.
   */
  partlyFixedHeadline: "Partly fixed",
  partlyFixed: (left: number, worstValue: string): string => `${left} issue${left === 1 ? "" : "s"} left · ${worstValue}`,
  /** The value part of an issue, for the Partly fixed card: "1.4 m apart", "5.9 m/s", "2 m out". */
  issueValue: (type: "density" | "speed" | "bounds", value: number): string =>
    type === "density"
      ? // Below 0.1 m one decimal would read "0 m apart": show two, at least 0.01.
        `${value < 0.095 ? Math.max(value, 0.01).toFixed(2) : formatNumber(value)} m apart`
      : type === "speed"
        ? `${formatNumber(value)} m/s`
        : `${formatNumber(value)} m out`,
  /** Status while playback waits for the safety check of the part it reached (decision after the P4 review). */
  checking: "Checking…",
  /** Splits card copy at its separators into display lines. */
  cardLines: (text: string): string[] => text.split(" · "),
  /** Elapsed and total time, "0:31 / 1:12". */
  clock: (elapsed: string, total: string): string => `${elapsed} / ${total}`,
  respace: "Respace",
  slowDown: "Slow down",
} as const

/** One decimal, without a trailing ".0": 60 -> "60", 4.83 -> "4.8", 0.1 -> "0.1". */
export function formatNumber(value: number): string {
  const r = Math.round(value * 10) / 10
  return Number.isInteger(r) ? r.toFixed(0) : r.toFixed(1)
}

/** A closest pass in meters; Infinity means no pair came within 2 x the minimum separation (3 m). */
function closestText(closestPassM: number): string {
  return Number.isFinite(closestPassM) ? `${formatNumber(closestPassM)} m` : "over 3 m"
}

/** Parses "#RRGGBB" into 0..1 sRGB components. Throws on malformed input. */
export function hexToRgb01(hex: string): {r: number; g: number; b: number} {
  const match = /^#([0-9a-fA-F]{6})$/.exec(hex)
  if (!match) {
    throw new Error(`[Tokens] Not a #RRGGBB color: ${hex}`)
  }
  const value = parseInt(match[1], 16)
  return {
    r: ((value >> 16) & 0xff) / 255,
    g: ((value >> 8) & 0xff) / 255,
    b: (value & 0xff) / 255,
  }
}
