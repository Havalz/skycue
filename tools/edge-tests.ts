// Tests for the `choreograph` Edge Function (spec v1, section 8, P4). Run
// from the repo root:
//
//   npx tsx tools/edge-tests.ts
//
// No network and no key: Gemini is a mocked fetch. Checks that the function's
// vocabulary and limits match the Lens Core, that every spec it returns passes
// the Core validator unchanged (random and hostile model output), the auth
// rule, every error status, the retry and fallback on 503/429, the shared
// 15 s upstream budget (scaled, in real time), and that the one log line holds
// only allowlisted fields: never the prompt, the key, the token or any Gemini
// text. Exits with code 1 on any failure.

import {
  AUTHORED_TOTAL_S,
  BACKOFF_JITTER,
  BACKOFF_MS,
  COLORS,
  DEFAULT_MODEL,
  DEFAULT_THINKING_LEVEL,
  type Deps,
  FALLBACK_MODEL,
  FINISH_REASONS,
  LIMITS,
  MIN_ATTEMPT_MS,
  PROMPT_MAX_CHARS,
  REASON_CODES,
  RESPONSE_SCHEMA,
  RETRY_STATUSES,
  SHAPES,
  SHOW_SPEC_VERSION,
  SYSTEM_INSTRUCTION,
  TEXT_CHARSET,
  UPSTREAM_TIMEOUT_MS,
  buildGeminiRequest,
  cleanPrompt,
  handle,
  isSignedInUser,
  logLine,
  readFinishReason,
  readGeminiText,
  sanitizeSpec,
} from "../supabase/functions/choreograph/index"
import {compileShow} from "../Assets/_Prototype/Scripts/Core/Compiler"
import * as Core from "../Assets/_Prototype/Scripts/Core/ShowSpec"
import {SHOW_COLOR_NAMES} from "../Assets/_Prototype/Scripts/Core/Tokens"

let passed = 0
let failed = 0
function check(name: string, ok: boolean, detail = ""): void {
  if (ok) {
    passed++
  } else {
    failed++
    console.log(`  FAIL ${name}${detail ? ` (${detail})` : ""}`)
  }
}
function section(name: string): void {
  console.log(`\n# ${name}`)
}
function rng(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

section("Vocabulary and limits match the Lens Core")
{
  check("version", SHOW_SPEC_VERSION === Core.SHOW_SPEC_VERSION)
  check("shapes", JSON.stringify(SHAPES) === JSON.stringify(Core.SHAPE_KINDS))
  check("shapes include logo (P6)", (SHAPES as readonly string[]).includes("logo") && Core.SHAPE_KINDS.includes("logo"))
  {
    const logo = sanitizeSpec({title: "Mark", scenes: [{shape: "Logo", color: "gold", sizeM: 70, holdS: 6, transitionS: 8, note: "Our mark"}]}, 300)
    check("a logo scene passes the server and then the Core validator unchanged (P6)",
      logo.spec.scenes[0].shape === "logo" && Core.validateShowSpec(logo.spec).changes.length === 0, logo.changes.join("; "))
  }
  {
    // L1: a client logo is picked on the Lens only. The model is never told about logoId, the server drops it,
    // and the Lens drops it again from anything the AI sends (validateShowSpec with fromAi).
    const raw = {title: "Mark", scenes: [{shape: "logo", color: "gold", sizeM: 70, holdS: 6, transitionS: 8, note: "Our mark", logoId: "client.svg"}]}
    const server = sanitizeSpec(raw, 300)
    check("L1: the server drops a logoId (the AI may only use the built-in mark)",
      server.spec.scenes[0].shape === "logo" && !("logoId" in server.spec.scenes[0]))
    check("L1: the response schema has no logoId", !JSON.stringify(RESPONSE_SCHEMA).includes("logoId"))
    check("L1: the system instruction never mentions logoId", ![SYSTEM_INSTRUCTION].flat().join(" ").includes("logoId"))
    const lens = Core.validateShowSpec(raw, {fromAi: true})
    check("L1: the Lens drops a logoId from an AI spec, and says so",
      lens.spec.scenes[0].logoId === undefined && lens.changes.some((c) => c.includes("logoId: dropped")), lens.changes.join("; "))
    check("L1: a spec picked on the Lens keeps its logoId", Core.validateShowSpec(raw).spec.scenes[0].logoId === "client.svg")
  }
  check("colors", JSON.stringify(COLORS) === JSON.stringify(SHOW_COLOR_NAMES))
  check("text charset", TEXT_CHARSET === Core.TEXT_CHARSET)
  check("limits", JSON.stringify(LIMITS) === JSON.stringify(Core.ShowSpecLimits))
  check("prompt limit", PROMPT_MAX_CHARS === Core.PROMPT_MAX_CHARS && PROMPT_MAX_CHARS === 280)
  // Typed prompts (decision after P5r): the Lens cleans a prompt exactly as the server does.
  {
    const alphabet = ["a", "Z", " ", "  ", "\t", "\n", "\r", "\u0000", "\u001f", "\u007f", "\u0085", "\u009f", "é", "ا", "😀", "…", "“", "!", "2027"]
    let seed = 7
    const rnd = (n: number): number => {
      seed = (seed * 1103515245 + 12345) % 2147483648
      return seed % n
    }
    let same = 0
    const cases = 400
    for (let k = 0; k < cases; k++) {
      let text = ""
      const len = rnd(360)
      for (let i = 0; i < len; i++) {
        text += alphabet[rnd(alphabet.length)]
      }
      if (cleanPrompt(text) === Core.cleanPrompt(text) && Core.cleanPrompt(text).length <= 280) {
        same++
      }
    }
    check(`Lens cleanPrompt = server cleanPrompt on ${cases} random typed prompts`, same === cases, `${same} of ${cases}`)
    check("non-strings clean to empty on both", Core.cleanPrompt(42) === "" && cleanPrompt(42) === "" && Core.cleanPrompt(null) === "")
    check("a typed prompt keeps its words", Core.cleanPrompt("  Aurora\nover a lake!  ") === "Aurora over a lake!")
  }
  check("default model is not a 2.5 model", !DEFAULT_MODEL.includes("2.5"), DEFAULT_MODEL)
  check("fallback model is not a 2.5 model and differs from the default", !FALLBACK_MODEL.includes("2.5") && FALLBACK_MODEL !== DEFAULT_MODEL, FALLBACK_MODEL)
  console.log(`  model ${DEFAULT_MODEL}, thinking ${DEFAULT_THINKING_LEVEL}; fallback ${FALLBACK_MODEL}, thinking from GEMINI_FALLBACK_THINKING_LEVEL (unset: none)`)
}

section("Request to Gemini")
{
  const body = buildGeminiRequest("A heart", 300, "low") as {
    systemInstruction: {parts: Array<{text: string}>}
    contents: Array<{parts: Array<{text: string}>}>
    generationConfig: {responseMimeType: string; responseSchema: typeof RESPONSE_SCHEMA; thinkingConfig: {thinkingLevel: string}}
  }
  check("system instruction set", body.systemInstruction.parts[0].text === SYSTEM_INSTRUCTION)
  check("JSON output", body.generationConfig.responseMimeType === "application/json")
  check("schema enums = Core shapes and colors",
    JSON.stringify(body.generationConfig.responseSchema.properties.scenes.items.properties.shape.enum) === JSON.stringify(Core.SHAPE_KINDS) &&
      JSON.stringify(body.generationConfig.responseSchema.properties.scenes.items.properties.color.enum) === JSON.stringify(SHOW_COLOR_NAMES))
  check("schema allows at most 6 scenes", body.generationConfig.responseSchema.properties.scenes.maxItems === 6)
  check("thinking level", body.generationConfig.thinkingConfig.thinkingLevel === "low")
  check("thinking off sends no thinking config", !("thinkingConfig" in (buildGeminiRequest("A heart", 300, "off").generationConfig as object)))
  check("prompt and drone count in the user turn", body.contents[0].parts[0].text.includes("A heart") && body.contents[0].parts[0].text.includes("300"))
  for (const rule of ["drone show designer", "at most 8 characters", "1 to 6 scenes", "25 to 90 seconds", "80 characters", "closest supported shape", "20 to 80",
    '"logo" draws the SKYCUE mark', "cannot draw any other brand's logo"]) {
    check(`system instruction says "${rule}"`, SYSTEM_INSTRUCTION.includes(rule))
  }
  check("prompt: control characters stripped",
    cleanPrompt("A\u0000 heart\u0007\nthen\tLOVE\u009f") === "A heart then LOVE", JSON.stringify(cleanPrompt("A\u0000 heart\u0007\nthen\tLOVE\u009f")))
  check("prompt: at most 280 characters", cleanPrompt("x".repeat(1000)).length === PROMPT_MAX_CHARS)
  check("prompt: non-text is empty", cleanPrompt(42) === "" && cleanPrompt(null) === "")
  check("answer text skips thought parts",
    readGeminiText({candidates: [{content: {parts: [{text: "thinking...", thought: true}, {text: "{}"}]}}]}) === "{}")
  check("answer text: null when missing", readGeminiText({}) === null && readGeminiText({candidates: []}) === null)
  check("finishReason: allowlisted, else UNRECOGNIZED, null when absent",
    readFinishReason({candidates: [{finishReason: "STOP"}]}) === "STOP" && readFinishReason({candidates: [{finishReason: "the prompt"}]}) === "UNRECOGNIZED" &&
      readFinishReason({candidates: [{finishReason: 7}]}) === "UNRECOGNIZED" && readFinishReason({}) === null && readFinishReason(null) === null)
}

section("Every returned spec passes the Core validator unchanged")
{
  const rand = rng(8)
  const pick = <T,>(a: readonly T[]): T => a[Math.floor(rand() * a.length)]
  const junk = (): unknown => pick([undefined, null, "", "  ", 42, -1, 1e9, NaN, "12", {}, [], true, "Circle", "RED", "\u0000x"])
  const cases = 400
  let unchanged = 0
  let compiled = 0
  let first = ""
  for (let k = 0; k < cases; k++) {
    const hostile = rand() < 0.4
    const n = hostile ? Math.floor(rand() * 9) : 1 + Math.floor(rand() * 6)
    const scenes = Array.from({length: n}, () =>
      hostile
        ? {shape: junk(), color: junk(), sizeM: junk(), holdS: junk(), transitionS: junk(), text: pick([junk(), "héllo wörld 2027!", "ß", "a  b", "\t\n"]), note: pick([junk(), "x".repeat(200), " fine "]), drones: 5, extra: 1}
        : {
            shape: pick(SHAPES),
            color: pick(COLORS),
            sizeM: 10 + rand() * 90,
            holdS: rand() * 14,
            transitionS: rand() * 16,
            text: pick(["LOVE", "LAUNCH", "2027", "3", "Hello!", "TOO LONG TEXT"]),
            note: "A note for the client",
          },
    )
    const raw = hostile && rand() < 0.2 ? junk() : {title: hostile ? junk() : "  A show  ", scenes, version: "x", droneCount: 999}
    const {spec} = sanitizeSpec(raw, hostile ? 7 : 300)
    if (spec.scenes.length === 0) {
      continue
    }
    const v = Core.validateShowSpec(spec)
    if (v.changes.length === 0 && JSON.stringify(v.spec) === JSON.stringify(spec)) {
      unchanged++
    } else if (!first) {
      first = `${JSON.stringify(spec).slice(0, 200)} -> ${v.changes.join("; ")}`
    }
    try {
      compileShow(spec)
      compiled++
    } catch (e) {
      if (!first) first = `compile: ${(e as Error).message}`
    }
  }
  const usable = Array.from({length: cases}).length
  check("sanitized specs are unchanged by validateShowSpec", unchanged > 0 && unchanged === compiled, first)
  check("sanitized specs all compile", compiled === unchanged, first)
  console.log(`  ${unchanged} usable specs of ${usable} random and hostile outputs, all unchanged by the Core validator and compiled`)

  const long = sanitizeSpec({title: "Long", scenes: Array.from({length: 6}, () => ({shape: "ring", color: "gold", sizeM: 40, holdS: 10, transitionS: 12, note: "n"}))}, 300).spec
  const total = (s: typeof long) => s.scenes.reduce((t, sc, i) => t + sc.holdS + (i === 0 ? 0 : sc.transitionS), 0)
  check("authored total capped at 90 s", total(long) <= AUTHORED_TOTAL_S.max + 0.3, `${total(long)}`)
  const short = sanitizeSpec({title: "Short", scenes: [{shape: "heart", color: "rose", sizeM: 40, holdS: 2, transitionS: 2, note: "n"}]}, 300).spec
  check("authored total raised toward 25 s within the hold limit", short.scenes[0].holdS === LIMITS.holdS.max, `${short.scenes[0].holdS}`)
  const none = sanitizeSpec({title: "Empty", scenes: []}, 300).spec
  check("no scenes stays empty (the handler returns 502)", none.scenes.length === 0)
  const t = sanitizeSpec({title: "T", scenes: [{shape: "TEXT", text: "love 2027!", color: "Gold", sizeM: 50, holdS: 5, transitionS: 5}]}, 300).spec
  check("text upper-cased, filtered, cut to 8", t.scenes[0].text === "LOVE 202", `${t.scenes[0].text}`)
  check("AI never forces drone counts", !JSON.stringify(sanitizeSpec({title: "D", scenes: [{shape: "ring", color: "gold", sizeM: 30, holdS: 4, transitionS: 4, drones: 300}]}, 300).spec).includes("drones"))
}

section("Auth: only signed-in users")
{
  const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url")
  const jwt = (payload: object) => `Bearer ${b64({alg: "HS256", typ: "JWT"})}.${b64(payload)}.sig`
  const now = 2_000_000_000
  check("authenticated user accepted", isSignedInUser(jwt({role: "authenticated", sub: "u1", exp: now + 60}), now))
  check("anon (public key) rejected", !isSignedInUser(jwt({role: "anon", exp: now + 60}), now))
  check("expired rejected", !isSignedInUser(jwt({role: "authenticated", sub: "u1", exp: now - 1}), now))
  check("missing or malformed rejected", !isSignedInUser(null, now) && !isSignedInUser("Bearer sb_publishable_x", now) && !isSignedInUser("Basic abc", now))
}

async function handlerTests(): Promise<void> {
  section("Handler: statuses, timeout and logs (mocked Gemini)")
  const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url")
  const user = `Bearer ${b64({alg: "HS256"})}.${b64({role: "authenticated", sub: "u1", exp: Math.floor(Date.now() / 1000) + 600})}.sig`
  const KEY = "test-key-never-logged"
  const PROMPT = "A calm wedding opening: two rings that become a heart, then the word LOVE."
  const good = {title: "Wedding", scenes: [
    {shape: "ring", color: "warm", sizeM: 40, holdS: 5, transitionS: 6, note: "Two rings"},
    {shape: "heart", color: "rose", sizeM: 45, holdS: 6, transitionS: 8, note: "They become a heart"},
    {shape: "text", text: "LOVE", color: "warm", sizeM: 60, holdS: 6, transitionS: 8, note: "The word"},
  ]}
  const gemini = (text: string, finishReason: unknown = "STOP") => ({candidates: [{content: {parts: [{text: "plan", thought: true}, {text}]}, finishReason}]})
  const okReply = () => new Response(JSON.stringify(gemini(JSON.stringify(good))), {status: 200})
  const httpReply = (status: number, body: unknown = {error: {code: status, message: "The model is overloaded. Please try again later.", status: "UNAVAILABLE"}}) =>
    new Response(JSON.stringify(body), {status})
  type Reply = (url: string, init: RequestInit, call: number) => Promise<Response>
  type RunOpts = {
    auth?: string | null; body?: unknown; env?: Record<string, string>; method?: string
    /** One reply per call in order (the last repeats), or one function for every call. */
    reply?: Reply | Reply[]
    timeoutMs?: number; backoffMs?: number; minAttemptMs?: number; realSleep?: boolean; random?: number
  }
  const all: string[] = []
  const run = async (opts: RunOpts) => {
    const logs: string[] = []
    const calls: Array<{url: string; init: RequestInit; at: number}> = []
    const sleeps: number[] = []
    const t0 = performance.now()
    const deps: Deps = {
      env: (k) => (opts.env ?? {GEMINI_API_KEY: KEY})[k],
      fetch: (async (url: string, init: RequestInit) => {
        calls.push({url, init, at: performance.now() - t0})
        const r = opts.reply
        const fn = r === undefined ? async () => okReply() : Array.isArray(r) ? r[Math.min(calls.length - 1, r.length - 1)] : r
        return fn(url, init, calls.length)
      }) as unknown as typeof fetch,
      now: () => performance.now(),
      log: (l) => { logs.push(l); all.push(l) },
      timeoutMs: opts.timeoutMs ?? UPSTREAM_TIMEOUT_MS,
      backoffMs: opts.backoffMs ?? BACKOFF_MS,
      minAttemptMs: opts.minAttemptMs ?? MIN_ATTEMPT_MS,
      sleep: (ms) => { sleeps.push(ms); return opts.realSleep ? new Promise((r) => setTimeout(r, ms)) : Promise.resolve() },
      random: () => opts.random ?? 0.5,
    }
    const headers: Record<string, string> = {"Content-Type": "application/json"}
    if (opts.auth !== null) headers.Authorization = opts.auth ?? user
    const req = new Request("https://x.snapcloud.dev/functions/v1/choreograph", {
      method: opts.method ?? "POST",
      headers,
      body: (opts.method ?? "POST") === "POST" ? JSON.stringify(opts.body ?? {prompt: PROMPT, droneCount: 300}) : undefined,
    })
    const res = await handle(req, deps)
    const elapsed = performance.now() - t0
    const log = logs.length === 1 ? JSON.parse(logs[0]) : null
    return {res, json: await res.json().catch(() => null), logs, log, calls, sleeps, elapsed}
  }
  const models = (calls: Array<{url: string}>) => calls.map((c) => /\/models\/([^:]+):/.exec(c.url)?.[1] ?? "?")
  const thinking = (c: {init: RequestInit}) => JSON.parse(String(c.init.body)).generationConfig.thinkingConfig?.thinkingLevel ?? "none"

  const ok = await run({})
  check("200 with {spec, source, model, latencyMs}", ok.res.status === 200 && ok.json.source === "ai" && ok.json.model === DEFAULT_MODEL &&
    typeof ok.json.latencyMs === "number" && ok.json.spec.scenes.length === 3, JSON.stringify(ok.json).slice(0, 200))
  check("200 spec passes the Core validator unchanged", Core.validateShowSpec(ok.json.spec).changes.length === 0)
  check("key sent as x-goog-api-key, not in the URL", (ok.calls[0].init.headers as Record<string, string>)["x-goog-api-key"] === KEY && !ok.calls[0].url.includes(KEY))
  check("calls generateContent on the default model, once", ok.calls.length === 1 && ok.calls[0].url.endsWith(`/models/${DEFAULT_MODEL}:generateContent`), ok.calls[0].url)
  check("GEMINI_MODEL and GEMINI_THINKING_LEVEL override", (await run({env: {GEMINI_API_KEY: KEY, GEMINI_MODEL: "gemini-x", GEMINI_THINKING_LEVEL: "medium"}})).calls
    .every((c) => c.url.includes("/models/gemini-x:") && thinking(c) === "medium"))
  const LOG_KEYS = ["status", "latencyMs", "promptLength", "reason", "finishReason", "attempts", "trail", "model"]
  check("one log line with exactly the approved fields", ok.logs.length === 1 && JSON.stringify(Object.keys(ok.log)) === JSON.stringify(LOG_KEYS), ok.logs.join(" | "))
  check("log on success: ok, STOP, 1 attempt, the model", ok.log.status === 200 && ok.log.reason === "ok" && ok.log.finishReason === "STOP" &&
    ok.log.attempts === 1 && JSON.stringify(ok.log.trail) === '["ok"]' && ok.log.model === DEFAULT_MODEL && ok.log.promptLength === PROMPT.length, ok.logs[0])

  const expectStatus = async (name: string, status: number, reason: string, opts: RunOpts) => {
    const r = await run(opts)
    check(`${name} -> ${status} ${reason}`, r.res.status === status && typeof r.json?.error === "string" && r.log?.reason === reason,
      `${r.res.status} ${JSON.stringify(r.json)} ${r.logs.join(" | ")}`)
    return r
  }
  await expectStatus("no Authorization", 401, "unauthorized", {auth: null})
  await expectStatus("public key only (anon role)", 401, "unauthorized", {auth: `Bearer ${b64({alg: "HS256"})}.${b64({role: "anon", exp: 9e9})}.sig`})
  await expectStatus("GET", 405, "method_not_allowed", {method: "GET"})
  await expectStatus("empty prompt", 400, "empty_prompt", {body: {prompt: "\u0000  \n", droneCount: 300}})
  await expectStatus("missing key", 500, "not_configured", {env: {}})
  const notJson = await expectStatus("Gemini answer not JSON", 502, "invalid_json", {reply: async () => new Response(JSON.stringify(gemini("not json", "MAX_TOKENS")), {status: 200})})
  check("invalid_json: finishReason logged, no retry", notJson.log.finishReason === "MAX_TOKENS" && notJson.calls.length === 1, notJson.logs[0])
  await expectStatus("Gemini answer without scenes", 502, "no_usable_show", {reply: async () => new Response(JSON.stringify(gemini(JSON.stringify({title: "x", scenes: []}))), {status: 200})})
  const blocked = await expectStatus("Gemini answer with no text (blocked)", 502, "no_answer",
    {reply: async () => new Response(JSON.stringify({candidates: [{finishReason: "SAFETY"}]}), {status: 200})})
  check("no_answer: finishReason SAFETY", blocked.log.finishReason === "SAFETY", blocked.logs[0])
  const net = await expectStatus("network error", 502, "model_unreachable", {reply: async () => { throw new Error("offline") }})
  check("network error: no retry", net.calls.length === 1)
  const bad400 = await expectStatus("Gemini 400", 502, "model_http_400", {reply: async () => httpReply(400)})
  check("400: no retry and no fallback", bad400.calls.length === 1 && bad400.sleeps.length === 0 && bad400.json.error === "model error 400")
  const t0 = performance.now()
  await expectStatus("upstream slower than the timeout", 504, "model_timeout", {
    timeoutMs: 50, minAttemptMs: 0,
    reply: (_u, init) => new Promise((_resolve, reject) => init.signal?.addEventListener("abort", () => reject(new Error("aborted")))),
  })
  check("timeout fires at the deadline", performance.now() - t0 < 1000)

  section("Retry and fallback on 503 / 429 (mocked Gemini)")
  {
    const r = await run({reply: [async () => httpReply(503), async () => okReply()]})
    check("503 then 200: retried once on the same model, 200", r.res.status === 200 && r.calls.length === 2 &&
      JSON.stringify(models(r.calls)) === JSON.stringify([DEFAULT_MODEL, DEFAULT_MODEL]) && r.json.model === DEFAULT_MODEL, `${r.res.status} ${models(r.calls)}`)
    check("503 then 200: one wait of about 1 s", r.sleeps.length === 1 && r.sleeps[0] === BACKOFF_MS, `${r.sleeps}`)
    check("503 then 200: log ok, 2 attempts, trail", r.log.reason === "ok" && r.log.attempts === 2 &&
      JSON.stringify(r.log.trail) === '["model_http_503","ok"]' && r.log.model === DEFAULT_MODEL, r.logs[0])
  }
  {
    const r = await run({reply: [async () => httpReply(429), async () => okReply()]})
    check("429 then 200: retried once, 200", r.res.status === 200 && r.calls.length === 2 && JSON.stringify(r.log.trail) === '["model_http_429","ok"]', r.logs[0])
  }
  {
    const r = await run({reply: [async () => httpReply(503), async () => httpReply(503), async () => okReply()]})
    check("503, 503, then the fallback answers: 200", r.res.status === 200 && r.calls.length === 3, `${r.res.status} ${r.calls.length}`)
    check("fallback is the default fallback model", JSON.stringify(models(r.calls)) === JSON.stringify([DEFAULT_MODEL, DEFAULT_MODEL, FALLBACK_MODEL]), `${models(r.calls)}`)
    check("response and log name the model that answered", r.json.model === FALLBACK_MODEL && r.log.model === FALLBACK_MODEL, `${r.json.model} ${r.logs[0]}`)
    check("fallback gets no thinking config; primary keeps its level",
      thinking(r.calls[0]) === DEFAULT_THINKING_LEVEL && thinking(r.calls[1]) === DEFAULT_THINKING_LEVEL && thinking(r.calls[2]) === "none")
    check("one wait only (before the retry, not before the fallback)", r.sleeps.length === 1)
    check("log: ok, 3 attempts, trail", r.log.reason === "ok" && r.log.attempts === 3 &&
      JSON.stringify(r.log.trail) === '["model_http_503","model_http_503","ok"]' && r.log.finishReason === "STOP", r.logs[0])
    check("fallback spec passes the Core validator unchanged", Core.validateShowSpec(r.json.spec).changes.length === 0)
  }
  {
    const r = await run({reply: [async () => httpReply(429), async () => httpReply(503), async () => httpReply(429)]})
    check("every attempt 429/503: 502 with the last status, 3 calls", r.res.status === 502 && r.json.error === "model error 429" && r.calls.length === 3, `${r.res.status} ${JSON.stringify(r.json)}`)
    check("log: model_http_429, 3 attempts, the fallback model", r.log.reason === "model_http_429" && r.log.attempts === 3 &&
      JSON.stringify(r.log.trail) === '["model_http_429","model_http_503","model_http_429"]' && r.log.model === FALLBACK_MODEL && r.log.finishReason === null, r.logs[0])
  }
  {
    const r = await run({reply: [async () => httpReply(503), async () => httpReply(500)]})
    check("retry fails with another status: no fallback", r.res.status === 502 && r.calls.length === 2 && r.log.reason === "model_http_500", r.logs[0])
  }
  {
    const r = await run({env: {GEMINI_API_KEY: KEY, GEMINI_FALLBACK_MODEL: "gemini-y-lite"}, reply: [async () => httpReply(503), async () => httpReply(503), async () => okReply()]})
    check("GEMINI_FALLBACK_MODEL overrides the fallback", models(r.calls)[2] === "gemini-y-lite" && r.json.model === "gemini-y-lite", `${models(r.calls)}`)
  }
  {
    // GEMINI_FALLBACK_THINKING_LEVEL: fallback only; unset or "off" sends no thinking config.
    const fb = [async () => httpReply(503), async () => httpReply(503), async () => okReply()]
    const set = await run({env: {GEMINI_API_KEY: KEY, GEMINI_FALLBACK_THINKING_LEVEL: "low"}, reply: [...fb]})
    check("GEMINI_FALLBACK_THINKING_LEVEL=low: the fallback sends low",
      set.res.status === 200 && thinking(set.calls[2]) === "low", `${set.calls.map(thinking)}`)
    check("GEMINI_FALLBACK_THINKING_LEVEL does not change the primary",
      thinking(set.calls[0]) === DEFAULT_THINKING_LEVEL && thinking(set.calls[1]) === DEFAULT_THINKING_LEVEL, `${set.calls.map(thinking)}`)
    const off = await run({env: {GEMINI_API_KEY: KEY, GEMINI_FALLBACK_THINKING_LEVEL: "off"}, reply: [...fb]})
    check("GEMINI_FALLBACK_THINKING_LEVEL=off: no thinking config on the fallback", thinking(off.calls[2]) === "none", `${off.calls.map(thinking)}`)
    const empty = await run({env: {GEMINI_API_KEY: KEY, GEMINI_FALLBACK_THINKING_LEVEL: ""}, reply: [...fb]})
    check("GEMINI_FALLBACK_THINKING_LEVEL empty: same as unset", thinking(empty.calls[2]) === "none", `${empty.calls.map(thinking)}`)
    const primaryOnly = await run({env: {GEMINI_API_KEY: KEY, GEMINI_THINKING_LEVEL: "medium"}, reply: [...fb]})
    check("GEMINI_THINKING_LEVEL never reaches the fallback", thinking(primaryOnly.calls[1]) === "medium" && thinking(primaryOnly.calls[2]) === "none",
      `${primaryOnly.calls.map(thinking)}`)
    const okFirst = await run({env: {GEMINI_API_KEY: KEY, GEMINI_FALLBACK_THINKING_LEVEL: "low"}})
    check("GEMINI_FALLBACK_THINKING_LEVEL unused when the primary answers", okFirst.calls.length === 1 && thinking(okFirst.calls[0]) === DEFAULT_THINKING_LEVEL)
    const leak = await run({env: {GEMINI_API_KEY: KEY, GEMINI_FALLBACK_THINKING_LEVEL: KEY}, reply: [...fb]})
    check("GEMINI_FALLBACK_THINKING_LEVEL is never logged", leak.logs.length === 1 && !leak.logs[0].includes(KEY), leak.logs[0])
    // The exact secrets in docs/prototype/P4_DEPLOY.md.
    const prod = {
      GEMINI_API_KEY: KEY, GEMINI_MODEL: "gemini-3.5-flash-lite", GEMINI_THINKING_LEVEL: "minimal",
      GEMINI_FALLBACK_MODEL: "gemini-3.8-flash", GEMINI_FALLBACK_THINKING_LEVEL: "low",
    }
    const p = await run({env: prod, reply: [...fb]})
    check("deploy secrets: 3.5 Flash-Lite minimal twice, then 3.8 Flash low",
      JSON.stringify(models(p.calls)) === '["gemini-3.5-flash-lite","gemini-3.5-flash-lite","gemini-3.8-flash"]' &&
      JSON.stringify(p.calls.map(thinking)) === '["minimal","minimal","low"]' && p.json.model === "gemini-3.8-flash" && p.log.model === "gemini-3.8-flash",
      `${models(p.calls)} ${p.calls.map(thinking)}`)
    const p1 = await run({env: prod})
    check("deploy secrets: primary answers in one call with minimal", p1.calls.length === 1 && thinking(p1.calls[0]) === "minimal" && p1.json.model === "gemini-3.5-flash-lite")
  }
  {
    const r = await run({env: {GEMINI_API_KEY: KEY, GEMINI_FALLBACK_MODEL: "off"}, reply: async () => httpReply(503)})
    check("GEMINI_FALLBACK_MODEL=off: retry only, 2 calls", r.calls.length === 2 && r.res.status === 502)
    const same = await run({env: {GEMINI_API_KEY: KEY, GEMINI_FALLBACK_MODEL: DEFAULT_MODEL}, reply: async () => httpReply(503)})
    check("fallback equal to the primary is not called again", same.calls.length === 2)
  }
  {
    const lo = await run({random: 0, reply: [async () => httpReply(503), async () => okReply()]})
    const hi = await run({random: 0.999999, reply: [async () => httpReply(503), async () => okReply()]})
    const lim = [BACKOFF_MS * (1 - BACKOFF_JITTER), BACKOFF_MS * (1 + BACKOFF_JITTER)]
    check("jitter range 750 to 1250 ms", lo.sleeps[0] === lim[0] && hi.sleeps[0] === lim[1], `${lo.sleeps} ${hi.sleeps}`)
  }

  section("Total time budget (real time, scaled: 600 ms budget, 100 ms wait, 150 ms minimum attempt)")
  {
    const slow503 = (ms: number): Reply => () => new Promise((resolve) => setTimeout(() => resolve(httpReply(503)), ms))
    const hang: Reply = (_u, init) => new Promise((_resolve, reject) => init.signal?.addEventListener("abort", () => reject(new Error("aborted"))))
    const scaled = {timeoutMs: 600, backoffMs: 100, minAttemptMs: 150, realSleep: true}
    // 503 at ~100 ms, wait 100, 503 at ~300 ms, fallback hangs until the shared deadline.
    const r = await run({...scaled, reply: [slow503(100), slow503(100), hang]})
    check("fallback is aborted at the shared deadline: 504", r.res.status === 504 && r.log.reason === "model_timeout" && r.calls.length === 3, r.logs[0])
    check("total time stays within the budget", r.elapsed >= 590 && r.elapsed < 700, `${r.elapsed.toFixed(0)} ms`)
    check("the wait happened between the two primary calls", r.calls[1].at - r.calls[0].at >= 190, `${(r.calls[1].at - r.calls[0].at).toFixed(0)} ms`)
    check("log: 3 attempts, trail ends in model_timeout", JSON.stringify(r.log.trail) === '["model_http_503","model_http_503","model_timeout"]', r.logs[0])

    // 503 at ~350 ms: 250 ms left, minus a 100 ms wait < 150, so no retry; the fallback (250 >= 150) runs at once.
    const s = await run({...scaled, reply: [slow503(350), async () => okReply()]})
    check("no time for the wait: straight to the fallback", s.res.status === 200 && JSON.stringify(models(s.calls)) === JSON.stringify([DEFAULT_MODEL, FALLBACK_MODEL]) &&
      s.sleeps.length === 0, `${s.res.status} ${models(s.calls)} ${s.sleeps}`)

    // 503 at ~500 ms: 100 ms left < 150, so nothing more is tried.
    const n = await run({...scaled, reply: [slow503(500), async () => okReply()]})
    check("no time for any attempt: 502 after 1 call", n.res.status === 502 && n.calls.length === 1 && n.log.reason === "model_http_503" && n.elapsed < 600, `${n.res.status} ${n.calls.length} ${n.elapsed.toFixed(0)} ms`)

    // Production numbers: the worst case still ends at 15 s, inside the Lens's 20 s overall timeout.
    check("production budget 15 s, wait 1 s ± 25 %, minimum attempt 3 s",
      UPSTREAM_TIMEOUT_MS === 15000 && BACKOFF_MS === 1000 && BACKOFF_JITTER === 0.25 && MIN_ATTEMPT_MS === 3000 && JSON.stringify(RETRY_STATUSES) === "[429,503]")
  }

  section("No prompt text, key, token or Gemini text can reach the log")
  {
    // A hostile Gemini: error bodies, answers and finishReasons that echo the prompt and the key.
    const echo = `${PROMPT} ${KEY}`
    const hostile: Reply[] = [
      async () => httpReply(503, {error: {message: echo}}),
      async () => httpReply(429, {error: {message: echo}}),
      async () => new Response(JSON.stringify(gemini(echo, echo)), {status: 200}),
    ]
    await run({reply: hostile})
    await run({reply: async () => new Response(JSON.stringify(gemini(JSON.stringify({title: echo, scenes: [{note: echo}]}), PROMPT)), {status: 200})})
    await run({reply: async () => new Response(JSON.stringify(gemini(JSON.stringify(good), KEY)), {status: 200})})
    await run({reply: async () => { throw new Error(echo) }})
    await run({reply: async () => new Response(echo, {status: 503})})
    // Model ids set to the key or the prompt are not logged either.
    const m = await run({env: {GEMINI_API_KEY: KEY, GEMINI_MODEL: KEY, GEMINI_FALLBACK_MODEL: PROMPT}, reply: async () => httpReply(503)})
    check("a model id that is not gemini-* is logged as unrecognized", m.log.model === "unrecognized", m.logs[0])
    // A prompt in capitals that matches a finishReason name, and a key shaped like a model id.
    const sneaky = await run({body: {prompt: "SAFETY", droneCount: 300}, env: {GEMINI_API_KEY: "gemini-secret-key", GEMINI_MODEL: "gemini-secret-key"},
      reply: async () => new Response(JSON.stringify(gemini(JSON.stringify(good), "SAFETY")), {status: 200})})
    check("final guard: a line containing the key is replaced", sneaky.log?.reason === "log_redacted" && !sneaky.logs[0].includes("gemini-secret-key"), sneaky.logs[0])

    // Random strings for finishReason never pass through.
    const rand = rng(31)
    let fuzzOk = 0
    for (let k = 0; k < 200; k++) {
      const s = Array.from({length: 1 + Math.floor(rand() * 20)}, () => String.fromCharCode(32 + Math.floor(rand() * 95))).join("")
      const line = JSON.parse(logLine({status: 200, latencyMs: 1, promptLength: 1, reason: s, finishReason: s, attempts: 1, trail: [s], model: s}, []))
      const okReason = REASON_CODES.includes(line.reason) || /^model_http_\d{3}$/.test(line.reason) || line.reason === "unknown"
      const okFinish = FINISH_REASONS.includes(line.finishReason) || line.finishReason === "UNRECOGNIZED"
      const okModel = line.model === "unrecognized" || /^gemini-[a-z0-9.-]+$/.test(line.model)
      if (okReason && okFinish && okModel && (line.trail[0] === line.reason)) fuzzOk++
    }
    check("200 random strings: every logged string is from an allowlist", fuzzOk === 200, `${fuzzOk}/200`)

    const promptWords = ["wedding", "calm", "rings", "LOVE", "heart"]
    const tokenPart = user.slice(7, 40)
    const leaks = all.filter((l) => l.includes(KEY) || l.includes("gemini-secret-key") || l.includes("Bearer") || l.includes(tokenPart) ||
      l.includes("overloaded") || promptWords.some((w) => l.includes(w)))
    check("no log line carries the key, the prompt, the token or Gemini text", leaks.length === 0, leaks.join(" | "))
    const shapeOk = all.every((l) => {
      const o = JSON.parse(l)
      return JSON.stringify(Object.keys(o)) === JSON.stringify(LOG_KEYS) || JSON.stringify(Object.keys(o)) === '["status","reason"]'
    })
    check("every log line has only the approved fields", shapeOk)
    console.log(`  ${all.length} log lines checked`)
  }
}

handlerTests()
  .catch((e) => {
    failed++
    console.log(`  FAIL handler tests threw: ${e}`)
  })
  .then(() => {
    console.log(`\n${failed === 0 ? "PASS" : "FAIL"}: ${passed} passed, ${failed} failed`)
    process.exit(failed === 0 ? 0 : 1)
  })
