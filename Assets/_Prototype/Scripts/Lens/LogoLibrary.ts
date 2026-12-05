// LogoLibrary (Logos feature, L1).
//
// Client logos from the private Snap Cloud bucket "logos"
// (docs/prototype/LOGOS_SETUP.md). When the Logos card opens, the library
// lists the bucket root as the signed-in Snapchat user (the AI client's
// session), newest first, at most LOGO_LIST_MAX files ending in ".svg", then
// downloads each one it has not seen this session as text (Blob.text()) and
// parses it with Core/SvgLogo. The tiles need the parsed points for their dot
// previews, so the files are fetched when the card opens, not at Lens start;
// picking a tile uses the cached result. A file is cached by name and its
// updated_at, so a replaced upload is fetched again.
//
// Accepted logos are registered (SvgLogo registry) under their file name, the
// logoId a scene uses. A rejected file keeps its short reason for the card
// ("Logo rejected · <reason>"). Any failure to list (no sign-in, no network,
// no bucket, no read policy, timeout) gives "Logos unavailable"; the show
// plays on and the built-in SKYCUE mark is always there, so the demo never
// depends on the network. A single failed download marks only that file.
//
// Logs carry names, sizes and reasons only: never tokens, keys or file text.

import {type SupabaseClient} from "SupabaseClient.lspkg/supabase-snapcloud"

import {DOWNLOAD_FAILED, LogoReject, type SvgLogoResult, parseSvgLogo, registerLogo} from "../Core/SvgLogo"

const TAG = "[Logos]"

export const LOGO_BUCKET = "logos"
/** The card has room for this many tiles. */
export const LOGO_LIST_MAX = 4
/** Listing and downloading together, seconds. */
export const LOGO_TIMEOUT_S = 10

export interface LogoEntry {
  /** File name in the bucket: the logoId of a scene that draws it. */
  id: string
  /** Upload time (ISO), for the newest-first order. */
  createdAt: string
  /** The parse result: a logo, or a short reason. */
  result: SvgLogoResult
}

/** One shape for success and failure (this tsconfig does not narrow unions on `ok`). */
export interface LogoListResult {
  ok: boolean
  /** Newest first, at most LOGO_LIST_MAX. */
  entries: LogoEntry[]
  /** Why listing failed, for the log ("" on success). */
  reason: string
}

/** A file as the dev mock serves it. */
export interface MockLogoFile {
  name: string
  createdAt: string
  text: string
}

/** Something that can sign in to Snap Cloud (ChoreographClient). */
export interface SignedInSource {
  signedInClient(): Promise<SupabaseClient | null>
}

export class LogoLibrary {
  /**
   * DEV and tests only: when set, list() serves these files instead of the
   * bucket (no network); "fail" makes listing fail ("Logos unavailable").
   * Each file still goes through the same parse and cache. Null in the product.
   */
  devMock: readonly MockLogoFile[] | "fail" | null = null
  private readonly cache = new Map<string, {stamp: string; result: SvgLogoResult}>()
  private lists = 0
  private downloads = 0

  constructor(
    private readonly owner: BaseScriptComponent,
    private readonly source: SignedInSource,
    private readonly timeoutS: number = LOGO_TIMEOUT_S,
  ) {}

  /** Lists made and files downloaded (or read from the mock) this session (tests read this). */
  get stats(): {lists: number; downloads: number; cached: number} {
    return {lists: this.lists, downloads: this.downloads, cached: this.cache.size}
  }

  /** The cached entry for a file, or null (tests read this). */
  cached(id: string): SvgLogoResult | null {
    return this.cache.get(id)?.result ?? null
  }

  /** Lists the bucket and makes every listed logo ready. Never rejects. */
  list(): Promise<LogoListResult> {
    const t0 = getRealTimeNanos()
    return new Promise<LogoListResult>((resolve) => {
      let settled = false
      const finish = (r: LogoListResult) => {
        if (settled) {
          return
        }
        settled = true
        timer.enabled = false
        const ms = (getRealTimeNanos() - t0) / 1e6
        print(
          r.ok
            ? `${TAG} ${r.entries.length} listed in ${ms.toFixed(0)} ms: ` +
                (r.entries.map((e) => `${e.id} ${e.result.ok ? `ok (${e.result.logo!.points} points)` : `rejected (${e.result.detail})`}`).join(", ") || "none")
            : `${TAG} unavailable after ${ms.toFixed(0)} ms: ${r.reason}`,
        )
        resolve(r)
      }
      const timer = this.owner.createEvent("DelayedCallbackEvent") as DelayedCallbackEvent
      timer.bind(() => finish({ok: false, entries: [], reason: `timeout after ${this.timeoutS} s`}))
      timer.reset(this.timeoutS)
      this.lists++
      this.fetchAll()
        .then(finish)
        .catch((e) => finish({ok: false, entries: [], reason: `thrown: ${errorText(e)}`}))
    })
  }

  private async fetchAll(): Promise<LogoListResult> {
    if (this.devMock === "fail") {
      print(`${TAG} DEV mock: listing fails (no network)`)
      return {ok: false, entries: [], reason: "dev mock: fail"}
    }
    if (this.devMock) {
      print(`${TAG} DEV mock answers (no network): ${this.devMock.length} files`)
      const files = this.devMock
        .filter((f) => isLogoName(f.name))
        .slice()
        .sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0))
        .slice(0, LOGO_LIST_MAX)
      const entries: LogoEntry[] = []
      for (const f of files) {
        entries.push(this.entry(f.name, f.createdAt, f.createdAt, async () => f.text))
      }
      return {ok: true, entries: await settleAll(entries), reason: ""}
    }

    const client = await this.source.signedInClient()
    if (!client) {
      return {ok: false, entries: [], reason: "not signed in"}
    }
    const bucket = client.storage.from(LOGO_BUCKET)
    // Ask for a few more than the card shows: folders and non-SVG files are skipped below.
    const {data, error} = await bucket.list("", {limit: 20, offset: 0, sortBy: {column: "created_at", order: "desc"}})
    if (error || !data) {
      return {ok: false, entries: [], reason: error ? `list: ${error.name}: ${error.message}` : "list: no data"}
    }
    const files = data
      .filter((f) => f && f.id && isLogoName(f.name))
      .sort((a, b) => (a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : 0))
      .slice(0, LOGO_LIST_MAX)
    const entries = files.map((f) =>
      this.entry(f.name, f.created_at, f.updated_at || f.created_at, async () => {
        const size = typeof f.metadata?.size === "number" ? f.metadata.size : -1
        if (size > 64 * 1024) {
          // Never download what will be rejected anyway (the bucket limit should already stop it).
          return null
        }
        const r = await bucket.download(f.name)
        if (r.error || !r.data) {
          throw new Error(r.error ? `${r.error.name}: ${r.error.message}` : "no data")
        }
        return await (r.data as unknown as {text(): Promise<string>}).text()
      }),
    )
    return {ok: true, entries: await settleAll(entries), reason: ""}
  }

  /** The entry for one file: from the cache, or downloaded and parsed (`result` resolves in settleAll). */
  private entry(id: string, createdAt: string, stamp: string, read: () => Promise<string | null>): LogoEntry & {pending?: Promise<void>} {
    const hit = this.cache.get(id)
    const e: LogoEntry & {pending?: Promise<void>} = {id, createdAt, result: hit ? hit.result : {ok: false, logo: null, reason: "", detail: "pending"}}
    if (hit && hit.stamp === stamp) {
      return e
    }
    e.pending = (async () => {
      let result: SvgLogoResult
      try {
        this.downloads++
        const text = await read()
        result = text === null ? {ok: false, logo: null, reason: LogoReject.tooLarge, detail: "listed size over 64 KB"} : parseSvgLogo(text)
      } catch (err) {
        // One file that cannot be read does not make the others unavailable.
        result = {ok: false, logo: null, reason: DOWNLOAD_FAILED, detail: `download: ${errorText(err)}`}
      }
      if (result.ok && result.logo) {
        registerLogo(id, result.logo)
      }
      // A failed download is not cached, so the next open tries again.
      if (result.detail.indexOf("download:") !== 0) {
        this.cache.set(id, {stamp, result})
      }
      e.result = result
    })()
    return e
  }
}

async function settleAll(entries: Array<LogoEntry & {pending?: Promise<void>}>): Promise<LogoEntry[]> {
  for (const e of entries) {
    if (e.pending) {
      await e.pending
    }
  }
  return entries.map((e) => ({id: e.id, createdAt: e.createdAt, result: e.result}))
}

function isLogoName(name: unknown): boolean {
  return typeof name === "string" && /\.svg$/i.test(name) && name.indexOf("/") < 0
}

function errorText(e: unknown): string {
  return e instanceof Error ? `${e.name}: ${e.message}` : String(e)
}
