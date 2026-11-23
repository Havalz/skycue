import {createClient, SupabaseClient} from "SupabaseClient.lspkg/supabase-snapcloud"

const TAG = "[SignInTest]"
const TOKEN_PATH = "/auth/v1/token"

/**
 * Dev-only check: signs in to Snap Cloud once with the Snapchat ID token provider
 * and logs the HTTP status, a shortened user id and any error.
 * No anonymous fallback and no table access.
 * Keep the "_DevTest SignIn" scene object disabled in the final Lens.
 */
@component
export class SnapCloudSignInTest extends BaseScriptComponent {
  private readonly project: SupabaseProject = requireAsset(
    "../SupabaseProject skycue.supabaseProject"
  ) as SupabaseProject

  private client: SupabaseClient | null = null
  private tokenHttpStatus: number | null = null

  onAwake(): void {
    this.createEvent("OnStartEvent").bind(() => {
      void this.run()
    })
    this.createEvent("OnDestroyEvent").bind(() => {
      this.client?.removeAllChannels()
    })
  }

  private async run(): Promise<void> {
    if (!this.project || !this.project.url) {
      print(`${TAG} FAIL no SupabaseProject asset found`)
      return
    }
    print(`${TAG} project: ${this.project.name} (${this.project.url})`)

    this.client = createClient(this.project.url, this.project.publicToken, this.buildOptions())

    try {
      const {data, error} = await this.client.auth.signInWithIdToken({provider: "snapchat", token: ""})
      const status = this.tokenHttpStatus ?? error?.status ?? null
      const userId = data?.user?.id ? String(data.user.id).substring(0, 8) : "none"

      print(`${TAG} status: ${status === null ? "unknown" : status}`)
      print(`${TAG} user id (first 8): ${userId}`)
      if (error) {
        print(`${TAG} error: ${error.name}: ${error.message}${error.code ? ` (code ${error.code})` : ""}`)
        print(`${TAG} RESULT: FAIL`)
      } else {
        print(`${TAG} error: none`)
        print(`${TAG} RESULT: ${userId !== "none" ? "PASS" : "FAIL (no user returned)"}`)
      }
    } catch (e) {
      print(`${TAG} error (thrown): ${e instanceof Error ? `${e.name}: ${e.message}` : String(e)}`)
      print(`${TAG} RESULT: FAIL`)
    }
  }

  /** Client options, with a pass-through fetch that records the token request's HTTP status. */
  private buildOptions(): any {
    const options: any = {realtime: {heartbeatIntervalMs: 2500}}
    const baseFetch = (globalThis as any).fetch
    if (typeof baseFetch !== "function") {
      print(`${TAG} note: global fetch not found, HTTP status will come from the error only`)
      return options
    }
    options.global = {
      fetch: (input: any, init?: any) =>
        baseFetch.call(globalThis, input, init).then((response: any) => {
          const url = typeof input === "string" ? input : (input?.url ?? "")
          if (url.indexOf(TOKEN_PATH) !== -1) {
            this.tokenHttpStatus = response.status
          }
          return response
        })
    }
    return options
  }
}
