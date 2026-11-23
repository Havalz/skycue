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
  /** Console Frame, cm (spec section 3: 18 x 8, grown to 21 x 9.5 for visual-angle text after P2). */
  consoleWidthCm: 21,
  consoleHeightCm: 9.5,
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
  /** How long a safety verdict ("Safe · …", "Fixed · …") holds on the status row before the scene label returns. */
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
  safe: (closestPassM: number): string => `Safe · closest pass ${closestPassM.toFixed(1)} m`,
  tooDense: (valueM: number, minM: number): string =>
    `Too dense · ${valueM.toFixed(1)} m (min ${minM.toFixed(1)} m)`,
  tooFast: (valueMs: number, maxMs: number): string =>
    `Too fast · ${valueMs.toFixed(1)} m/s (max ${formatLimit(maxMs)} m/s)`,
  /**
   * The same issue copy broken into three lines for the safety card (headline,
   * value, limit), so it fits beside the console at the label size. Breaks
   * only at the copy's own separators; the words are unchanged.
   */
  tooDenseLines: (valueM: number, minM: number): [string, string, string] => [
    "Too dense",
    `${valueM.toFixed(1)} m`,
    `(min ${minM.toFixed(1)} m)`,
  ],
  tooFastLines: (valueMs: number, maxMs: number): [string, string, string] => [
    "Too fast",
    `${valueMs.toFixed(1)} m/s`,
    `(max ${formatLimit(maxMs)} m/s)`,
  ],
  /** Not in the spec's copy table: bounds issues cannot occur in the presets (dev and test only). */
  outOfBoundsLines: (valueM: number): [string, string, string] => ["Out of bounds", `${valueM.toFixed(1)} m out`, "(flight envelope)"],
  resolved: (closestPassM: number): string => `Fixed · closest pass ${closestPassM.toFixed(1)} m`,
  /** Elapsed and total time, "0:31 / 1:12". */
  clock: (elapsed: string, total: string): string => `${elapsed} / ${total}`,
  respace: "Respace",
  slowDown: "Slow down",
} as const

function formatLimit(value: number): string {
  return Number.isInteger(value) ? value.toFixed(0) : value.toFixed(1)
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
