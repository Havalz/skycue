# SKYCUE prototype report (P5)

Date: Dec 3, 2026. Lens Studio 5.25 (SPECS 27 simulation, Interactive), Preview 1 on **Evening Room**, development Mac with Lens Studio in front. Spec: `docs/PROTOTYPE_SPEC.md` (v1, last updated before P5). Gemini was not called in P5. The live AI numbers come from P4 live test 3 (BUILD_LOG, Dec 3).

Labels:
- **logic proven** means shown by core tests, LEAF scenarios, logger output or preview state that was actually read.
- **feel unproven** means it needs real SPECS hardware (comfort, readability, sound direction, device cost).

---

## 1. Gate table

| Gate | Pass when | Result | Numbers | Label |
|---|---|---|---|---|
| **G1 Look** | Haval approves the screenshots, and nothing relies on dark content. | **Pass, pending re-approval in Evening Room.** Approved "for now" in P1b. The P5 shots are retaken in Evening Room. | Additive glow only: dot 0.55 cm, core 0.30, halo 0.55, falloff 1.6. The venue is light lines and the UI uses token colors. See `p5-start-pose.png`, `p5-opening-sun/heart/hello.png` and `p5-ai-prompt3-air.png`. | logic proven (additive, no dark content); feel unproven (waveguide look) |
| **G2 Performance** | p50 and p95 frame and script time are reported for N = 150, 300 and 500, and N = 300 has headroom. | **Pass on the Mac preview.** | P1 benchmark (renderer B, every drone moving every frame). Lens CPU p50 / p95: 150 = 1.86 / 2.55 ms, **300 = 2.55 / 3.40 ms**, 500 = 3.43 / 4.01 ms. Script: 0.46 / 0.63, 0.53 / 0.75, 0.62 / 0.76 ms. All about 45 fps, the preview cap. P5 Opening trace (300 drones, 12 s): Lens CPU 2.84 / 4.91 ms, script 0.55 / 0.92 ms, 45.1 fps, interval p50 21.9 / p95 23.9 / max 55.4 ms, 0 frames over 100 ms. | logic proven (Mac); feel unproven (device CPU and GPU unmeasured) |
| **G3 Motion** | Haval approves a short capture, and compile time is measured. | **Compile measured. Haval's motion approval is not recorded** in BUILD_LOG (the P2 capture was stepped stills). | Presets are baked, so `start()` blocks 5.4–7.0 ms with no compile. AI compose is staged at a 20 ms per-frame budget. Compose to playing: prompt 1 = 1.6–1.7 s, prompt 2 = 2.27 s, prompt 3 = 3.59–3.66 s (379 frames, 2.65 s of compute). Smoothstep segments. | logic proven (timing); feel unproven (motion reading) |
| **G4 Safety** | Celebration has ≥ 1 issue before the fix and 0 after, and the Crossfire speed issue is fixed. | **Pass.** | Celebration: 3 density issues, worst 0.10 m at 54.75 s, card "Too dense / 0.1 m apart / min 1.5 m". After Respace: **0 issues**, closest pass 1.58 m (1.5849), card "Fixed / Closest 1.58 m / 69 of 300 lit". Crossfire: "60 m/s / max 5 m/s". After Slow down: **0 issues**, "Peak 4.8 m/s / show +23 s". AI fixtures: prompt 1 Fix all · 2 → 0, prompt 2 Fix all · 3 → 0, prompt 3 Fix all · 6 → 0. A fix that cannot clear everything shows "Partly fixed / 2 issues left / 0.1 m apart". | logic proven; feel unproven (conflict tone direction, ripple) |
| **G5 AI** | A valid AI show arrives in under 20 s, a forced failure plays Opening, and no secret is in the Lens or the repo. | **Pass** (live half in P4 live test 3; fallback re-run in P5). | Live (P4): 3 of 3 valid shows in 4.26–7.71 s from press to playing, primary model, 0 validator changes. P5 `ai-fallback`: 404 after 4.28 s, then Opening plays with "AI unavailable / playing Opening" (`p5-fallback.png`). `ai-live` in mode `fail`: pass. Secret scan in P5 (`AIza…`, `sk-…`, `service_role`, JWT shapes): 0 hits. | logic proven; feel unproven (network on device) |
| **G6 Comfort** | From the start pose the venue, the show volume and the console fit inside the view, text is readable and the console is reachable. | **Pass** (Evening Room, start pose −12°). | Camera view 32.3 × 36.6°. Venue plus show span 23.7 × 24.2°. Gaze window −18.3 to −5.9°, so the margins are −6.3 / +6.1 (target ±5). Console 21 × 10.5 cm at 96.3 cm, tilt 26.6°: it covers nothing (2.4° below the plaque), is fully visible from −44.9° to −14.5°, and at −20° spans h −7.5 to 5.1° and v −12.8 to −6.6°. Card corners at −20°: 13.3 / 13.4° and prompt card 14.7 / 14.8° (limit 16.0 × 18.5°). Labels: 1.143 cm cap = 0.68°. Reach: `console-reach-ik` pass (far-field ray). | logic proven (geometry); feel unproven (readability, reach, comfort) |

### P5 decisions (before the phase)

| Decision | Result | Label |
|---|---|---|
| **1. Two-frame load, no frame over 50 ms** | **Pass, about 4 ms margin.** 9 loads measured with Lens Studio in front: load step 0.4–1.6 ms. Start step on a later frame (framesApart > 0 every time): prompt 3 = 46.0, 43.9, 44.8 and 38.8 ms; prompt 2 = 27.8 and 25.9 ms; prompt 1 = 14.8 ms; Celebration = 9.8 ms. The start step is almost all the swell `play()` (engine audio call, 38.2 ms of the 38.8 ms). 0 of 9 over 50 ms. | logic proven (Mac) |
| **Frame rule, whole compose** | **Pass.** Our largest chunk is 40.2–40.7 ms. The most chunk time in one frame is 45.2–49.0 ms. The longest real frame with an engine pause is 78.8 ms, under 100. Trace after the Lens reset: 995 frames, 0 over 100 ms, 10 over 50 ms. | logic proven (Mac) |
| **2. Evening Room in Preview 1, fit check from the start pose** | **Pass** (G6 numbers above). There are no third-party marks in Evening Room (the previous Evening Outdoor plaza had a storefront sign). | logic proven |
| **3. Card numbers never round to the limit** | **Pass.** Distances round down and speeds round up. Within 0.1 of the limit, the value and the limit both show two decimals. The prompt 2 card reads "1.45 m apart / min 1.50 m" (`p5-ai-prompt2-issue.png`). Core tests include a 20,000-case property test: the shown value never reaches the limit. | logic proven |

---

## 2. Evidence

**Core and edge tests** (`npx tsx`):
- `tools/core-tests.ts`: **479 passed, 0 failed**. This adds the card-number rule (spec example, boundaries, float32 noise, the property test, safe results) and the third AI fixture (prompt 2: 74 → 89 s, 0 issues in 1 round).
- `tools/edge-tests.ts`: **100 passed, 0 failed**.

**LEAF in Preview 1**, final code. All 12 registered scenarios ran.

| Scenario | Result | Key numbers |
|---|---|---|
| opening-plays | PASS | played 2.51 s, "Takeoff", 0:02 / 1:18, ticks +2 |
| scrub-pauses | PASS | paused mid-drag at 18.08 s, resumed to 36.27 s, released at the end 78.00 s |
| console-buttons | PASS | 4 presses, 4 ticks, dimmed to 0.50, 1.00 on hover |
| console-reach-ik | PASS | far-field ray reaches every target |
| system-events | PASS | pause and resume; throttle Full → Medium → High → Full |
| celebration-conflict-respace | PASS | numbers in G4; two-frame load: load and start each < 50 ms, on different frames |
| crossfire-slowdown | **1 FAIL, then PASS** | The first run timed out ("staged compile did not finish", 8 s `prepared()` limit): 764 frames for 208 ms of compute after one 22.2 ms check chunk pushed the slowest-chunk prediction over the budget. The rerun took 32 frames, 795 ms. See open issue 3. |
| check-hold | PASS | held at 35.000 s, card at 36.00 s, "Fixed / Closest 1.57 m / show +22 s", longest frame 44.7 ms |
| partly-fixed | PASS (check and screenshot phases) | "Partly fixed / 2 issues left / 0.1 m apart" (worst 0.1995 m, rounded down), ring on the worst, no stop again |
| ai-fallback | PASS | 404 after 4.28 s, Opening plays, no Gemini call |
| ai-live | PASS in mode `fail` only | live mode not run (it calls Gemini) |
| fix-all | PASS ×3 prompts (plus 4 screenshot runs) | prompt 1: Fix all · 2, 75 → 79 s, "Closest 1.52 m / show +4 s". Prompt 2: Fix all · 3, 74 → 89 s, "Fixed / Closest 1.57 m / show +15 s". Prompt 3: Fix all · 6, 80 → 102 s, Fix all ready 10.1 s. 0 "Checking…" holds. |

**Logger:** 0 errors. The only warnings come from packages or the engine:
- UIKit `capitilizationOverride` deprecated (2 lines)
- depth-format fallback
- SceneMaterialBatcher notices, including "batching retries exhausted" for `CursorVisual` and the prompt card text

**Perf traces:** summary in `docs/prototype/p5-traces.json`. The raw traces (38 and 50 MB) are not in the repo.
- Opening: 45.1 fps, Lens CPU p95 4.91 ms, script p95 0.92 ms.
- Fix all, prompt 3: script p95 19.6 ms (the 20 ms staged budget by design). After the Lens reset, the longest frame is 78.8 ms and none is over 100 ms.

**Screenshots** (Evening Room, `docs/prototype/`):

| File | View | What it shows |
|---|---|---|
| `p5-start-pose.png` | −12° | pad, venue and console |
| `p5-opening-sun.png`, `p5-opening-heart.png`, `p5-opening-hello.png` | −12° | Opening in the air |
| `p5-ai-prompt3-air.png` | −12° | AI show in the air, no card, no banner |
| `p5-celebration-issue.png`, `p5-celebration-fixed.png` | −20° | ring, leader, card; then Fixed |
| `p5-ai-prompt2-issue.png`, `p5-ai-prompt2-fixed.png` | −20° | "1.45 m apart / min 1.50 m" and Fix all · 3; then Fixed |
| `p5-partly-fixed.png` | −20° | dev preset; the LEAF banner is visible at the top |
| `p5-composing.png`, `p5-fallback.png` | −20° | prompt card |
| `p5-fit-start-gaze-12.png`, `p5-fit-console-gaze-20.png` | −12° / −20° | FitCheck overlay |

---

## 3. Design QA (final)

| Item | Result | Evidence |
|---|---|---|
| All colors from tokens, no inline or dark colors | **Pass** | A grep finds no color literal outside `Tokens.ts` and the theme. The 3 `vec4(0,0,0,1)` in `SafetyView` are reused buffers, filled by `Theme.lightInto(token)`. |
| Recede by intensity or opacity, never by darkening | **Pass** | Console auto-dim to 0.50 opacity (LEAF). Chips and Compose recede to 50 % opacity during an issue. Throttle lowers glow intensity. |
| Text sizes, weight ≥ 500, tabular numerals | **Pass** | Label cap 1.143 cm = 0.68° at 96.3 cm. `weightBody` 500. Rethink Sans has tabular digits by default. Card widened to 13.5 cm so "Closest 1.58 m" (11.2 cm) fits in the 11.5 cm inner width without shrinking. |
| ≤ 6 targets visible, primary ≥ 3 cm | **Pass, at the limit** | 6 targets: play and restart 3 cm, slider with a 1.5 cm knob, chips, Compose 3 cm. During an issue the fix button is 3 cm and the chips and Compose recede with `inputPaused`. |
| One accent per view, red only for safety | **Pass** | In the screenshots, red appears only on the conflict ring, the issue headline and the timeline tick. The cue line is the one accent. The Partly fixed headline uses warn. |
| Every press: pressed state, sound and status within 100 ms | **Pass (logic); timing not measured this phase** | `console-buttons`: 4 presses, 4 ticks, the same frame as the press. The 100 ms figure was not timed in P5. |
| From the start pose, everything needed is in view | **Pass** | Fit check (G6). The card and prompt card are in view at −20°. |
| Motion uses theme durations and smoothstep | **Pass** | The fades are 180 ms smoothstep. The ripple is 600 ms. Easing calls are `smoothstep` in SafetyView, ConsoleUI, PromptCard and SwarmRenderer. |

---

## 4. Open issues

1. **The swell sets the start-frame margin.** The start step peaks at 46.0 ms (prompt 3), about 4 ms under the limit, and almost all of it is the engine audio `play()` of a 4.2 s stereo 740 KB swell. Idle warm-up takes 31.5–53.9 ms. Options:
   - (a) a shorter mono swell
   - (b) start the swell one frame after playback starts
2. **Single-chunk spikes.** One check chunk took 40.7 ms (a 49.0 ms frame), and one assignment cost chunk took 40.2 ms. Both are under 50 ms, but the prediction from the slowest chunk of each stage does not bound a single new chunk.
3. **crossfire-slowdown flake** (1 of 2 runs). One 22.2 ms check chunk raised the stage prediction above the 20 ms budget. The job then ran one tiny chunk per frame: 764 frames for 208 ms of compute, past the 8 s test limit. This rule predates P5 (spec section 5). A decay or per-chunk-size prediction would fix it.
4. **Status row decimals.** The status row keeps one decimal ("Safe · closest pass 1.5 m" for 1.53 m). Decision 3 covers card numbers only, so the safe status reads as exactly the limit.
5. **Compose time for heavy AI shows.** Prompt 3 is playing at 3.6 s, but Fix all is ready at about 10 s. With the 3–9 s network call, press to Fix all can approach 20 s. Playback starts early, so the user is not blocked.
6. **Card width** went from 12.5 to 13.5 cm for the two-decimal numbers. The card edge at −20° is 13.4° against 16.0°.
7. **Evening Room:** the venue floats just above the coffee table (since P1b).
8. **LEAF reaches into a private API.** `fix-all` (new `air` phase and the overlay hide) and `ai-live` both use LEAF's private `Logger.overlay`. Dev only. `partly-fixed` does not hide the banner.
9. **Background throttling.** The final refresh before the save ran with Lens Studio behind another app. `start()` blocked 157.5 ms instead of 5.4–7.0 ms, Celebration hydrated in 123.6 ms instead of 2.8 ms, and the swell warmed in 146.1 ms. This is the macOS background throttling seen in P4. Every P5 measurement above was taken with Lens Studio in front. A recording must also be made with Lens Studio in front.
10. The raw Perfetto traces are not in the repo (size). The Phase 1 auto-detect called the capture "mobile, low confidence"; the numbers were taken from track 0 directly.
11. **feel unproven on SPECS hardware:**
    - frame costs on the device CPU and GPU (about 300 draw calls)
    - text readability at 0.68°
    - the conflict tone direction
    - the ripple and pulse
    - console reach by hand
    - System Menu pause and throttle with real OS events
12. **G3 motion approval** is not recorded in BUILD_LOG.

---

## 5. Recommendation for the submission build

**Keep (promote as is):**
- The pure core in `Core/`: ShowSpec validation and clamps, Compiler, LAPJV, Safety (spatial hash), Fixes (Respace, Slow down, Fix all, Partly fixed), baked presets, and the card-number rule. These are deterministic and covered by 479 tests.
- The ShowPlayer staged job with the two-frame load and the frame rule.
- One-object-per-drone SwarmRenderer (renderer B).
- ConsoleUI layout, the SafetyView ring, leader and card, and the PromptCard.
- The `choreograph` Edge Function with retry, fallback model and fixed reason codes; ChoreographClient with the hard-coded Opening fallback.
- Evening Room as the demo scene, the −12° start pose and the 105 cm stage.

**Polish before the recording:**
- Swell start (open issue 1), the chunk prediction (2, 3) and the status row rounding (4). Each needs Haval's decision first.
- Seat the venue on the coffee table (7).
- A real-time preview recording of Opening and one AI compose with Fix all, so G3 can be approved from motion, not stills.
- A first on-device check of readability, tone direction and cost before the final cut.

**Remove before release** (ask first; nothing has been deleted):
- `_DevTest` objects and `Assets/_DevTests/`: SignIn, ThemePreview, FitCheck, CompileBench, ShowDriver, LeafIndex and the LEAF scenarios.
- The LEAF package, the `LEAF Plugin Bridge` object and `leaf_plugin_settings.json`.
- `AiPreviewAgentInspect.lspkg`, per the project rules.
- Dev flags in product code: `ShowPlayer.devPresets` (the Crossfire presets) and `ConsoleUI.devForceAiFailure` (the missing-function name). Both are off by default, but they still ship code.
- `tools/fixtures/*.json` can stay in the repo (not in the Lens), as test data.
