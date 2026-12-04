// ChoreographClient (spec v1, section 8, P4).
//
// Calls the `choreograph` Edge Function on Snap Cloud and returns a ShowSpec
// validated again on the client. It signs in once with the Snapchat ID token
// provider (the pattern from Assets/_DevTests/SnapCloudSignInTest.ts) and
// reuses that client for every call. There is no anonymous sign-in.
//
// Everything has a 20 s overall timeout (sign-in and the call together),
// kept by a DelayedCallbackEvent: functions.invoke's own `timeout` option
// builds an AbortController, which the Lens runtime does not have (the call
// then fails before it leaves the device), so it is not passed. Any
// failure (no network, sign-in refused, function missing or erroring, a slow
// model, an unreadable answer) resolves to {ok: false}; the caller plays
// Opening and shows the fallback copy, so the demo never depends on the
// network. LogoLibrary (L1) reads the logos bucket with the same signed-in
// client (signedInClient). Logs carry only status, latency and the prompt length: never the
// prompt text, tokens or keys. Only the publishable key (in the
// SupabaseProject asset) is in the Lens.

import {SupabaseClient, createClient} from "SupabaseClient.lspkg/supabase-snapcloud"

import {type ShowSpec, validateShowSpec} from "../Core/ShowSpec"

const TAG = "[Choreograph]"

/** The deployed function's name (spec section 8). */
export const CHOREOGRAPH_FUNCTION = "choreograph"
/** DEV flag only: a name that does not exist, to prove the fallback with a real failed call. */
export const CHOREOGRAPH_DEV_MISSING_FUNCTION = "choreograph-dev-missing"
export const CHOREOGRAPH_TIMEOUT_MS = 20000
const SIGN_IN_ATTEMPTS = 3
const SIGN_IN_RETRY_S = 1

/**
 * One shape for success and failure (this tsconfig does not narrow unions on
 * `ok`): on success spec is set and reason is ""; on failure spec is null.
 */
export interface ChoreographResult {
  ok: boolean
  spec: ShowSpec | null
  changes: string[]
  model: string
  serverLatencyMs: number
  latencyMs: number
  reason: string
}
type CallResult = Omit<ChoreographResult, "latencyMs">

function failure(reason: string): CallResult {
  return {ok: false, spec: null, changes: [], model: "", serverLatencyMs: -1, reason}
}

export class ChoreographClient {
  private readonly project: SupabaseProject = requireAsset("../../../SupabaseProject skycue.supabaseProject") as SupabaseProject
  private client: SupabaseClient | null = null
  private signedIn: Promise<boolean> | null = null
  /**
   * DEV and tests only: when set, compose() answers with this instead of
   * signing in and calling the function (no network, no Gemini). The answer
   * goes through readResponse, so the client's own validation still runs.
   * Null in the product.
   */
  devMock: ((prompt: string, droneCount: number) => unknown) | null = null

  /**
   * @param owner - Hosts the timer events (DelayedCallbackEvent).
   * @param functionName - CHOREOGRAPH_FUNCTION, or the dev name that forces a
   *   failure (the owner may switch it before a call).
   */
  constructor(
    private readonly owner: BaseScriptComponent,
    public functionName: string = CHOREOGRAPH_FUNCTION,
    private readonly timeoutMs: number = CHOREOGRAPH_TIMEOUT_MS,
  ) {}

  /** Asks the Edge Function for a show. Never rejects. */
  compose(prompt: string, droneCount: number): Promise<ChoreographResult> {
    const t0 = getRealTimeNanos()
    const elapsed = () => (getRealTimeNanos() - t0) / 1e6
    return new Promise<ChoreographResult>((resolve) => {
      let settled = false
      const finish = (r: ChoreographResult) => {
        if (settled) {
          return
        }
        settled = true
        print(
          r.ok
            ? `${TAG} ok in ${r.latencyMs.toFixed(0)} ms (server ${r.serverLatencyMs.toFixed(0)} ms, model ${r.model}), ` +
                `${r.spec ? r.spec.scenes.length : 0} scenes, ${r.changes.length} client-side changes`
            : `${TAG} failed in ${r.latencyMs.toFixed(0)} ms: ${r.reason}`,
        )
        resolve(r)
      }
      const timer = this.owner.createEvent("DelayedCallbackEvent") as DelayedCallbackEvent
      timer.bind(() => finish({...failure(`timeout after ${this.timeoutMs / 1000} s`), latencyMs: elapsed()}))
      timer.reset(this.timeoutMs / 1000)
      print(`${TAG} calling ${this.functionName}: prompt ${prompt.length} chars, ${droneCount} drones`)
      this.call(prompt, droneCount)
        .then((r) => finish({...r, latencyMs: elapsed()}))
        .catch((e) => finish({...failure(`thrown: ${errorText(e)}`), latencyMs: elapsed()}))
        .then(() => {
          timer.enabled = false
        })
    })
  }

  private async call(
    prompt: string,
    droneCount: number,
  ): Promise<CallResult> {
    if (this.devMock) {
      print(`${TAG} DEV mock answers (no network)`)
      return readResponse(this.devMock(prompt, droneCount))
    }
    if (!(await this.ensureSignedIn())) {
      return failure("not signed in")
    }
    const client = this.client as SupabaseClient
    // No `timeout` option (it needs AbortController); the 20 s timer in compose() bounds the call.
    const {data, error} = await client.functions.invoke(this.functionName, {body: {prompt, droneCount}})
    if (error) {
      // The function's own {error} body is short and safe ("model error 400",
      // "sign in required"); read it so a failed call says why.
      // A body that is not the function's JSON (a platform or runtime error)
      // is logged as a short one-line excerpt: it never carries the prompt,
      // a token or a key.
      const context = (error as {context?: {status?: number; text?: () => Promise<string>}}).context
      const status = context?.status
      let detail = ""
      try {
        const text = context && typeof context.text === "function" ? await context.text() : ""
        const body = safeParse(text) as {error?: unknown} | null
        detail =
          body && typeof body.error === "string"
            ? ` (${body.error})`
            : text
              ? ` [body: ${text.replace(/\s+/g, " ").slice(0, 160)}]`
              : " [empty body]"
      } catch (e) {
        detail = ` [body unreadable: ${errorText(e)}]`
      }
      return failure(`${error.name}${status !== undefined ? ` ${status}` : ""}: ${error.message}${detail}`)
    }
    return readResponse(data)
  }

  /**
   * The signed-in Snap Cloud client, shared with LogoLibrary (L1) so there is
   * one session; null when sign-in fails. Never rejects.
   */
  async signedInClient(): Promise<SupabaseClient | null> {
    try {
      return (await this.ensureSignedIn()) ? this.client : null
    } catch (e) {
      print(`${TAG} sign-in threw: ${errorText(e)}`)
      return null
    }
  }

  /** Signs in once and reuses the session. Retries the Snapchat token a few times (it can lag at start). */
  private ensureSignedIn(): Promise<boolean> {
    if (!this.signedIn) {
      this.signedIn = this.signIn().then((ok) => {
        if (!ok) {
          // Let the next Compose try again.
          this.signedIn = null
        }
        return ok
      })
    }
    return this.signedIn
  }

  private async signIn(): Promise<boolean> {
    if (!this.project || !this.project.url) {
      print(`${TAG} ERROR: SupabaseProject asset not found`)
      return false
    }
    if (!this.client) {
      this.client = createClient(this.project.url, this.project.publicToken, {realtime: {heartbeatIntervalMs: 2500}})
    }
    for (let attempt = 1; attempt <= SIGN_IN_ATTEMPTS; attempt++) {
      const {data, error} = await this.client.auth.signInWithIdToken({provider: "snapchat", token: ""})
      if (!error && data?.user) {
        print(`${TAG} signed in (attempt ${attempt})`)
        return true
      }
      print(`${TAG} sign-in attempt ${attempt} failed: ${error ? `${error.name}: ${error.message}` : "no user"}`)
      if (attempt < SIGN_IN_ATTEMPTS) {
        await this.wait(SIGN_IN_RETRY_S)
      }
    }
    return false
  }

  private wait(seconds: number): Promise<void> {
    return new Promise((resolve) => {
      const e = this.owner.createEvent("DelayedCallbackEvent") as DelayedCallbackEvent
      e.bind(() => resolve())
      e.reset(seconds)
    })
  }
}

/**
 * Validates the function's answer again on the client (spec section 8). It
 * must be {spec, source: "ai", model, latencyMs} with at least one scene; the
 * spec then goes through the same validateShowSpec as every show.
 */
export function readResponse(data: unknown): CallResult {
  const body = typeof data === "string" ? safeParse(data) : data
  if (!body || typeof body !== "object") {
    return failure("empty or unreadable response")
  }
  const r = body as {spec?: unknown; source?: unknown; model?: unknown; latencyMs?: unknown; error?: unknown}
  if (typeof r.error === "string") {
    return failure(`function error: ${r.error}`)
  }
  if (r.source !== "ai" || !r.spec || typeof r.spec !== "object") {
    return failure("response has no AI spec")
  }
  const scenes = (r.spec as {scenes?: unknown}).scenes
  if (!Array.isArray(scenes) || scenes.length === 0) {
    return failure("spec has no scenes")
  }
  // fromAi: a logoId is dropped, so the AI can only choose the built-in SKYCUE mark (L1).
  const {spec, changes} = validateShowSpec(r.spec, {fromAi: true})
  return {
    ok: true,
    spec,
    changes,
    model: typeof r.model === "string" ? r.model : "unknown",
    serverLatencyMs: typeof r.latencyMs === "number" ? r.latencyMs : -1,
    reason: "",
  }
}

function safeParse(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch (_e) {
    return null
  }
}

function errorText(e: unknown): string {
  return e instanceof Error ? `${e.name}: ${e.message}` : String(e)
}
