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
  /** Panel hairline (UI polish): the `cue` border around the console and every card, at about 20 %. */
  hairline: 0.2,
  /**
   * Primary buttons (U2: Play, Fix all, Respace, Slow down): a `cue` fill and border, set through the UIKit
   * visual's own per-state gradient setters, so the primary action is the most prominent control and never
   * reads as disabled (UIKit's own Primary is a grey #5B615F fill with #CCCCCC text). The text uses the
   * `text` token at full intensity (ElementContent's text color override).
   */
  primaryFill: 0.34,
  primaryFillHover: 0.46,
  primaryFillPressed: 0.22,
  primaryBorder: 0.9,
  primaryBorderHover: 1,
  primaryBorderPressed: 0.6,
  /** Logos card while loading: placeholder tiles pulse slowly between these opacities. */
  loadingMin: 0.25,
  loadingMax: 0.55,
  /** A rejected logo's placeholder preview. */
  rejectedPreview: 0.3,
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
  /**
   * Rethink Sans 500 vertical metrics, in cap heights (cap 700 of 1000 units; ascenders are cap height;
   * the deepest descender, g, is 232): used to center a two-line label block in a row (U2).
   */
  descenderCaps: 232 / 700,
  /** Cap height, degrees of visual angle from the start pose. */
  titleCapDeg: 1.15,
  /**
   * Panel headings (UI polish): the console's scene name and a card's headline, SemiBold.
   * 0.9 deg rather than the brief's 1.0 so the scene name and the status pill share one row
   * of the 21.6 cm content width (decision during the UI polish).
   */
  headingCapDeg: 0.9,
  bodyCapDeg: 0.74,
  /** Labels and numbers: at least this. */
  labelCapDeg: 0.68,
  /** Wordmark letter spacing, as a fraction of the em. */
  wordmarkTracking: 0.08,
  /** Eyebrow letter spacing (UI polish): caps at the label size, +12 % of the em, in textMuted. */
  eyebrowTracking: 0.12,
  /** Review boards in _DevTests are read at about this distance; product UI uses its real distance. */
  reviewDistanceCm: 70,
} as const

/** Layout and targets (spec section 3). All values in cm. */
export const Layout = {
  /**
   * Console Frame, cm (spec section 3: 18 x 8, grown to 21 x 10.5 for visual-angle text and row spacing
   * after P3, to 24 x 15 for the five-row layout of the UI polish, and to 16 cm tall in U2 so the
   * chooser's two-line rows get real inner padding at the fixed 0.68 deg label size; every card has
   * the same height so top and bottom edges align; the section 4 fit checks pass).
   */
  consoleWidthCm: 24,
  consoleHeightCm: 16,
  /**
   * Two label lines in one block (a title over a muted line, a badge over a reason): centers 1.02 cm
   * above and 0.64 cm below the block's middle (U2; was 0.9 / 0.76). Lens Text centers the cap height,
   * so with the 1.66 cm pitch at 0.68 deg (cap 1.163 cm, descender 0.385 cm) this centers the glyphs
   * from cap top to descender bottom (3.21 cm) in the block: the U1 offsets left 0.02 cm under the
   * lower line's descenders in a 3.5 cm row.
   */
  twoLineUpCm: 1.02,
  twoLineDownCm: 0.64,
  /** The eyebrow row at the top of the console and every card, cm. */
  eyebrowRowCm: 1.5,
  /**
   * Compose chooser (U2): three rows this tall and this far apart, starting this far under the eyebrow row
   * (0.32 cm under the eyebrow's caps). 1.5 + 0.15 + 3 x 3.85 + 2 x 0.2 = 13.6 cm, the card's inner height;
   * each row keeps 0.32 cm above and below its two label lines.
   */
  chooserRowCm: 3.85,
  chooserRowGapCm: 0.2,
  chooserTopGapCm: 0.15,
  /** Inside a chooser row: the left padding, the icon, then the same gap before the text column. */
  chooserRowPadCm: 0.5,
  /**
   * Logos gallery (U2): a 2 x 2 grid of tiles this tall under the 3 cm header and a 0.5 cm gap, filling
   * the card's inner height. The dot preview takes `logoPreviewShare` of the tile; the name sits below it.
   */
  logoTileHeightCm: 4.8,
  logoPreviewShare: 0.6,
  /**
   * Every card in the slot right of the console (safety, prompt, chooser, Logos), cm. One width so the
   * chooser's longest muted line ("Add a client logo finale", 17.2 cm at the label size) fits on one line
   * beside its icon; the height matches the console so top and bottom edges align.
   */
  cardWidthCm: 23,
  /** Rows of the console stay at least this far apart (P3 review). */
  rowGapMinCm: 0.3,
  /** One padding for the console and every card (UI polish: 1.2 cm). */
  paddingCm: 1.2,
  /** One corner radius for the console and every card (the UIKit Frame's own setter). */
  panelRadiusCm: 1.0,
  /** The cue hairline around every panel. */
  hairlineCm: 0.05,
  /** Gap between the console and the card slot. */
  cardGapCm: 0.5,
  /** Every icon button (Sky, Compose, Back) and every icon on a button: one size. */
  iconButtonCm: 3,
  iconCm: 1.5,
  gridCm: 0.5,
  primaryButtonMinHeightCm: 3,
  /** At most this many interactive targets visible at once. */
  maxVisibleTargets: 6,
} as const

/** Motion (spec section 3). Durations in ms, rates in Hz. */
export const Motion = {
  /** Panels enter with this fade and a 0.96 -> 1 scale (UI polish: 220 ms). */
  uiFadeMs: 220,
  uiScaleFrom: 0.96,
  /** List items (chooser rows, Logos tiles) enter this far apart. */
  uiStaggerMs: 30,
  /** A hovered tile or list row lifts toward the eye by this much, cm, over the UI fade. */
  hoverLiftCm: 0.3,
  /** Loading tiles pulse at this rate. */
  loadingPulseHz: 0.6,
  dronePowerOnMs: 300,
  /** Twinkle: +/- 8 % brightness. It must stay subtle. */
  twinkleAmplitude: 0.08,
  twinkleHzMin: 0.6,
  twinkleHzMax: 1.2,
  conflictPulseHz: 1.2,
  resolveRippleMs: 600,
  /**
   * Playback rate during takeoff and landing (decision after P5r): they play 4x faster than real time.
   * Only the playback clock changes; show time, evaluate(), the safety check and every number stay in real time.
   */
  padPlaybackRate: 4,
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
  // Console heading (UI polish): an eyebrow (the show in caps with where playback is) over the scene title.
  /** Eyebrow: "<SHOW> · <where>", the show title fitted to the row first; the show alone when there is no where. */
  eyebrow: (showCaps: string, where: string): string => (where ? `${showCaps} · ${where}` : showCaps),
  /** Where playback is, for the eyebrow: "2 OF 4", "4×" on the pad, nothing before and after (the title says Ready). */
  eyebrowScene: (sceneIndex: number, sceneCount: number): string => `${sceneIndex} OF ${sceneCount}`,
  eyebrowPad: "4×",
  eyebrowReady: "",
  /** Titles on the pad and before or after the show. Idle is "Ready", not "300 drones": the count (11.8 cm at 0.9°) and the pill do not share the 21.6 cm row. */
  titleTakeoff: "Takeoff",
  titleLanding: "Landing",
  titleIdle: "Ready",
  /** The play button's label. */
  play: "Play",
  pause: "Pause",
  /** Status pill (UI polish) beside the scene title: the safety verdict of the loaded show. */
  pillIssues: (count: number): string => `${count} issue${count === 1 ? "" : "s"}`,
  // Card eyebrows (UI polish), shown in caps.
  eyebrowCompose: "COMPOSE",
  eyebrowLogos: "LOGOS",
  eyebrowSafety: "SAFETY",
  /** Compose chooser rows (UI polish): a title and one muted line each. */
  sampleRow: "Sample",
  yourIdeaLine: "Type a prompt",
  logosLine: "Add a client logo finale",
  /** The Logos card's meta, under its eyebrow. */
  logosSource: "From Snap Cloud",
  /** Under "No logos yet". */
  noLogosHint: "Upload SVG files to the logos bucket",
  /** Badge on a rejected tile, in warn, over its reason. */
  rejectedBadge: "Rejected",
  playing: (sceneIndex: number, sceneCount: number, sceneName: string): string =>
    `Scene ${sceneIndex} of ${sceneCount} · ${sceneName}`,
  /** Takeoff and landing play at Motion.padPlaybackRate (decision after P5r); the label says so. */
  takeoff: "Takeoff · 4×",
  landing: "Landing · 4×",
  /** Sky view (spec section 13): flashed on the status row when Sky is pressed. */
  skyView: (distanceM: number): string => `Sky view · ${formatNumber(distanceM)} m away`,
  /** Flashed when Sky is pressed again and the swarm returns to the table. */
  tableView: "Table view",
  composing: "Composing…",
  // Compose chooser on the prompt card (decision after P5r): the next sample, or a typed prompt.
  /** The chooser's top line: which sample "Use sample" sends. */
  nextSample: (title: string): string => `Next: ${title}`,
  useSample: "Use sample",
  yourIdea: "Your idea",
  /** The prompt card while the keyboard is open and nothing is typed yet. */
  typeHint: "Type your show, then Done",
  /** The typing card's counter (decision after P5t), in textMuted: characters so far against the limit. */
  promptCount: (chars: number, maxChars: number): string => `${formatNumber(chars)} / ${formatNumber(maxChars)}`,
  /** Replaces the counter, in warn, once the text is longer than the limit: shown before Done sends the cut text. */
  promptTrimmed: (maxChars: number): string => `Trimmed to ${formatNumber(maxChars)} characters`,
  /**
   * A prompt as the card shows it, at most `maxChars`: the start, cut at a
   * word with "…" (composing), or with `fromEnd` the end, so the latest
   * words stay in view while typing. The full prompt is what is sent.
   */
  promptForCard: (text: string, maxChars: number, fromEnd: boolean = false): string => {
    if (text.length <= maxChars) {
      return text
    }
    const keep = maxChars - 1
    if (fromEnd) {
      const tail = text.slice(text.length - keep)
      const space = tail.indexOf(" ")
      return `…${space > 0 && space < keep / 3 ? tail.slice(space + 1) : tail}`
    }
    const head = text.slice(0, keep)
    const space = head.lastIndexOf(" ")
    return `${(space > (keep * 2) / 3 ? head.slice(0, space) : head).replace(/[\s,.;:!-]+$/, "")}…`
  },
  aiSuccess: (seconds: number): string => `Composed by AI · ${formatNumber(seconds)} s`,
  aiFallback: "AI unavailable · playing Opening",
  // Logos (L1): client logo SVGs from Snap Cloud, picked from the Compose chooser as the show's finale.
  /** The chooser's third button. */
  logos: "Logos",
  /** The Logos card's way back to the chooser. */
  back: "Back",
  /** The Logos card's top line, beside Back. */
  pickLogo: "Pick a logo",
  /** The Logos card's tile area while it has no tiles: loading, or an empty bucket. */
  logosLoading: "Loading logos…",
  noLogos: "No logos yet",
  /** Card message when the bucket cannot be listed (no sign-in, no network, timeout); split by cardLines. */
  logosUnavailable: "Logos unavailable · the show plays on",
  /** Card message for a file that failed the SVG checks; `reason` is a short LogoReject reason. Split by cardLines. */
  logoRejected: (reason: string): string => `Logo rejected · ${reason}`,
  /** Status row while a picked logo compiles. */
  logoPending: (name: string): string => `Logo · ${name}`,
  /** Status row once the show with the logo finale plays: the name fitted to the row, the logo scene's lit drones. */
  logoStatus: (name: string, drones: number): string => `Logo · ${name} · ${formatNumber(drones)} drones`,
  /**
   * The status row follows the card number rule too (decision after P5): the closest pass rounds down
   * and shows two decimals within 0.1 of the limit ("Safe · closest pass 1.53 m"). `minM` is the separation limit.
   */
  safe: (closestPassM: number, minM: number): string => `Safe · closest pass ${closestCardText(closestPassM, minM)}`,
  /** The status pill's short form (UI polish): "Safe · 1.52 m", same number rule. */
  pillSafe: (closestPassM: number, minM: number): string => `Safe · ${closestCardText(closestPassM, minM)}`,
  // Safety card (spec section 3, P3 review): a headline, then one detail
  // line. The card is narrower than the detail at the label size, so it
  // breaks the detail at its own " · " separator (cardLines); the words never
  // change.
  tooDenseHeadline: "Too dense",
  // Card numbers never round to the limit (decision before P5): see cardNumbers.
  tooDense: (valueM: number, minM: number): string => {
    const n = cardNumbers(valueM, minM, "distance")
    return `${n.value} m apart · min ${n.limit} m`
  },
  tooFastHeadline: "Too fast",
  tooFast: (valueMs: number, maxMs: number): string => {
    const n = cardNumbers(valueMs, maxMs, "speed")
    return `${n.value} m/s · max ${n.limit} m/s`
  },
  /** Not in the spec's copy table: bounds issues cannot occur by construction (dev and test only). */
  outOfBoundsHeadline: "Out of bounds",
  outOfBounds: (valueM: number): string => `${cardNumbers(valueM, 0, "excess").value} m out · flight envelope`,
  /** The same card after the fix (in `safe`), with the result and its cost. No button. */
  fixedHeadline: "Fixed",
  /** The "lit" part appears only when Respace turned drones off (P4 review). `minM` is the separation limit. */
  respaced: (closestPassM: number, lit: number, litBefore: number, minM: number): string =>
    lit < litBefore
      ? `Closest ${closestCardText(closestPassM, minM)} · ${lit} of ${litBefore} lit`
      : `Closest ${closestCardText(closestPassM, minM)}`,
  /** `maxMps` is the speed limit: the peak rounds up (cardNumbers). */
  slowedDown: (peakMps: number, addedS: number, maxMps: number): string =>
    `Peak ${cardNumbers(peakMps, maxMps, "speed").value} m/s · show +${formatNumber(addedS)} s`,
  /** Fix all's button: one button for every issue group in the show (P4 review). */
  fixAll: (groups: number): string => `Fix all · ${groups}`,
  /**
   * The Fixed card after Fix all: the total cost (time added, and lit drones
   * when Respace turned some off), with the closest pass when there is room.
   */
  fixedAll: (closestPassM: number, addedS: number, lit: number, litBefore: number, minM: number): string => {
    const time = `show ${addedS < 0 ? "-" : "+"}${formatNumber(Math.abs(addedS))} s`
    if (lit < litBefore) {
      return addedS !== 0
        ? `Show ${time.slice(5)} · ${lit} of ${litBefore} lit`
        : `Closest ${closestCardText(closestPassM, minM)} · ${lit} of ${litBefore} lit`
    }
    return `Closest ${closestCardText(closestPassM, minM)} · ${time}`
  },
  /**
   * The card after a fix that could not clear every issue (decision after the
   * P4 review: never "Fixed" unless the show has zero issues). Headline in
   * `warn`, then how many issues are left and the worst one's value. No button.
   */
  partlyFixedHeadline: "Partly fixed",
  partlyFixed: (left: number, worstValue: string): string => `${left} issue${left === 1 ? "" : "s"} left · ${worstValue}`,
  /** The value part of an issue, for the Partly fixed card: "1.3 m apart", "1.45 m apart", "5.9 m/s", "2 m out". */
  issueValue: (type: "density" | "speed" | "bounds", value: number, limit: number): string =>
    type === "density"
      ? `${cardNumbers(value, limit, "distance").value} m apart`
      : type === "speed"
        ? `${cardNumbers(value, limit, "speed").value} m/s`
        : `${cardNumbers(value, 0, "excess").value} m out`,
  /** Status while playback waits for the safety check of the part it reached (decision after the P4 review). */
  checking: "Checking…",
  /** Splits card copy at its separators into display lines. */
  cardLines: (text: string): string[] => text.split(" · "),
  /** Elapsed and total time, "0:31 / 1:12". */
  clock: (elapsed: string, total: string): string => `${elapsed} / ${total}`,
  respace: "Respace",
  slowDown: "Slow down",
} as const

/**
 * One decimal, without a trailing ".0": 60 -> "60", 4.83 -> "4.8", 0.1 -> "0.1". For numbers with no
 * safety limit (time added, AI latency); a number with a limit goes through cardNumbers.
 */
export function formatNumber(value: number): string {
  const r = Math.round(value * 10) / 10
  return Number.isInteger(r) ? r.toFixed(0) : r.toFixed(1)
}

/**
 * A closest pass, on a card or the status row: rounds down, two decimals near the limit (cardNumbers).
 * Infinity means no pair came within 2 x the minimum separation (3 m).
 */
function closestCardText(closestPassM: number, minM: number): string {
  return Number.isFinite(closestPassM) ? `${cardNumbers(closestPassM, minM, "distance").value} m` : "over 3 m"
}

/**
 * A number checked against its limit (decision before P5, for cards; after
 * P5, for every number in the UI, the status row included): it never rounds
 * to the limit or past it. Distances round down and speeds round up, so the
 * UI never reads safer than the show is. "excess" (how far out of bounds,
 * limit 0) rounds up like a speed. Within 0.1 of the limit the
 * value and the limit both show two decimals ("1.45 m apart · min 1.50 m");
 * otherwise one, without a trailing ".0" ("0.1 m apart · min 1.5 m",
 * "60 m/s · max 5 m/s"). A distance below 0.1 m keeps two decimals (at least
 * 0.01), so it never reads "0 m". An issue value (on the wrong side of its
 * limit) always stays at least one shown unit away from the limit.
 */
export function cardNumbers(value: number, limit: number, kind: "distance" | "speed" | "excess"): {value: string; limit: string} {
  const near = Math.abs(value - limit) < 0.1
  const two = near || (kind === "distance" && value < 0.1)
  const unit = two ? 100 : 10
  // The epsilon (a thousandth of a shown unit) absorbs float32 noise in stored positions:
  // 1.4499999… stays 1.45, and Crossfire's 60.0000014 m/s stays 60, not 60.1.
  let n = kind === "distance" ? Math.floor(value * unit + 1e-3) : Math.ceil(value * unit - 1e-3)
  const lim = Math.round(limit * unit)
  if (kind === "distance") {
    if (value < limit && n >= lim) {
      n = lim - 1
    }
    n = Math.max(n, 1)
  } else if (value > limit && n <= lim) {
    n = lim + 1
  }
  return {
    value: two ? (n / unit).toFixed(2) : formatNumber(n / unit),
    limit: near ? (lim / unit).toFixed(2) : formatNumber(limit),
  }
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
