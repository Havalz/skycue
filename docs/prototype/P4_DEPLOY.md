# P4 deploy: the `choreograph` Edge Function

These steps are for Haval. You deploy the function yourself and set the secrets yourself, in the Snap Cloud dashboard. Claude never sees or handles a key. Never paste a key into chat, a file or the repo.

- Project: Snap Cloud project `skycue` (`https://qkrbkalaytkoemitbxcz.snapcloud.dev`).
- Function name: `choreograph`. The name must match exactly. The Lens calls `functions.invoke("choreograph")`.
- Source: `supabase/functions/choreograph/index.ts`. It is one file with no imports, so it pastes into the dashboard editor as is.

## 1. Get a Gemini API key (Google AI Studio)

1. Open Google AI Studio and create an API key for a project you own.
2. Keep the key in your password manager or clipboard only. You will paste it once, in step 2.

Things to know before you use the free tier (from the Gemini API pages, checked 2026-11-23; the ai.google.dev docs now redirect to aistudio.google.com/docs):
- The default model `gemini-3.8-flash` is "Stable", and its standard input and output are free of charge **until December 31, 2026**. Paid prices apply after that. Check this date against the judging period.
- On the free tier, "Used to improve our products: Yes". The function sends Google only the sample prompt and the drone count: no user ID, no name, no location.
- `gemini-2.5-flash` is deprecated and restricted to earlier users. Never set it as the model.

## 2. Set the secrets

Dashboard: project `skycue` → **Edge Functions** → **Secrets** (sometimes shown as "Manage secrets").

| Name | Value | Required |
|---|---|---|
| `GEMINI_API_KEY` | your key from step 1 | yes |
| `GEMINI_MODEL` | `gemini-3.8-flash` | no (the same default is in the code; setting it makes the model visible and lets you switch without a redeploy) |
| `GEMINI_THINKING_LEVEL` | leave unset (the code uses `low`) | no; set `off` only if step 5 shows `model error 400` |

Type the names exactly as shown, in capitals. Save.

## 3. Deploy the function

1. Dashboard: **Edge Functions** → **Deploy a new function** → **Via Editor**.
2. Name the function `choreograph`.
3. Delete all the template code in the editor.
4. Open `supabase/functions/choreograph/index.ts` in the repo, copy **the whole file**, and paste it into the editor.
5. Click **Deploy** and wait until the function shows as active.
6. Open the function's **Details** (or Settings) and check that **JWT verification** ("Enforce JWT verification" / "Verify JWT") is **on**. Spec section 8 requires it: only signed-in Snap users may call the function. The function also rejects any token whose role is not `authenticated`, as a second layer.

## 4. Check that it refuses calls without sign-in

In a terminal (this sends no key and does not reach Gemini):

```sh
curl -i -X POST "https://qkrbkalaytkoemitbxcz.snapcloud.dev/functions/v1/choreograph" \
  -H "Content-Type: application/json" \
  -d '{"prompt":"A heart","droneCount":300}'
```

Expected: `401`. Both layers answer 401 to a call without a token, so read the body on the last line:

- The platform's own message (about a missing authorization header): JWT verification is on. Good.
- `{"error":"sign in required"}`: the call reached the function, so JWT verification is **off**. Turn it on (step 3.6) and run the check again.
- A `404` status: the function name is wrong or the deploy did not finish.

## 5. Tell Claude it is deployed

Then Claude runs the live test (the second half of gate G5), which this phase did not run: Compose in Preview 1 with each of the three sample prompts, press-to-playing time, safety verdicts and the logs. Claude does not change the function or the secrets.

Each call writes exactly one log line (**Edge Functions** → `choreograph` → **Logs**), for example:

```json
{"status":200,"latencyMs":4210,"promptLength":74}
```

The function never logs the prompt text, tokens or keys.

## If the live test falls back

The Lens log shows why, for example `[Choreograph] failed in 812 ms: FunctionsHttpError 401: … (sign in required)`. The text in round brackets is the function's own short error.

**Measured on 2026-12-02:** Snap Cloud replaces the body of a **502 or 504** answer with its own page, so for those two statuses the Lens sees only `[body: error code: 502]` or `[body: error code: 504]`, never the function's reason. 4xx bodies arrive unchanged (the forced failure shows `{"code":"NOT_FOUND",…}`). For a 502, the function's own reason (one of `model error N`, `model returned no usable show`, `model unreachable`) is currently not visible anywhere: the function's log line carries only status, latency and prompt length. A 504 about 15 s after the call is the function's own `model timed out`.

Also measured: a signed-in Snapchat user's token passes the platform's "Verify JWT with legacy secret" check (the calls reached the function and got its 502/504), so verification can stay on.

| Lens log says | Meaning | What to do |
|---|---|---|
| `404` | No function named `choreograph` | Check the name and that the deploy finished (step 3) |
| `401` or `(sign in required)` | The call had no valid signed-in user token | Check that Snapchat sign-in works in the preview (`[Choreograph] signed in`) |
| `500 (function is not configured)` | `GEMINI_API_KEY` is missing | Set the secret (step 2); no redeploy is needed |
| `502 (model error 400)` | Gemini rejected the request | Check the spelling of `GEMINI_MODEL`; if that is right, set `GEMINI_THINKING_LEVEL` to `off` |
| `502 (model error 403)` | The key is invalid or not allowed for the model | Create a new key in AI Studio and replace the secret |
| `502 (model error 429)` | Quota or rate limit | Wait, or check the quota in AI Studio |
| `502 (model returned no usable show)` | The answer had no usable scenes | Try again. If it repeats, tell Claude |
| `502 (model unreachable)` | The function could not reach Gemini | Try again; if it repeats, check the Edge Function logs |
| `504 (model timed out)` | Gemini took longer than 15 s | Try again (the first call after a deploy can be slow) |
| `timeout after 20 s` | No answer within the Lens's 20 s limit | Check the network, then try again |

In every case the Lens plays Opening and says `AI unavailable · playing Opening`, so the demo never depends on the network.

## What is where

- Function: `supabase/functions/choreograph/index.ts`. It validates and clamps the model's answer on the server; `tools/edge-tests.ts` checks that every spec it returns passes the Lens validator unchanged.
- Lens client: `Assets/_Prototype/Scripts/Lens/ChoreographClient.ts`. Snapchat sign-in only (no anonymous sign-in), a 20 s overall timeout, and a second validation of the answer.
- Only the publishable key is in the Lens, in the SupabaseProject asset. The Gemini key exists only as a Snap Cloud secret.
