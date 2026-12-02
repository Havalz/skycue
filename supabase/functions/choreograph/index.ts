// SKYCUE `choreograph` Edge Function (spec v1, section 8, P4).
//
// Turns a short prompt into a drone show spec (ShowSpec v1) with Gemini, then
// validates and clamps it on the server. Deno, Supabase Edge Functions on
// Snap Cloud. One self-contained file so it can be pasted into the dashboard
// editor (Edge Functions > Deploy a new function > Via Editor); see
// docs/prototype/P4_DEPLOY.md.
//
//   POST {prompt: string, droneCount: number}
//   200  {spec, source: "ai", model, latencyMs}
//   4xx/5xx {error}
//
// Security:
//   - Deploy with JWT verification ON. The platform then rejects calls without
//     a valid Snap Cloud JWT, and this function also requires the
//     "authenticated" role, so the public key alone cannot call it: only
//     signed-in Snap users can.
//   - GEMINI_API_KEY is an Edge Function secret set in the dashboard. It is
//     never logged or returned.
//   - Logs carry only the status, the latency and the prompt length. Never
//     the prompt text, tokens or keys.
//
// Environment:
//   GEMINI_API_KEY          required (secret)
//   GEMINI_MODEL            optional, default DEFAULT_MODEL
//   GEMINI_THINKING_LEVEL   optional, default "low" (the lowest level the
//                           default model supports); "off" sends no
//                           thinking config at all
//
// The vocabulary and limits below mirror the Lens Core (Core/ShowSpec.ts,
// Core/Tokens.ts). tools/edge-tests.ts checks that they match and that every
// spec this function returns passes the Core validator unchanged.

// ---------------------------------------------------------------- vocabulary (mirrors Core)

export const SHOW_SPEC_VERSION = "skycue.show.v1"
export const SHAPES = ["ring", "sun", "heart", "star", "starburst", "sphere", "spiral", "wave", "text"] as const
export const COLORS = ["white", "warm", "gold", "coral", "rose", "violet", "sky", "mint"] as const
export const TEXT_CHARSET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 !.-"
export const LIMITS = {
  droneCount: {min: 20, max: 300},
  sizeM: {min: 20, max: 80},
  holdS: {min: 2, max: 10},
  transitionS: {min: 2, max: 12},
  noteMaxChars: 80,
  textMaxChars: 8,
  maxScenes: 6,
  titleMaxChars: 40,
} as const
/** Authored show time (holds and transitions, before the computed takeoff and landing), seconds. */
export const AUTHORED_TOTAL_S = {min: 25, max: 90} as const
export const PROMPT_MAX_CHARS = 280

/** Gemini: the newest Flash model with a free tier on ai.google.dev, checked 2026-11-23. Never 2.5. */
export const DEFAULT_MODEL = "gemini-3.8-flash"
/** Lowest thinking level gemini-3.8-flash supports ("minimal" is not supported on it). */
export const DEFAULT_THINKING_LEVEL = "low"
export const UPSTREAM_TIMEOUT_MS = 15000
const GEMINI_URL = "https://generativelanguage.googleapis.com/v1beta/models"

type Shape = (typeof SHAPES)[number]
type Color = (typeof COLORS)[number]

export interface SceneSpec {
  shape: Shape
  text?: string
  color: Color
  sizeM: number
  holdS: number
  transitionS: number
  note?: string
}

export interface ShowSpec {
  version: typeof SHOW_SPEC_VERSION
  title: string
  droneCount: number
  scenes: SceneSpec[]
}

// ---------------------------------------------------------------- prompt and request

export const SYSTEM_INSTRUCTION = [
  "You are a drone show designer. You turn a client's short request into a drone light show for a small venue.",
  "Use only this vocabulary:",
  `- shape: one of ${SHAPES.join(", ")}. "text" draws a short word or number.`,
  `- text (only for shape "text"): at most ${LIMITS.textMaxChars} characters, using only A-Z, 0-9, space, "!", "." and "-". Keep it short and readable.`,
  `- color: one of ${COLORS.join(", ")}.`,
  `- sizeM: formation size in meters, ${LIMITS.sizeM.min} to ${LIMITS.sizeM.max}.`,
  `- holdS: seconds the formation holds, ${LIMITS.holdS.min} to ${LIMITS.holdS.max}.`,
  `- transitionS: seconds to move into this formation, ${LIMITS.transitionS.min} to ${LIMITS.transitionS.max}. Longer moves look calmer.`,
  `- note: one sentence of at most ${LIMITS.noteMaxChars} characters that explains the choice to the client.`,
  `Use 1 to ${LIMITS.maxScenes} scenes. Holds and transitions together last ${AUTHORED_TOTAL_S.min} to ${AUTHORED_TOTAL_S.max} seconds; takeoff and landing are added automatically.`,
  "If the request asks for something these shapes cannot draw, use the closest supported shape and say so in the note. Never invent new shapes, colors or fields.",
  `Give the show a short title of at most ${LIMITS.titleMaxChars} characters.`,
].join("\n")

/** The Gemini responseSchema (OpenAPI subset). Limits the server enforces itself are left out of it. */
export const RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    title: {type: "STRING"},
    scenes: {
      type: "ARRAY",
      minItems: 1,
      maxItems: LIMITS.maxScenes,
      items: {
        type: "OBJECT",
        properties: {
          shape: {type: "STRING", enum: [...SHAPES]},
          text: {type: "STRING"},
          color: {type: "STRING", enum: [...COLORS]},
          sizeM: {type: "NUMBER"},
          holdS: {type: "NUMBER"},
          transitionS: {type: "NUMBER"},
          note: {type: "STRING"},
        },
        required: ["shape", "color", "sizeM", "holdS", "transitionS", "note"],
        propertyOrdering: ["shape", "text", "color", "sizeM", "holdS", "transitionS", "note"],
      },
    },
  },
  required: ["title", "scenes"],
  propertyOrdering: ["title", "scenes"],
} as const

/** Control characters removed, whitespace collapsed, at most 280 characters. */
export function cleanPrompt(value: unknown): string {
  if (typeof value !== "string") {
    return ""
  }
  return value
    .replace(/[\u0000-\u001f\u007f-\u009f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, PROMPT_MAX_CHARS)
    .trim()
}

export function clampDroneCount(value: unknown): number {
  const n = typeof value === "number" && Number.isFinite(value) ? Math.round(value) : LIMITS.droneCount.max
  return Math.min(LIMITS.droneCount.max, Math.max(LIMITS.droneCount.min, n))
}

/** The generateContent request body. A thinking level of "off" sends no thinking config. */
export function buildGeminiRequest(prompt: string, droneCount: number, thinkingLevel: string): Record<string, unknown> {
  const generationConfig: Record<string, unknown> = {
    responseMimeType: "application/json",
    responseSchema: RESPONSE_SCHEMA,
  }
  if (thinkingLevel !== "off") {
    generationConfig.thinkingConfig = {thinkingLevel}
  }
  return {
    systemInstruction: {parts: [{text: SYSTEM_INSTRUCTION}]},
    contents: [{role: "user", parts: [{text: `Drones available: ${droneCount}.\nRequest: ${prompt}`}]}],
    generationConfig,
  }
}

/** The answer text of a generateContent response: the first non-thought text part. */
export function readGeminiText(body: unknown): string | null {
  const candidates = (body as {candidates?: unknown})?.candidates
  if (!Array.isArray(candidates) || candidates.length === 0) {
    return null
  }
  const parts = (candidates[0] as {content?: {parts?: unknown}})?.content?.parts
  if (!Array.isArray(parts)) {
    return null
  }
  for (const part of parts) {
    const p = part as {text?: unknown; thought?: unknown}
    if (typeof p.text === "string" && p.thought !== true) {
      return p.text
    }
  }
  return null
}

// ---------------------------------------------------------------- validate and clamp

/**
 * Validates and clamps any model output into a ShowSpec the Lens accepts
 * unchanged. Never throws. Unknown shapes become "ring" and unknown colors
 * "warm" (the Core defaults); numbers are clamped and rounded to 0.1;
 * text is upper-cased and filtered to the charset; unknown fields are dropped;
 * the authored total is kept within 25 to 90 s by scaling the holds.
 */
export function sanitizeSpec(raw: unknown, droneCount: number): {spec: ShowSpec; changes: string[]} {
  const changes: string[] = []
  const root = isRecord(raw) ? raw : {}
  let title = typeof root.title === "string" ? stripControl(root.title).trim().slice(0, LIMITS.titleMaxChars).trim() : ""
  if (title.length === 0) {
    title = "AI show"
    changes.push("title defaulted")
  }
  let rawScenes = Array.isArray(root.scenes) ? root.scenes : []
  if (rawScenes.length > LIMITS.maxScenes) {
    changes.push(`scenes cut to ${LIMITS.maxScenes}`)
    rawScenes = rawScenes.slice(0, LIMITS.maxScenes)
  }
  if (rawScenes.length === 0) {
    changes.push("no scenes")
  }
  const scenes = rawScenes.map((s, i) => sanitizeScene(s, i + 1, changes))
  fitAuthoredTotal(scenes, changes)
  return {spec: {version: SHOW_SPEC_VERSION, title, droneCount: clampDroneCount(droneCount), scenes}, changes}
}

function sanitizeScene(raw: unknown, n: number, changes: string[]): SceneSpec {
  const s = isRecord(raw) ? raw : {}
  const word = (v: unknown) => (typeof v === "string" ? v.trim().toLowerCase() : "")
  let shape = word(s.shape) as Shape
  if (!(SHAPES as readonly string[]).includes(shape)) {
    changes.push(`scene ${n}: shape -> ring`)
    shape = "ring"
  }
  let color = word(s.color) as Color
  if (!(COLORS as readonly string[]).includes(color)) {
    changes.push(`scene ${n}: color -> warm`)
    color = "warm"
  }
  const scene: SceneSpec = {
    shape,
    color,
    sizeM: clamp01(s.sizeM, LIMITS.sizeM, 50, `scene ${n}: sizeM`, changes),
    holdS: clamp01(s.holdS, LIMITS.holdS, 5, `scene ${n}: holdS`, changes),
    transitionS: clamp01(s.transitionS, LIMITS.transitionS, 6, `scene ${n}: transitionS`, changes),
  }
  if (shape === "text") {
    scene.text = cleanText(s.text)
  }
  if (typeof s.note === "string") {
    const note = stripControl(s.note).trim().slice(0, LIMITS.noteMaxChars).trim()
    if (note.length > 0) {
      scene.note = note
    }
  }
  return scene
}

/** Keeps holds + transitions (scene 1's transition is replaced by the computed takeoff) within 25 to 90 s. */
function fitAuthoredTotal(scenes: SceneSpec[], changes: string[]): void {
  const moves = scenes.reduce((t, s, i) => t + (i === 0 ? 0 : s.transitionS), 0)
  const holds = scenes.reduce((t, s) => t + s.holdS, 0)
  const total = moves + holds
  if (scenes.length === 0 || (total >= AUTHORED_TOTAL_S.min && total <= AUTHORED_TOTAL_S.max)) {
    return
  }
  const target = total > AUTHORED_TOTAL_S.max ? AUTHORED_TOTAL_S.max : AUTHORED_TOTAL_S.min
  const k = Math.max(0, target - moves) / holds
  for (const s of scenes) {
    s.holdS = round1(Math.min(LIMITS.holdS.max, Math.max(LIMITS.holdS.min, s.holdS * k)))
  }
  changes.push(`holds scaled to fit ${AUTHORED_TOTAL_S.min} to ${AUTHORED_TOTAL_S.max} s (was ${round1(total)} s)`)
}

function cleanText(value: unknown): string {
  const upper = stripControl(typeof value === "string" ? value : "").toUpperCase()
  let kept = ""
  for (const ch of upper) {
    if (TEXT_CHARSET.includes(ch)) {
      kept += ch
    }
  }
  const text = kept.replace(/ +/g, " ").trim().slice(0, LIMITS.textMaxChars).trim()
  return text.length > 0 ? text : "HELLO"
}

function clamp01(value: unknown, limit: {min: number; max: number}, fallback: number, field: string, changes: string[]): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    changes.push(`${field} -> ${fallback}`)
    return fallback
  }
  const r = round1(Math.min(limit.max, Math.max(limit.min, value)))
  if (Math.abs(r - value) > 0.05) {
    changes.push(`${field} ${value} -> ${r}`)
  }
  return r
}

function round1(x: number): number {
  return Math.round(x * 10) / 10
}

function stripControl(s: string): string {
  return s.replace(/[\u0000-\u001f\u007f]/g, "")
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v)
}

// ---------------------------------------------------------------- auth

/**
 * True when the bearer token is a signed-in user's JWT (role "authenticated",
 * not expired). The signature was already checked by the platform (JWT
 * verification ON); this only reads the payload. The token is never logged.
 */
export function isSignedInUser(authorization: string | null, nowS: number): boolean {
  const m = /^Bearer\s+([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]*)$/.exec(authorization ?? "")
  if (!m) {
    return false
  }
  try {
    const b64 = m[2].replace(/-/g, "+").replace(/_/g, "/")
    const payload = JSON.parse(atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4)))
    const exp = typeof payload.exp === "number" ? payload.exp : 0
    return payload.role === "authenticated" && typeof payload.sub === "string" && payload.sub.length > 0 && exp > nowS
  } catch (_e) {
    return false
  }
}

// ---------------------------------------------------------------- handler

export interface Deps {
  env: (name: string) => string | undefined
  fetch: typeof fetch
  /** Milliseconds. */
  now: () => number
  /** One line per request: status, latency, prompt length. */
  log: (line: string) => void
  timeoutMs: number
}

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
}

export async function handle(req: Request, deps: Deps): Promise<Response> {
  const t0 = deps.now()
  let promptLength = -1
  const reply = (status: number, body: Record<string, unknown>): Response => {
    deps.log(JSON.stringify({status, latencyMs: Math.round(deps.now() - t0), promptLength}))
    return new Response(JSON.stringify(body), {status, headers: {...CORS, "Content-Type": "application/json"}})
  }
  if (req.method === "OPTIONS") {
    return new Response("ok", {headers: CORS})
  }
  if (req.method !== "POST") {
    return reply(405, {error: "use POST"})
  }
  if (!isSignedInUser(req.headers.get("Authorization"), Math.floor(Date.now() / 1000))) {
    return reply(401, {error: "sign in required"})
  }
  let input: Record<string, unknown>
  try {
    const parsed = await req.json()
    input = isRecord(parsed) ? parsed : {}
  } catch (_e) {
    return reply(400, {error: "body must be JSON"})
  }
  const prompt = cleanPrompt(input.prompt)
  promptLength = prompt.length
  if (prompt.length === 0) {
    return reply(400, {error: "prompt is empty"})
  }
  const droneCount = clampDroneCount(input.droneCount)
  const key = deps.env("GEMINI_API_KEY")
  if (!key) {
    return reply(500, {error: "function is not configured"})
  }
  const model = deps.env("GEMINI_MODEL") || DEFAULT_MODEL
  const thinkingLevel = deps.env("GEMINI_THINKING_LEVEL") || DEFAULT_THINKING_LEVEL

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), deps.timeoutMs)
  let upstream: Response
  try {
    upstream = await deps.fetch(`${GEMINI_URL}/${encodeURIComponent(model)}:generateContent`, {
      method: "POST",
      headers: {"Content-Type": "application/json", "x-goog-api-key": key},
      body: JSON.stringify(buildGeminiRequest(prompt, droneCount, thinkingLevel)),
      signal: controller.signal,
    })
  } catch (_e) {
    clearTimeout(timer)
    return controller.signal.aborted ? reply(504, {error: "model timed out"}) : reply(502, {error: "model unreachable"})
  }
  let body: unknown
  try {
    body = await upstream.json()
  } catch (_e) {
    body = null
  } finally {
    clearTimeout(timer)
  }
  if (!upstream.ok) {
    return reply(502, {error: `model error ${upstream.status}`})
  }
  const text = readGeminiText(body)
  let raw: unknown = null
  try {
    raw = text === null ? null : JSON.parse(text)
  } catch (_e) {
    raw = null
  }
  const {spec} = sanitizeSpec(raw, droneCount)
  if (spec.scenes.length === 0) {
    return reply(502, {error: "model returned no usable show"})
  }
  return reply(200, {spec, source: "ai", model, latencyMs: Math.round(deps.now() - t0)})
}

// Deno entry point. Guarded so Node tests can import this file.
const deno = (globalThis as {Deno?: {serve: (h: (r: Request) => Promise<Response>) => void; env: {get: (k: string) => string | undefined}}}).Deno
if (deno) {
  deno.serve((req) =>
    handle(req, {
      env: (k) => deno.env.get(k),
      fetch: (input, init) => fetch(input, init),
      now: () => performance.now(),
      log: (line) => console.log(line),
      timeoutMs: UPSTREAM_TIMEOUT_MS,
    }),
  )
}
