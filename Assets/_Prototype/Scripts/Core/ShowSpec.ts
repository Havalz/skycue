// ShowSpec v1: the show intent, from a preset or from AI (spec v1, section 5).
//
// Core module: types, schema limits, and validation with clamping (P2). Every
// field is validated; out-of-range numbers are clamped, out-of-vocabulary
// values map to the closest supported value, and every change is logged. No
// Lens APIs.

import {SHOW_COLOR_NAMES, type ShowColorName, ShowPalette, hexToRgb01} from "./Tokens"

export const SHOW_SPEC_VERSION = "skycue.show.v1"

/** The fixed scene vocabulary. The AI may only choose from these. */
export type ShapeKind =
  | "ring" // circle outline
  | "sun" // a ring with 12 rays
  | "heart"
  | "star" // 5-point outline
  | "starburst" // radial lines
  | "sphere" // Fibonacci sphere, 3D
  | "spiral" // helix, 3D
  | "wave" // sine ribbon
  | "text"
  | "logo" // the SKYCUE mark (P6), from Assets/_Prototype/Logo/skycue-mark.svg

export const SHAPE_KINDS: readonly ShapeKind[] = [
  "ring",
  "sun",
  "heart",
  "star",
  "starburst",
  "sphere",
  "spiral",
  "wave",
  "text",
  "logo",
]

/** One formation in the show. */
export interface SceneSpec {
  shape: ShapeKind
  /** Required when shape is "text": at most 8 characters from TEXT_CHARSET. */
  text?: string
  /** A show palette name. */
  color: ShowColorName
  /**
   * Formation size in real meters, 20 to 80: the largest extent of the
   * formation's bounding box (a ring's diameter, a text line's width).
   */
  sizeM: number
  /** Hold time in seconds, 2 to 10. */
  holdS: number
  /**
   * Transition into this scene in seconds, 2 to 12. Scene 1's value is not
   * used: the takeoff into scene 1 is computed from the speed limit.
   */
  transitionS: number
  /** At most 80 characters, explaining the choice to a client. */
  note?: string
  /** Optional: forces the active drone count. By default the count comes from the spacing. */
  drones?: number
  /**
   * Internal, never authored: the outline spacing for this scene, meters. Only
   * the move Respace sets it, scaling it with sizeM so the formation is an
   * exact scaled copy (same drones, same layout). The validator drops it from
   * any input, so AI shows cannot set it.
   */
  spacingM?: number
  /**
   * Shape "logo" only (L1): the client logo to draw, by its file name in the
   * Snap Cloud bucket "logos", loaded this session (Core/SvgLogo.ts). Without
   * it the scene draws the built-in SKYCUE mark. Only a logo picked on the
   * Lens sets it: the AI path drops it (validateShowSpec with fromAi), so the
   * AI may only use the built-in mark.
   */
  logoId?: string
}

/** A whole show. Takeoff and landing are added automatically by the compiler. */
export interface ShowSpec {
  version: typeof SHOW_SPEC_VERSION
  title: string
  droneCount: number
  scenes: SceneSpec[]
}

/** Characters the stroke font supports, and so the only ones a text scene may use. */
export const TEXT_CHARSET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 !.-"

/** Schema limits. Every field is validated and clamped against these (P2). */
export const ShowSpecLimits = {
  droneCount: {min: 20, max: 300},
  sizeM: {min: 20, max: 80},
  holdS: {min: 2, max: 10},
  transitionS: {min: 2, max: 12},
  noteMaxChars: 80,
  textMaxChars: 8,
  maxScenes: 6,
  titleMaxChars: 40,
} as const

/**
 * A logoId (L1) is at most this long. Kept out of ShowSpecLimits, which the
 * Edge Function mirrors: the AI never sets a logoId, so the function has no
 * such limit and needs no redeploy.
 */
export const LOGO_ID_MAX_CHARS = 100

/** A prompt sent to the choreograph function is at most this long (spec section 8). */
export const PROMPT_MAX_CHARS = 280

/**
 * A typed prompt as it is sent and shown (decision after P5r): control
 * characters become spaces, whitespace collapses, at most PROMPT_MAX_CHARS.
 * The same rule as the Edge Function's cleanPrompt (edge tests keep them equal),
 * so the prompt card shows exactly what the server reads.
 */
export function cleanPrompt(value: unknown): string {
  return collapsePrompt(value).slice(0, PROMPT_MAX_CHARS).trim()
}

/**
 * cleanPrompt before the 280 cut: control characters become spaces and
 * whitespace collapses. Its length is what the typing card counts ("214 / 280"),
 * so the card can say "Trimmed to 280 characters" before Done sends the cut
 * text (decision after P5t: nothing is cut silently).
 */
export function collapsePrompt(value: unknown): string {
  if (typeof value !== "string") {
    return ""
  }
  return value
    .replace(/[\u0000-\u001f\u007f-\u009f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
}

// ---------------------------------------------------------------- validation

/** Defaults used when a field is missing or unreadable. */
export const SceneDefaults = {
  shape: "ring" as ShapeKind,
  color: "warm" as ShowColorName,
  sizeM: 50,
  holdS: 5,
  transitionS: 5,
  text: "HELLO",
  title: "Untitled show",
  droneCount: 300,
} as const

export interface ValidationResult {
  /** A spec that satisfies every limit above. */
  spec: ShowSpec
  /** One line per change, in field order. Empty when the input was already valid. */
  changes: string[]
}

/** Words an AI or a person may use for a supported shape. */
const SHAPE_SYNONYMS: Readonly<Record<string, ShapeKind>> = {
  circle: "ring",
  circles: "ring",
  rings: "ring",
  round: "ring",
  loop: "ring",
  halo: "ring",
  sunrise: "sun",
  sunburst: "sun",
  "rising sun": "sun",
  love: "heart",
  hearts: "heart",
  stars: "star",
  burst: "starburst",
  firework: "starburst",
  fireworks: "starburst",
  explosion: "starburst",
  globe: "sphere",
  ball: "sphere",
  planet: "sphere",
  orb: "sphere",
  helix: "spiral",
  swirl: "spiral",
  tornado: "spiral",
  vortex: "spiral",
  sine: "wave",
  ribbon: "wave",
  ocean: "wave",
  water: "wave",
  word: "text",
  words: "text",
  letters: "text",
  label: "text",
  number: "text",
  skycue: "logo",
  "skycue logo": "logo",
  "skycue mark": "logo",
  countdown: "text",
}

/** Common color words mapped to the show palette by meaning, not by RGB distance. */
const COLOR_SYNONYMS: Readonly<Record<string, ShowColorName>> = {
  silver: "white",
  "cool white": "white",
  ivory: "warm",
  cream: "warm",
  champagne: "warm",
  "warm white": "warm",
  yellow: "gold",
  amber: "gold",
  orange: "gold",
  red: "coral",
  salmon: "coral",
  peach: "coral",
  pink: "rose",
  magenta: "rose",
  purple: "violet",
  lavender: "violet",
  blue: "sky",
  cyan: "sky",
  teal: "mint",
  green: "mint",
  emerald: "mint",
}

export interface ValidateOptions {
  /**
   * True for a spec from the AI (ChoreographClient): a logoId is dropped and
   * logged, so the AI can only choose the built-in SKYCUE mark (L1). The Edge
   * Function never sends one either (edge tests).
   */
  fromAi?: boolean
}

/**
 * Validates and clamps a ShowSpec from any source (preset, AI, network). Never
 * throws: anything unreadable falls back to a default, and every change is logged.
 */
export function validateShowSpec(input: unknown, options: ValidateOptions = {}): ValidationResult {
  const changes: string[] = []
  const root = isRecord(input) ? input : {}
  if (!isRecord(input)) {
    changes.push("spec: not an object, using defaults")
  }

  if (root.version !== SHOW_SPEC_VERSION) {
    changes.push(`version: ${JSON.stringify(root.version)} -> "${SHOW_SPEC_VERSION}"`)
  }

  let title = typeof root.title === "string" ? stripControl(root.title).trim() : ""
  if (title.length === 0) {
    changes.push(`title: ${JSON.stringify(root.title)} -> "${SceneDefaults.title}"`)
    title = SceneDefaults.title
  } else if (title.length > ShowSpecLimits.titleMaxChars) {
    changes.push(`title: cut to ${ShowSpecLimits.titleMaxChars} characters`)
    title = title.slice(0, ShowSpecLimits.titleMaxChars)
  }

  const droneCount = Math.round(
    clampNumber(root.droneCount, ShowSpecLimits.droneCount, SceneDefaults.droneCount, "droneCount", changes),
  )

  let rawScenes: unknown[] = Array.isArray(root.scenes) ? root.scenes : []
  if (!Array.isArray(root.scenes)) {
    changes.push("scenes: not a list")
  }
  if (rawScenes.length > ShowSpecLimits.maxScenes) {
    changes.push(`scenes: ${rawScenes.length} -> ${ShowSpecLimits.maxScenes} (extra scenes dropped)`)
    rawScenes = rawScenes.slice(0, ShowSpecLimits.maxScenes)
  }
  if (rawScenes.length === 0) {
    changes.push("scenes: empty, using one default ring")
    rawScenes = [{}]
  }

  const scenes = rawScenes.map((raw, i) => validateScene(raw, i + 1, droneCount, changes, options.fromAi === true))
  for (const key of Object.keys(root)) {
    if (!["version", "title", "droneCount", "scenes"].includes(key)) {
      changes.push(`${key}: unknown field ignored`)
    }
  }
  return {spec: {version: SHOW_SPEC_VERSION, title, droneCount, scenes}, changes}
}

function validateScene(raw: unknown, n: number, droneCount: number, changes: string[], fromAi: boolean): SceneSpec {
  const at = `scene ${n}`
  const s = isRecord(raw) ? raw : {}
  if (!isRecord(raw)) {
    changes.push(`${at}: not an object, using defaults`)
  }

  const shape = closestShape(s.shape, at, changes)
  const color = closestColor(s.color, at, changes)
  const sizeM = clampNumber(s.sizeM, ShowSpecLimits.sizeM, SceneDefaults.sizeM, `${at}.sizeM`, changes)
  const holdS = clampNumber(s.holdS, ShowSpecLimits.holdS, SceneDefaults.holdS, `${at}.holdS`, changes)
  const transitionS = clampNumber(
    s.transitionS,
    ShowSpecLimits.transitionS,
    SceneDefaults.transitionS,
    `${at}.transitionS`,
    changes,
  )
  const scene: SceneSpec = {shape, color, sizeM, holdS, transitionS}

  if (shape === "text") {
    scene.text = cleanText(s.text, at, changes)
  } else if (s.text !== undefined) {
    changes.push(`${at}.text: ignored for shape "${shape}"`)
  }

  if (s.note !== undefined) {
    const note = typeof s.note === "string" ? stripControl(s.note).trim() : ""
    if (typeof s.note !== "string") {
      changes.push(`${at}.note: not text, dropped`)
    } else if (note.length > ShowSpecLimits.noteMaxChars) {
      changes.push(`${at}.note: cut to ${ShowSpecLimits.noteMaxChars} characters`)
      scene.note = note.slice(0, ShowSpecLimits.noteMaxChars)
    } else if (note.length > 0) {
      scene.note = note
    }
  }

  if (s.drones !== undefined && s.drones !== null) {
    const limit = {min: 1, max: droneCount}
    scene.drones = Math.round(clampNumber(s.drones, limit, droneCount, `${at}.drones`, changes))
  }

  if (s.logoId !== undefined) {
    const id = typeof s.logoId === "string" ? stripControl(s.logoId).trim() : ""
    if (fromAi) {
      changes.push(`${at}.logoId: dropped (the AI may only use the built-in mark)`)
    } else if (shape !== "logo") {
      changes.push(`${at}.logoId: ignored for shape "${shape}"`)
    } else if (id.length === 0 || id.length > LOGO_ID_MAX_CHARS) {
      changes.push(`${at}.logoId: ${JSON.stringify(s.logoId)} dropped, drawing the SKYCUE mark`)
    } else {
      scene.logoId = id
    }
  }

  for (const key of Object.keys(s)) {
    if (!["shape", "text", "color", "sizeM", "holdS", "transitionS", "note", "drones", "logoId"].includes(key)) {
      changes.push(`${at}.${key}: unknown field ignored`)
    }
  }
  return scene
}

function closestShape(value: unknown, at: string, changes: string[]): ShapeKind {
  const word = normalizeWord(value)
  if ((SHAPE_KINDS as readonly string[]).includes(word)) {
    return word as ShapeKind
  }
  let result: ShapeKind = SceneDefaults.shape
  if (SHAPE_SYNONYMS[word] !== undefined) {
    result = SHAPE_SYNONYMS[word]
  } else {
    const hit = closestByEdit(word, [...SHAPE_KINDS, ...Object.keys(SHAPE_SYNONYMS)], 3)
    if (hit !== null) {
      result = (SHAPE_KINDS as readonly string[]).includes(hit) ? (hit as ShapeKind) : SHAPE_SYNONYMS[hit]
    }
  }
  changes.push(`${at}.shape: ${JSON.stringify(value)} -> "${result}"`)
  return result
}

function closestColor(value: unknown, at: string, changes: string[]): ShowColorName {
  const word = normalizeWord(value)
  if ((SHOW_COLOR_NAMES as readonly string[]).includes(word)) {
    return word as ShowColorName
  }
  let result: ShowColorName = SceneDefaults.color
  if (COLOR_SYNONYMS[word] !== undefined) {
    result = COLOR_SYNONYMS[word]
  } else if (/^#[0-9a-f]{6}$/.test(word)) {
    result = nearestPaletteColor(word)
  } else {
    const hit = closestByEdit(word, [...SHOW_COLOR_NAMES, ...Object.keys(COLOR_SYNONYMS)], 2)
    if (hit !== null) {
      result = (SHOW_COLOR_NAMES as readonly string[]).includes(hit) ? (hit as ShowColorName) : COLOR_SYNONYMS[hit]
    }
  }
  changes.push(`${at}.color: ${JSON.stringify(value)} -> "${result}"`)
  return result
}

/** Nearest palette color to a #rrggbb value by RGB distance. */
function nearestPaletteColor(hex: string): ShowColorName {
  const c = hexToRgb01(hex)
  let best: ShowColorName = SceneDefaults.color
  let bestD = Infinity
  for (const name of SHOW_COLOR_NAMES) {
    const p = hexToRgb01(ShowPalette[name])
    const d = (p.r - c.r) ** 2 + (p.g - c.g) ** 2 + (p.b - c.b) ** 2
    if (d < bestD) {
      bestD = d
      best = name
    }
  }
  return best
}

function cleanText(value: unknown, at: string, changes: string[]): string {
  const raw = typeof value === "string" ? value : ""
  const upper = stripControl(raw).toUpperCase()
  let kept = ""
  const dropped: string[] = []
  for (const ch of upper) {
    if (TEXT_CHARSET.includes(ch)) {
      kept += ch
    } else {
      dropped.push(ch)
    }
  }
  let text = kept.replace(/ +/g, " ").trim()
  if (dropped.length > 0) {
    changes.push(`${at}.text: unsupported characters dropped: ${JSON.stringify(dropped.join(""))}`)
  }
  if (stripControl(raw) !== upper && upper.length > 0) {
    changes.push(`${at}.text: upper-cased`)
  }
  if (text.length > ShowSpecLimits.textMaxChars) {
    changes.push(`${at}.text: "${text}" cut to ${ShowSpecLimits.textMaxChars} characters`)
    text = text.slice(0, ShowSpecLimits.textMaxChars).trim()
  }
  if (text.length === 0) {
    changes.push(`${at}.text: ${JSON.stringify(value)} -> "${SceneDefaults.text}"`)
    text = SceneDefaults.text
  }
  return text
}

function clampNumber(
  value: unknown,
  limit: {readonly min: number; readonly max: number},
  fallback: number,
  field: string,
  changes: string[],
): number {
  const n = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN
  if (!Number.isFinite(n)) {
    changes.push(`${field}: ${JSON.stringify(value)} -> ${fallback}`)
    return fallback
  }
  if (typeof value === "string") {
    changes.push(`${field}: text "${value}" read as ${n}`)
  }
  if (n < limit.min || n > limit.max) {
    const clamped = Math.min(limit.max, Math.max(limit.min, n))
    changes.push(`${field}: ${n} -> ${clamped} (limits ${limit.min} to ${limit.max})`)
    return clamped
  }
  return n
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v)
}

function normalizeWord(v: unknown): string {
  return typeof v === "string" ? v.trim().toLowerCase().replace(/\s+/g, " ") : ""
}

function stripControl(s: string): string {
  return s.replace(/[\u0000-\u001f\u007f]/g, "")
}

/** The candidate with the smallest edit distance, if it is within `maxDistance`. */
function closestByEdit(word: string, candidates: readonly string[], maxDistance: number): string | null {
  if (word.length === 0) {
    return null
  }
  let best: string | null = null
  let bestD = maxDistance + 1
  for (const c of candidates) {
    const d = editDistance(word, c)
    if (d < bestD) {
      bestD = d
      best = c
    }
  }
  return best
}

function editDistance(a: string, b: string): number {
  const prev = new Array<number>(b.length + 1)
  const cur = new Array<number>(b.length + 1)
  for (let j = 0; j <= b.length; j++) {
    prev[j] = j
  }
  for (let i = 1; i <= a.length; i++) {
    cur[0] = i
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost)
    }
    for (let j = 0; j <= b.length; j++) {
      prev[j] = cur[j]
    }
  }
  return prev[b.length]
}

// ---------------------------------------------------------------- logo finale (L1)

/** The scene added before landing when a show has no logo scene yet (L1). */
export const LOGO_FINALE_SCENE = {
  color: "gold" as ShowColorName,
  sizeM: 70,
  holdS: 6,
  transitionS: 8,
  note: "The client's mark to close the show",
} as const

export interface LogoApplied {
  spec: ShowSpec
  /** "replaced" the show's logo scene, "appended" one before landing, or "replaced last" (6 scenes, none a logo). */
  how: "replaced" | "appended" | "replaced last"
  /** 0-based index of the logo scene in the new spec. */
  sceneIndex: number
  /** One log line. */
  change: string
}

/**
 * Makes a client logo the finale of a show (L1): the show's last logo scene
 * draws it instead of the SKYCUE mark (its size, color and timing stay), or,
 * with no logo scene, a logo scene is added before landing (LOGO_FINALE_SCENE).
 * A show already at the scene limit has its last scene replaced. The result
 * is compiled, checked and given prepared fixes like any show; the move into
 * the logo may well need Fix all. The input is not changed.
 */
export function applyLogo(input: ShowSpec, logoId: string): LogoApplied {
  const spec: ShowSpec = {...input, scenes: input.scenes.map((s) => ({...s}))}
  let index = -1
  for (let s = spec.scenes.length - 1; s >= 0; s--) {
    if (spec.scenes[s].shape === "logo") {
      index = s
      break
    }
  }
  const scene = (base: Partial<SceneSpec>): SceneSpec => {
    const out: SceneSpec = {
      shape: "logo",
      color: base.color ?? LOGO_FINALE_SCENE.color,
      sizeM: base.sizeM ?? LOGO_FINALE_SCENE.sizeM,
      holdS: base.holdS ?? LOGO_FINALE_SCENE.holdS,
      transitionS: base.transitionS ?? LOGO_FINALE_SCENE.transitionS,
      note: LOGO_FINALE_SCENE.note,
      logoId,
    }
    return out
  }
  if (index >= 0) {
    const old = spec.scenes[index]
    spec.scenes[index] = scene({color: old.color, sizeM: old.sizeM, holdS: old.holdS, transitionS: old.transitionS})
    return {spec, how: "replaced", sceneIndex: index, change: `logo "${logoId}" replaces scene ${index + 1} (${old.logoId ? `logo "${old.logoId}"` : "the SKYCUE mark"})`}
  }
  if (spec.scenes.length < ShowSpecLimits.maxScenes) {
    spec.scenes.push(scene({}))
    const n = spec.scenes.length
    return {spec, how: "appended", sceneIndex: n - 1, change: `logo "${logoId}" added as scene ${n}, before landing`}
  }
  const last = spec.scenes.length - 1
  spec.scenes[last] = scene({transitionS: spec.scenes[last].transitionS})
  return {spec, how: "replaced last", sceneIndex: last, change: `logo "${logoId}" replaces the last scene ${last + 1} (the show has ${ShowSpecLimits.maxScenes} scenes)`}
}
