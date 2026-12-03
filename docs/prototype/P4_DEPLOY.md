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
- Fallback model `gemini-3.5-flash-lite` (checked 2026-12-03 on aistudio.google.com/docs/models/gemini-3.5-flash-lite): "Stable", free tier input and output "Free of charge" (no end date stated), structured output and thinking supported. Its thinking levels are `minimal` (default), `medium` and `high`; it does not accept `low`.
- `gemini-3.8-flash` does not accept `minimal`; its lowest level is `low`.
- Since 2026-12-03 the models swap roles (Haval's decision after live test 2, where `gemini-3.5-flash-lite` answered every AI show): `gemini-3.5-flash-lite` is the primary at `minimal`, and `gemini-3.8-flash` is the fallback at `low`. The code defaults are unchanged; the secrets in step 2 set the new roles.
- Free-tier limits you measured on this key for `gemini-3.8-flash`: 5 requests per minute, 250K tokens per minute, 20 requests per day. `gemini-3.5-flash-lite` has its own limits; check them in AI Studio. One Compose can use up to 3 requests (try, retry, fallback): with the secrets in step 2, up to 2 on `gemini-3.5-flash-lite` and at most 1 on `gemini-3.8-flash`.

## 2. Set the secrets

Dashboard: project `skycue` → **Edge Functions** → **Secrets** (sometimes shown as "Manage secrets").

Set exactly these five secrets (updated 2026-12-03):

| Name | Value | What it does |
|---|---|---|
| `GEMINI_API_KEY` | your key from step 1 | Required. Never paste it anywhere else |
| `GEMINI_MODEL` | `gemini-3.5-flash-lite` | The primary model (the code default is `gemini-3.8-flash`, so this secret is needed) |
| `GEMINI_THINKING_LEVEL` | `minimal` | Thinking level for `GEMINI_MODEL` only. Required with this model: the code default `low` is not accepted by `gemini-3.5-flash-lite` |
| `GEMINI_FALLBACK_MODEL` | `gemini-3.8-flash` | The model tried once when `GEMINI_MODEL` answers 503 or 429 twice. `off` turns the fallback off |
| `GEMINI_FALLBACK_THINKING_LEVEL` | `low` | New. Thinking level for the fallback model only. Unset sends no thinking config, so the fallback would use its own default |

Type the names and values exactly as shown: names in capitals, values in lower case, no quotes or spaces. Save.

## 3. Deploy the function

1. Dashboard: **Edge Functions** → **Deploy a new function** → **Via Editor**.
2. Name the function `choreograph`.
3. Delete all the template code in the editor.
4. Open `supabase/functions/choreograph/index.ts` in the repo, copy **the whole file**, and paste it into the editor.
5. Click **Deploy** and wait until the function shows as active.
6. Open the function's **Details** (or Settings) and check that **JWT verification** ("Enforce JWT verification" / "Verify JWT") is **on**. Spec section 8 requires it: only signed-in Snap users may call the function. The function also rejects any token whose role is not `authenticated`, as a second layer.

### Redeploy for the logo shape (P6, 2026-12-03)

The function code changed: the shape vocabulary gains `"logo"` (the SKYCUE mark), in the response schema and in the system instruction. No secret changes: the five secrets in the step 2 table stay exactly as they are.

Until you redeploy, the deployed function never returns `"logo"` (it does not know the word), and the Lens accepts that, so nothing breaks; the AI just cannot choose the mark.

1. Dashboard: project `skycue` → **Edge Functions** → open `choreograph`.
2. Open its code editor (the **Code** tab, or **Edit**).
3. Select all the code in the editor and delete it.
4. Open `supabase/functions/choreograph/index.ts` in the repo, copy **the whole file**, paste it, and click **Deploy**. Wait until it shows as active.
5. Check that JWT verification is still **on** ("Verify JWT with legacy secret").
6. Run the step 4 check below again (expect `401`, no key used, Gemini not reached).
7. Tell Claude it is redeployed. Do not run Compose yourself first. No live test is planned for this change; `tools/edge-tests.ts` checks the new word in the schema and the instruction.

Swapping the mark's design later does **not** need a redeploy: the function only names the shape, and the Lens draws it from `Assets/_Prototype/Logo/skycue-mark.svg` (replace the file, then `npx tsx tools/bake-presets.ts`).

### Redeploy for the fallback thinking level (2026-12-03, after live test 2)

The code changed again: it now reads `GEMINI_FALLBACK_THINKING_LEVEL`. The new secrets only take effect with the new code, so do both.

1. Dashboard: project `skycue` → **Edge Functions** → **Secrets**. Set or change the five secrets in the step 2 table to exactly those values. `GEMINI_API_KEY` stays as it is. Save.
2. **Edge Functions** → open `choreograph` → its code editor (the **Code** tab, or **Edit**).
3. Select all the code in the editor and delete it.
4. Open `supabase/functions/choreograph/index.ts` in the repo, copy **the whole file**, paste it, and click **Deploy**. Wait until it shows as active.
5. Check that JWT verification is still **on** ("Verify JWT with legacy secret").
6. Run the step 4 check below again (expect `401`, no key used, Gemini not reached).
7. Tell Claude it is redeployed. Do not run Compose yourself first. After the first live call, the log line's `model` should read `gemini-3.5-flash-lite` (or `gemini-3.8-flash` when the fallback answered).

If a later log line shows `model_http_400` with the fallback in `trail` (three attempts), set `GEMINI_FALLBACK_THINKING_LEVEL` to `off` (no redeploy needed for a secret change).

### Redeploy after a code change (live test 1 fix, 2026-12-03)

The function code changed (retry, fallback model, richer log line). The secrets you already set stay as they are; `GEMINI_FALLBACK_MODEL` is optional and can stay unset.

1. Dashboard: project `skycue` → **Edge Functions** → open `choreograph`.
2. Open its code editor (the **Code** tab, or **Edit**).
3. Select all the code in the editor and delete it.
4. Open `supabase/functions/choreograph/index.ts` in the repo, copy **the whole file**, paste it, and click **Deploy**. Wait until it shows as active.
5. Check that JWT verification is still **on** ("Verify JWT with legacy secret", as for live test 1).
6. Run the step 4 check below again (expect `401`, no key used, Gemini not reached).
7. Tell Claude it is redeployed. Do not run Compose yourself first: each Compose can spend up to 3 of the 20 daily requests.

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

Each call writes exactly one log line (**Edge Functions** → `choreograph` → **Logs**), for example a success on the fallback after two overloaded answers:

```json
{"status":200,"latencyMs":6210,"promptLength":74,"reason":"ok","finishReason":"STOP","attempts":3,"trail":["model_http_503","model_http_503","ok"],"model":"gemini-3.5-flash-lite"}
```

The fields are: status, latency, prompt length, a fixed reason code, Gemini's `finishReason` (a name from Gemini's fixed list, or `UNRECOGNIZED`, or `null` when there was none), the attempt count, each attempt's fixed code (`trail`) and the id of the model that answered last. The function never logs the prompt text, tokens, keys or any Gemini response text. A line reading `{"status":…,"reason":"log_redacted"}` means the last guard caught a secret or the prompt in the line and dropped it; tell Claude.

## If the live test falls back

The Lens log shows why, for example `[Choreograph] failed in 812 ms: FunctionsHttpError 401: … (sign in required)`. The text in round brackets is the function's own short error.

**Measured on 2026-12-02:** Snap Cloud replaces the body of a **502 or 504** answer with its own page, so for those two statuses the Lens sees only `[body: error code: 502]` or `[body: error code: 504]`, never the function's reason. 4xx bodies arrive unchanged (the forced failure shows `{"code":"NOT_FOUND",…}`). After the redeploy with the live test 1 fix (below), the reason for a 502 or 504 is the `reason` field of the function's log line (and `trail` shows every attempt). AI Studio's usage page showed the cause of live test 1: all 5 requests reached Gemini and got **503 ServiceUnavailable** (model overloaded).

Also measured: a signed-in Snapchat user's token passes the platform's "Verify JWT with legacy secret" check (the calls reached the function and got its 502/504), so verification can stay on.

| Lens log says | Meaning | What to do |
|---|---|---|
| `404` | No function named `choreograph` | Check the name and that the deploy finished (step 3) |
| `401` or `(sign in required)` | The call had no valid signed-in user token | Check that Snapchat sign-in works in the preview (`[Choreograph] signed in`) |
| `500 (function is not configured)` | `GEMINI_API_KEY` is missing | Set the secret (step 2); no redeploy is needed |
| `502` or `504` | The function could not get a usable show from Gemini | Read the `reason` in the function's log line (table below) |
| `timeout after 20 s` | No answer within the Lens's 20 s limit | Check the network, then try again |

For a 502 or 504, the function's log line says why:

| Log `reason` | Meaning | What to do |
|---|---|---|
| `model_http_400` | Gemini rejected the request | Check the spelling of `GEMINI_MODEL` and `GEMINI_THINKING_LEVEL`; if `trail` shows it on the fallback (3 attempts), check `GEMINI_FALLBACK_MODEL` and `GEMINI_FALLBACK_THINKING_LEVEL`. Otherwise set the matching thinking secret to `off` |
| `model_http_403` | The key is invalid or not allowed for the model | Create a new key in AI Studio and replace the secret |
| `model_http_503` / `model_http_429` after 3 attempts | Both models overloaded, or quota used up (429) | Wait; check today's usage for both models in AI Studio (20 requests per day on `gemini-3.8-flash`) |
| `model_http_503` after 1 or 2 attempts | Not enough of the 15 s budget left to try again | Try again later |
| `no_answer` | Gemini sent no answer text; see `finishReason` (for example `SAFETY`) | Try another prompt; tell Claude |
| `invalid_json` | The answer was not JSON; see `finishReason` (`MAX_TOKENS` means it was cut off) | Tell Claude |
| `no_usable_show` | The answer had no usable scenes | Try again. If it repeats, tell Claude |
| `model_unreachable` | The function could not reach Gemini | Try again |
| `model_timeout` | The 15 s budget ran out | Try again (the first call after a deploy can be slow) |

In every case the Lens plays Opening and says `AI unavailable · playing Opening`, so the demo never depends on the network.

## What is where

- Function: `supabase/functions/choreograph/index.ts`. It validates and clamps the model's answer on the server; `tools/edge-tests.ts` checks that every spec it returns passes the Lens validator unchanged.
- Lens client: `Assets/_Prototype/Scripts/Lens/ChoreographClient.ts`. Snapchat sign-in only (no anonymous sign-in), a 20 s overall timeout, and a second validation of the answer.
- Only the publishable key is in the Lens, in the SupabaseProject asset. The Gemini key exists only as a Snap Cloud secret.
