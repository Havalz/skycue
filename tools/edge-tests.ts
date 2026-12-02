// Tests for the `choreograph` Edge Function (spec v1, section 8, P4). Run
// from the repo root:
//
//   npx tsx tools/edge-tests.ts
//
// No network and no key: Gemini is a mocked fetch. Checks that the function's
// vocabulary and limits match the Lens Core, that every spec it returns passes
// the Core validator unchanged (random and hostile model output), the auth
// rule, every error status, the upstream timeout, and that the logs carry only
// status, latency and prompt length. Exits with code 1 on any failure.

import {
  AUTHORED_TOTAL_S,
  COLORS,
  DEFAULT_MODEL,
  DEFAULT_THINKING_LEVEL,
  type Deps,
  LIMITS,
  PROMPT_MAX_CHARS,
  RESPONSE_SCHEMA,
  SHAPES,
  SHOW_SPEC_VERSION,
  SYSTEM_INSTRUCTION,
  TEXT_CHARSET,
  buildGeminiRequest,
  cleanPrompt,
  handle,
  isSignedInUser,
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
  check("colors", JSON.stringify(COLORS) === JSON.stringify(SHOW_COLOR_NAMES))
  check("text charset", TEXT_CHARSET === Core.TEXT_CHARSET)
  check("limits", JSON.stringify(LIMITS) === JSON.stringify(Core.ShowSpecLimits))
  check("default model is not a 2.5 model", !DEFAULT_MODEL.includes("2.5"), DEFAULT_MODEL)
  console.log(`  model ${DEFAULT_MODEL}, thinking ${DEFAULT_THINKING_LEVEL}`)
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
  for (const rule of ["drone show designer", "at most 8 characters", "1 to 6 scenes", "25 to 90 seconds", "80 characters", "closest supported shape", "20 to 80"]) {
    check(`system instruction says "${rule}"`, SYSTEM_INSTRUCTION.includes(rule))
  }
  check("prompt: control characters stripped",
    cleanPrompt("A\u0000 heart\u0007\nthen\tLOVE\u009f") === "A heart then LOVE", JSON.stringify(cleanPrompt("A\u0000 heart\u0007\nthen\tLOVE\u009f")))
  check("prompt: at most 280 characters", cleanPrompt("x".repeat(1000)).length === PROMPT_MAX_CHARS)
  check("prompt: non-text is empty", cleanPrompt(42) === "" && cleanPrompt(null) === "")
  check("answer text skips thought parts",
    readGeminiText({candidates: [{content: {parts: [{text: "thinking...", thought: true}, {text: "{}"}]}}]}) === "{}")
  check("answer text: null when missing", readGeminiText({}) === null && readGeminiText({candidates: []}) === null)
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
  const gemini = (text: string) => ({candidates: [{content: {parts: [{text: "plan", thought: true}, {text}]}}]})
  const run = async (opts: {auth?: string | null; body?: unknown; env?: Record<string, string>; reply?: (url: string, init: RequestInit) => Promise<Response>; timeoutMs?: number; method?: string}) => {
    const logs: string[] = []
    const calls: Array<{url: string; init: RequestInit}> = []
    const deps: Deps = {
      env: (k) => (opts.env ?? {GEMINI_API_KEY: KEY})[k],
      fetch: (async (url: string, init: RequestInit) => {
        calls.push({url, init})
        return opts.reply ? opts.reply(url, init) : new Response(JSON.stringify(gemini(JSON.stringify(good))), {status: 200})
      }) as unknown as typeof fetch,
      now: () => performance.now(),
      log: (l) => logs.push(l),
      timeoutMs: opts.timeoutMs ?? 15000,
    }
    const headers: Record<string, string> = {"Content-Type": "application/json"}
    if (opts.auth !== null) headers.Authorization = opts.auth ?? user
    const req = new Request("https://x.snapcloud.dev/functions/v1/choreograph", {
      method: opts.method ?? "POST",
      headers,
      body: (opts.method ?? "POST") === "POST" ? JSON.stringify(opts.body ?? {prompt: PROMPT, droneCount: 300}) : undefined,
    })
    const res = await handle(req, deps)
    return {res, json: await res.json().catch(() => null), logs, calls}
  }

  const ok = await run({})
  check("200 with {spec, source, model, latencyMs}", ok.res.status === 200 && ok.json.source === "ai" && ok.json.model === DEFAULT_MODEL &&
    typeof ok.json.latencyMs === "number" && ok.json.spec.scenes.length === 3, JSON.stringify(ok.json).slice(0, 200))
  check("200 spec passes the Core validator unchanged", Core.validateShowSpec(ok.json.spec).changes.length === 0)
  check("key sent as x-goog-api-key, not in the URL", (ok.calls[0].init.headers as Record<string, string>)["x-goog-api-key"] === KEY && !ok.calls[0].url.includes(KEY))
  check("calls generateContent on the default model", ok.calls[0].url.endsWith(`/models/${DEFAULT_MODEL}:generateContent`), ok.calls[0].url)
  check("GEMINI_MODEL and GEMINI_THINKING_LEVEL override", (await run({env: {GEMINI_API_KEY: KEY, GEMINI_MODEL: "gemini-x", GEMINI_THINKING_LEVEL: "medium"}})).calls
    .every((c) => c.url.includes("/models/gemini-x:") && JSON.parse(String(c.init.body)).generationConfig.thinkingConfig.thinkingLevel === "medium"))
  const logLine = JSON.parse(ok.logs[0])
  check("one log line: status, latency, prompt length only", ok.logs.length === 1 && JSON.stringify(Object.keys(logLine)) === JSON.stringify(["status", "latencyMs", "promptLength"]) &&
    logLine.promptLength === PROMPT.length, ok.logs.join(" | "))

  const all: string[] = [...ok.logs]
  const expectStatus = async (name: string, status: number, opts: Parameters<typeof run>[0]) => {
    const r = await run(opts)
    all.push(...r.logs)
    check(`${name} -> ${status}`, r.res.status === status && typeof r.json?.error === "string", `${r.res.status} ${JSON.stringify(r.json)}`)
  }
  await expectStatus("no Authorization", 401, {auth: null})
  await expectStatus("public key only (anon role)", 401, {auth: `Bearer ${b64({alg: "HS256"})}.${b64({role: "anon", exp: 9e9})}.sig`})
  await expectStatus("GET", 405, {method: "GET"})
  await expectStatus("empty prompt", 400, {body: {prompt: "\u0000  \n", droneCount: 300}})
  await expectStatus("missing key", 500, {env: {}})
  await expectStatus("Gemini 429", 502, {reply: async () => new Response(JSON.stringify({error: {message: "quota"}}), {status: 429})})
  await expectStatus("Gemini answer not JSON", 502, {reply: async () => new Response(JSON.stringify(gemini("not json")), {status: 200})})
  await expectStatus("Gemini answer without scenes", 502, {reply: async () => new Response(JSON.stringify(gemini(JSON.stringify({title: "x", scenes: []}))), {status: 200})})
  await expectStatus("network error", 502, {reply: async () => { throw new Error("offline") }})
  const t0 = performance.now()
  await expectStatus("upstream slower than the timeout", 504, {
    timeoutMs: 50,
    reply: (_u, init) => new Promise((_resolve, reject) => init.signal?.addEventListener("abort", () => reject(new Error("aborted")))),
  })
  check("timeout fires at the deadline", performance.now() - t0 < 1000)
  const leaks = all.filter((l) => l.includes(KEY) || l.includes("wedding") || l.includes("Bearer") || l.includes(user.slice(7, 30)))
  check("no log line carries the key, the prompt or the token", leaks.length === 0, leaks.join(" | "))
  console.log(`  statuses: 200, 401, 401, 405, 400, 500, 502 x4, 504; ${all.length} log lines checked`)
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
