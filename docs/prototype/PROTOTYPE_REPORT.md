# SKYCUE prototype report (P5)

Date: Dec 3, 2026. Lens Studio 5.25 (SPECS 27 simulation, Interactive), Preview 1 on **Evening Room**, development Mac with Lens Studio in front. Spec: `docs/PROTOTYPE_SPEC.md` (v1, last updated before P5). Gemini was not called in P5. The live AI numbers come from P4 live test 3 (BUILD_LOG, Dec 3).

**Updated after the P5 decisions (P5r), Dec 3, 2026:** a shorter mono swell, a moving-average chunk planner, the number rule for every UI number, and the venue on the Evening Room coffee table. See "Decisions after P5" below. Gemini was not called in P5r either.

**Updated after the P5 review (P5t), Dec 3, 2026:** takeoff and landing play at 4x, and a typed prompt ("Your idea") through the system keyboard. See "Decisions after the P5 review" below. Gemini was not called; the typed prompt is proven with a mocked response.

Labels:
- **logic proven** means shown by core tests, LEAF scenarios, logger output or preview state that was actually read.
- **feel unproven** means it needs real SPECS hardware (comfort, readability, sound direction, device cost).

---

## 1. Gate table

| Gate | Pass when | Result | Numbers | Label |
|---|---|---|---|---|
| **G1 Look** | Haval approves the screenshots, and nothing relies on dark content. | **Pass, pending re-approval in Evening Room.** Approved "for now" in P1b. The P5 shots are retaken in Evening Room; P5r moves the venue onto the coffee table (`p5r-venue-after-start.png`), where a record sleeve now lies under it. | Additive glow only: dot 0.55 cm, core 0.30, halo 0.55, falloff 1.6. The venue is light lines and the UI uses token colors. See `p5-start-pose.png`, `p5-opening-sun/heart/hello.png` and `p5-ai-prompt3-air.png`. | logic proven (additive, no dark content); feel unproven (waveguide look) |
| **G2 Performance** | p50 and p95 frame and script time are reported for N = 150, 300 and 500, and N = 300 has headroom. | **Pass on the Mac preview.** | P1 benchmark (renderer B, every drone moving every frame). Lens CPU p50 / p95: 150 = 1.86 / 2.55 ms, **300 = 2.55 / 3.40 ms**, 500 = 3.43 / 4.01 ms. Script: 0.46 / 0.63, 0.53 / 0.75, 0.62 / 0.76 ms. All about 45 fps, the preview cap. P5 Opening trace (300 drones, 12 s): Lens CPU 2.84 / 4.91 ms, script 0.55 / 0.92 ms, 45.1 fps, interval p50 21.9 / p95 23.9 / max 55.4 ms, 0 frames over 100 ms. | logic proven (Mac); feel unproven (device CPU and GPU unmeasured) |
| **G3 Motion** | Haval approves a short capture, and compile time is measured. | **Compile measured. Haval's motion approval is not recorded** in BUILD_LOG (the P2 capture was stepped stills). | Presets are baked, so `start()` blocks 5.4–7.0 ms with no compile. AI compose is staged at a 20 ms per-frame budget. Compose to playing: prompt 1 = 1.6–1.7 s, prompt 2 = 2.27 s, prompt 3 = 3.59–3.66 s (379 frames, 2.65 s of compute). P5r with the moving-average planner: prompt 1 = 0.61 s, prompt 2 = 1.11–1.16 s, prompt 3 = 1.40–1.43 s (129–132 frames, 2.54–2.59 s of compute). Smoothstep segments. | logic proven (timing); feel unproven (motion reading) |
| **G4 Safety** | Celebration has ≥ 1 issue before the fix and 0 after, and the Crossfire speed issue is fixed. | **Pass.** | Celebration: 3 density issues, worst 0.10 m at 54.75 s, card "Too dense / 0.1 m apart / min 1.5 m". After Respace: **0 issues**, closest pass 1.58 m (1.5849), card "Fixed / Closest 1.58 m / 69 of 300 lit". Crossfire: "60 m/s / max 5 m/s". After Slow down: **0 issues**, "Peak 4.8 m/s / show +23 s". AI fixtures: prompt 1 Fix all · 2 → 0, prompt 2 Fix all · 3 → 0, prompt 3 Fix all · 6 → 0. A fix that cannot clear everything shows "Partly fixed / 2 issues left / 0.1 m apart". | logic proven; feel unproven (conflict tone direction, ripple) |
| **G5 AI** | A valid AI show arrives in under 20 s, a forced failure plays Opening, and no secret is in the Lens or the repo. | **Pass** (live half in P4 live test 3; fallback re-run in P5). | Live (P4): 3 of 3 valid shows in 4.26–7.71 s from press to playing, primary model, 0 validator changes. P5 `ai-fallback`: 404 after 4.28 s, then Opening plays with "AI unavailable / playing Opening" (`p5-fallback.png`). `ai-live` in mode `fail`: pass. Secret scan in P5 (`AIza…`, `sk-…`, `service_role`, JWT shapes): 0 hits. | logic proven; feel unproven (network on device) |
| **G6 Comfort** | From the start pose the venue, the show volume and the console fit inside the view, text is readable and the console is reachable. | **Pass** (Evening Room, start pose −12°; P5r: same numbers with the eye 40 cm above the coffee table, re-measured with FitCheck). | Camera view 32.3 × 36.6°. Venue plus show span 23.7 × 24.2°. Gaze window −18.3 to −5.9°, so the margins are −6.3 / +6.1 (target ±5). Console 21 × 10.5 cm at 96.3 cm, tilt 26.6°: it covers nothing (2.4° below the plaque), is fully visible from −44.9° to −14.5°, and at −20° spans h −7.5 to 5.1° and v −12.8 to −6.6°. Card corners at −20°: 13.3 / 13.4° and prompt card 14.7 / 14.8° (limit 16.0 × 18.5°). Labels: 1.143 cm cap = 0.68°. Reach: `console-reach-ik` pass (far-field ray). | logic proven (geometry); feel unproven (readability, reach, comfort) |

### P5 decisions (before the phase)

| Decision | Result | Label |
|---|---|---|
| **1. Two-frame load, no frame over 50 ms** | **Pass, about 4 ms margin.** 9 loads measured with Lens Studio in front: load step 0.4–1.6 ms. Start step on a later frame (framesApart > 0 every time): prompt 3 = 46.0, 43.9, 44.8 and 38.8 ms; prompt 2 = 27.8 and 25.9 ms; prompt 1 = 14.8 ms; Celebration = 9.8 ms. The start step is almost all the swell `play()` (engine audio call, 38.2 ms of the 38.8 ms). 0 of 9 over 50 ms. | logic proven (Mac) |
| **Frame rule, whole compose** | **Pass.** Our largest chunk is 40.2–40.7 ms. The most chunk time in one frame is 45.2–49.0 ms. The longest real frame with an engine pause is 78.8 ms, under 100. Trace after the Lens reset: 995 frames, 0 over 100 ms, 10 over 50 ms. | logic proven (Mac) |
| **2. Evening Room in Preview 1, fit check from the start pose** | **Pass** (G6 numbers above). There are no third-party marks in Evening Room (the previous Evening Outdoor plaza had a storefront sign). | logic proven |
| **3. Card numbers never round to the limit** | **Pass.** Distances round down and speeds round up. Within 0.1 of the limit, the value and the limit both show two decimals. The prompt 2 card reads "1.45 m apart / min 1.50 m" (`p5-ai-prompt2-issue.png`). Core tests include a 20,000-case property test: the shown value never reaches the limit. | logic proven |

### Decisions after P5 (P5r)

| Decision | Result | Label |
|---|---|---|
| **1. Shorter mono swell; one frame later only if still over 30 ms** | **Pass, no deferral needed.** New `show_swell_short.wav` (build-sfx: sine open fifth plus a swept noise layer, rise to 1.0 s, 1.5 s, mono, 44.1 kHz, 132 KB, peak 0.95; was 4.2 s stereo, 740 KB). Start step, 8 loads with Lens Studio in front: prompt 3 = 14.2, 11.6, 14.6 ms; prompt 2 = 8.9, 11.8, 11.2 ms; prompt 1 = 13.9 ms; Celebration = 12.1 ms (P5: 38.8–46.0 ms for prompt 3). All under 30 ms, so the swell still plays in the start step, 1 frame after the load. Idle warm-up at start: 20.8–75.7 ms (it is in `OnStart`, before any show plays). The old `show_swell.wav` is kept, unused (not deleted). | logic proven (Mac); feel unproven (the sound itself on device) |
| **2. Moving-average chunk planner** | **Pass.** `Core/ChunkPlanner.ts` predicts each stage class by an exponentially weighted mean (weight 0.3 on the newest chunk); ShowPlayer uses it for the compose job and for an unprepared fix. A new core test replays the crossfireNaive job (2060–2061 chunks, 986 check chunks, per-class times from the P5 log): with one 22.2 ms check chunk at check chunk 225, the old slowest-chunk rule takes **764 frames** (the P5 stall) and the moving average **12**. Over all 986 spike positions the moving average stays at most 15 frames (the old rule exceeds 100 frames at 895 of them). Reverting `predict` to the old rule fails 3 tests (mutation check). `crossfire-slowdown` ×5: **5 of 5 pass**, crossfireNaive 11, 11, 12, 12, 11 frames in 384–399 ms wall (P5 stall: 764 frames, 17 s), with 22.0–25.9 ms single chunks in 3 of the 5 runs. | logic proven |
| **3. The rounding rule for every UI number** | **Pass.** The status row uses the card rule: Opening reads "Safe · closest pass 1.52 m" for 1.5251 m (was "1.5 m", which read as the limit). Bounds excess rounds up like a speed ("2.1 m out" for 2.01 m). Numbers with no limit (time added, AI latency) show one decimal without a trailing `.0` ("Composed by AI · 6 s"). A core test greps ConsoleUI, SafetyView, PromptCard and ComposeFlow for `toFixed`, `Math.round` or a raw number in text: 0 hits. Seen at runtime: the status row reads "Safe · closest pass 1.52 m". | logic proven |
| **4. Venue on the Evening Room coffee table** | **Pass.** Measured in the preview: the table top is at y ≈ −144 cm, centered at (0, −289) cm, about 112 cm across. Moving only the stage there would put it 3.2 m away and 26° down, which fails section 4. Instead the Preview 1 start pose moves: from the reset pose, eye at (0, −104, −184) cm, pitched 12° down. StagePlacement is unchanged and logs `placed at (0.0, -144.0, -289.0) cm; eye (0.0, -104.0, -184.0)`. FitCheck from the new pose gives the P5 numbers exactly: venue and show 23.7 × 24.2°, gaze window −18.3 to −5.9° (−6.3 / +6.1), console covers nothing, fully visible −44.9 to −14.5°, at −20° it spans h −7.5 to 5.1° and v −12.8 to −6.6°. Before and after: `p5r-venue-before-start.png`, `p5r-venue-after-start.png`, `p5r-venue-before-side.png`, `p5r-venue-after-side.png`; overlays `p5r-fit-table-gaze-12.png`, `p5r-fit-table-console-gaze-20.png`. | logic proven (geometry); feel unproven (on a real table, World Query placement is a later build) |

### Decisions after the P5 review (P5t)

| Decision | Result | Label |
|---|---|---|
| **1. Takeoff and landing at 4x, labeled "Takeoff · 4×" / "Landing · 4×"; clock, scrub, evaluate(), the check and every number in real time** | **Pass.** Core `advanceShowTime(show, t, dt)` advances show time by the segment's rate (`Motion.padPlaybackRate` = 4 in takeoff and landing), crossing segment ends exactly; `evaluate()` and the check are untouched (a core test compares them before and after). The check-hold gate is in playback time (0.5 s of playback = 2 s of show time in takeoff). Core tests: 1 s of takeoff = 4 s of show time, a crossing into scene 1, the end clamp, zero and negative dt, a 60 fps run whose total equals scenes + pad / 4. LEAF `opening-plays`: takeoff rate **4.00x** of real time, label "Takeoff · 4×", clock 0:10 / 1:18 after 1 s of playback plus the settle. No new target. | logic proven; feel unproven (whether 4x reads as intended on device) |
| **2. Typed prompt, time-boxed: verify first** | **Verified in Preview 1, then built.** The system keyboard opens from the Lens (`onKeyboardStateChanged` true) and text typed on the Mac keyboard returned key by key ("hello haval", typed by Haval); Done fires `onReturnKeyPressed`; `dismissKeyboard` closes it. The headless preview never opens it, and Lens Studio's injected keys do not reach it. Design (Haval's choice): Compose opens a chooser in the prompt card slot (`Next: Wedding`, **Use sample**, **Your idea**); the chips recede with `inputPaused`, so exactly 6 targets stay live. Your idea opens the keyboard; the card follows the typing; Done sends the cleaned text (at most 280 characters, the server's own rule) through the same call, checks and fallback. LEAF `typed-prompt` with a mocked response (`ChoreographClient.devMock`, no network): 6 live targets, chips paused at 50 %, Compose closes the chooser and the show plays on; the keyboard requested and shown by the system; a system close and an empty Done go back to the chooser; a 65-character idea sent exactly and shown whole on the composing card; the mocked AI show playing 0.62 s after Done; 320 characters sent as 280, the card shows the start with "…"; **0 Gemini calls**. Screenshots: `p5t-chooser.png`, `p5t-typing.png`. | logic proven (Preview, mocked AI); feel unproven (the AR keyboard itself renders only on device; a live typed call to Gemini was not made) |

---

## 2. Evidence

**Core and edge tests** (`npx tsx`):
- P5r: `tools/core-tests.ts` **490 passed, 0 failed** (new: the chunk planner section and the status row, bounds and AI copy checks); `tools/edge-tests.ts` **100 passed, 0 failed**. Presets re-baked after the `Tokens.ts` change (hash `f35e76f4…`, 113.3 KB; only the hash lines changed).
- P5: `tools/core-tests.ts`: **479 passed, 0 failed**. This adds the card-number rule (spec example, boundaries, float32 noise, the property test, safe results) and the third AI fixture (prompt 2: 74 → 89 s, 0 issues in 1 round).
- `tools/edge-tests.ts`: **100 passed, 0 failed**.

**LEAF in Preview 1, P5r** (final code, new start pose, Lens Studio in front, serial runs, no Gemini). All 12 registered scenarios pass; 3 runs failed first and passed on rerun:

| Scenario | Result | Key numbers |
|---|---|---|
| opening-plays | PASS | played 2.51 s, "Takeoff", 0:02 / 1:18, ticks +2 |
| scrub-pauses | PASS | paused mid-drag at 19.18 s, resumed to 37.38 s, released at the end 78.00 s |
| console-buttons | PASS | 4 presses, 4 ticks, dimmed 0.50, 1.00 on hover |
| console-reach-ik | **1 FAIL, then PASS** | First run: `Error: [IK right] ray failed to converge on "PlayPause"` (LEAF IK, 3 s convergence limit). Rerun: pass, far-field ray. Open issue 7. |
| system-events | PASS | pause held 0.78 s, throttle Full → Medium → High → Full |
| celebration-conflict-respace | PASS | start step 12.1 ms; 3 issues → 0, "Fixed / Closest 1.58 m / 69 of 300 lit" |
| crossfire-slowdown | **PASS ×5** | crossfireNaive 11–12 frames, 384–399 ms wall |
| check-hold | PASS | held at 35.000 s, card at 36.00 s, Fixed "Closest 1.57 m / show +22 s", longest frame 32.6 ms |
| partly-fixed | PASS | "Partly fixed / 2 issues left / 0.1 m apart", ring on the worst |
| ai-fallback | PASS | 404 after 3.77 s, Opening plays |
| ai-live | PASS in mode `fail` only | 404, fallback in 2.03 s; live mode not run |
| fix-all | **PASS ×3 prompts; 2 of 7 runs FAIL first** | Prompt 1: pass (longest frame 28.1 ms, Fix all ready 0.99 s). Prompt 2: run 1 `AssertionError: Expected: "< 50" - Received: "56.815833999999995"` (one 37.4 ms `assignment 1 reduction transfer` chunk; class average 0.0 ms), then 2 passes (31.2, 28.2 ms, Fix all ready 2.64–2.67 s). Prompt 3: run 2 `Expected: "< 50" - Received: "53.386919"` (one 42.5 ms `assignment 3` chunk; class average 3.2 ms), runs 1 and 3 pass (33.8, 33.3 ms, Fix all ready 4.47–4.48 s, was 10.1 s in P5). Open issue 2. |

**LEAF in Preview 1, P5**, final P5 code. All 12 registered scenarios ran.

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

**Logger (P5r, after the last recompile):** 0 errors; 4 distinct warnings, all from packages or the engine (UIKit `capitilizationOverride` ×2, depth-format fallback, SceneMaterialBatcher). Startup: `start()` blocked 5.6 ms, swell warmed in 32.5 ms.

**Perf traces:** none new in P5r (no rendering change); the P5 traces below stand.

**Logger (P5):** 0 errors. The only warnings come from packages or the engine:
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
| `p5r-venue-before-start.png`, `p5r-venue-after-start.png` | −12° | P5r: before, the venue floats in front of the sideboard; after, it lies on the coffee table |
| `p5r-venue-before-side.png`, `p5r-venue-after-side.png` | side view | P5r: before, in mid-air above the sofa arm; after, on the table top, console at the table edge |
| `p5r-fit-table-gaze-12.png`, `p5r-fit-table-console-gaze-20.png` | −12° / −20° | P5r: FitCheck overlay from the new start pose |

---

## 3. Design QA (final)

| Item | Result | Evidence |
|---|---|---|
| All colors from tokens, no inline or dark colors | **Pass** | A grep finds no color literal outside `Tokens.ts` and the theme. The 3 `vec4(0,0,0,1)` in `SafetyView` are reused buffers, filled by `Theme.lightInto(token)`. |
| Recede by intensity or opacity, never by darkening | **Pass** | Console auto-dim to 0.50 opacity (LEAF). Chips and Compose recede to 50 % opacity during an issue. Throttle lowers glow intensity. |
| Text sizes, weight ≥ 500, tabular numerals | **Pass** (P5r: every UI number follows one rounding rule) | Label cap 1.143 cm = 0.68° at 96.3 cm. `weightBody` 500. Rethink Sans has tabular digits by default. Card widened to 13.5 cm so "Closest 1.58 m" (11.2 cm) fits in the 11.5 cm inner width without shrinking. |
| ≤ 6 targets visible, primary ≥ 3 cm | **Pass, at the limit** | 6 targets: play and restart 3 cm, slider with a 1.5 cm knob, chips, Compose 3 cm. During an issue the fix button is 3 cm and the chips and Compose recede with `inputPaused`. |
| One accent per view, red only for safety | **Pass** | In the screenshots, red appears only on the conflict ring, the issue headline and the timeline tick. The cue line is the one accent. The Partly fixed headline uses warn. |
| Every press: pressed state, sound and status within 100 ms | **Pass (logic); timing not measured this phase** | `console-buttons`: 4 presses, 4 ticks, the same frame as the press. The 100 ms figure was not timed in P5. |
| From the start pose, everything needed is in view | **Pass** | Fit check (G6), re-run from the P5r start pose with identical numbers. The card and prompt card are in view at −20°. |
| Motion uses theme durations and smoothstep | **Pass** | The fades are 180 ms smoothstep. The ripple is 600 ms. Easing calls are `smoothstep` in SafetyView, ConsoleUI, PromptCard and SwarmRenderer. |

---

## 4. Open issues

Resolved in P5r: the swell margin (was 1), the crossfire-slowdown stall (was 3), the status row decimals (was 4), the venue above the table (was 7).

1. **Single-chunk spikes now break the 50 ms frame rule** (was issue 2, now seen failing). In 2 of 7 `fix-all` runs one of our chunks alone took 37.4 ms (`assignment 1 reduction transfer`, class average 0.0 ms) or 42.5 ms (`assignment 3`, class average 3.2 ms), making frames of 56.8 and 53.4 ms of chunk time. No prediction can foresee a first chunk that is 10 to 1000 times its class average; the size suggests a GC or engine pause inside the chunk. In both cases the spike was the first large chunk of its class, which the old slowest-chunk rule could not have predicted either, but these runs alone do not prove the spike rate is unchanged (P5: 0 frames over 50 ms in 9 loads, worst 49.0 ms). Options (Haval to decide):
   - (a) find the source of the spikes with a Perfetto trace of `fix-all` prompts 2 and 3
   - (b) a lower frame budget (for example 15 ms) so a 35 ms spike still fits under 50 ms
   - (c) accept spikes under 100 ms as engine pauses, as the frame rule already does for pauses between chunks
2. **Compose time for heavy AI shows.** Prompt 3 is playing at 1.4 s and Fix all is ready at about 4.5 s in P5r (10.1 s in P5, before the planner change). With the 3–9 s network call, press to Fix all is about 8–14 s.
3. **Card width** went from 12.5 to 13.5 cm for the two-decimal numbers. The card edge at −20° is 13.4° against 16.0°.
4. **The coffee table under the venue.** The Evening Room record sleeve lies under the venue and shows through the grid (colored print, including red and pink). It is room content, not our UI, but red near the venue competes with "red only for safety" in a recording. The console, 3 cm below the venue plane, is drawn over the table edge (3–12 cm below the table surface in space); AR content is not occluded, so it reads as floating at the edge. Haval to judge from `p5r-venue-after-start.png` and `p5r-venue-after-side.png`.
5. **The start pose is an editor setting.** Preview 1's camera position (0, −104, −184) cm and pitch −12° are not stored in the repo; a camera reset moves the stage back to the old spot. Spec section 4 records the pose.
6. **LEAF reaches into a private API.** `fix-all` (new `air` phase and the overlay hide) and `ai-live` both use LEAF's private `Logger.overlay`. Dev only. `partly-fixed` does not hide the banner.
7. **console-reach-ik flake** (1 of 2 runs in P5r, 0 of 1 in P5): LEAF's IK ray did not converge on PlayPause within its 3 s limit; the rerun passed. It is test-harness convergence, not a Lens error, but it may relate to the new eye height; not investigated.
8. **Background throttling.** Every P5 and P5r measurement was taken with Lens Studio in front. Behind another app, `start()` blocked 157.5 ms in P5. A recording must also be made with Lens Studio in front.
9. The raw Perfetto traces are not in the repo (size). The Phase 1 auto-detect called the capture "mobile, low confidence"; the numbers were taken from track 0 directly.
10. **feel unproven on SPECS hardware:**
    - frame costs on the device CPU and GPU (about 300 draw calls)
    - text readability at 0.68°
    - the conflict tone direction, and the new swell
    - the ripple and pulse
    - console reach by hand
    - System Menu pause and throttle with real OS events
11. **G3 motion approval** is not recorded in BUILD_LOG.
12. The old `show_swell.wav` (740 KB) is now unused; it stays until Haval decides (no deletions without asking).
13. **Typed prompt (P5t).** LEAF cannot type into the system keyboard (injected keys do not reach it), so `typed-prompt` types through `PromptKeyboard.devType` / `devDone`, the handlers the system calls; real typing was checked once by hand. The keyboard's own preview shows all 280+ characters, but the Lens cuts the sent text to 280 without telling the user (the keyboard cannot be capped). A long prompt shows only its start on the composing card. A sample now takes two presses (Compose, then Use sample). The chooser's top line names the sample (`Next: Wedding`), not its opening words, because one label-size line cannot hold the quote.
14. **Single-chunk spikes again (P5t).** In 2 of 7 `fix-all` runs this session one chunk alone took 51.6 ms (`formation 2`) or 63.9 ms (`assignment 2 cost`), making frames of 61.8 and 74.5 ms; the 5 other runs stayed at 30.1–34.0 ms. Same pattern as issue 1; it still needs Haval's decision.

---

## 5. Recommendation for the submission build

**Keep (promote as is):**
- The pure core in `Core/`: ShowSpec validation and clamps, Compiler, LAPJV, Safety (spatial hash), Fixes (Respace, Slow down, Fix all, Partly fixed), baked presets, and the card-number rule. These are deterministic and covered by 490 tests. Add `Core/ChunkPlanner.ts`.
- The ShowPlayer staged job with the two-frame load and the frame rule.
- One-object-per-drone SwarmRenderer (renderer B).
- ConsoleUI layout, the SafetyView ring, leader and card, and the PromptCard.
- The `choreograph` Edge Function with retry, fallback model and fixed reason codes; ChoreographClient with the hard-coded Opening fallback.
- Evening Room as the demo scene, the −12° start pose 40 cm above the coffee table, and the 105 cm stage.

**Polish before the recording:**
- Decide on single-chunk spikes (open issue 1) before the recording.
- Review the coffee-table look (open issue 4).
- A real-time preview recording of Opening and one AI compose with Fix all, so G3 can be approved from motion, not stills.
- A first on-device check of readability, tone direction and cost before the final cut.

**Remove before release** (ask first; nothing has been deleted):
- `_DevTest` objects and `Assets/_DevTests/`: SignIn, ThemePreview, FitCheck, CompileBench, ShowDriver, LeafIndex and the LEAF scenarios.
- The LEAF package, the `LEAF Plugin Bridge` object and `leaf_plugin_settings.json`.
- `AiPreviewAgentInspect.lspkg`, per the project rules.
- Dev flags in product code: `ShowPlayer.devPresets` (the Crossfire presets) and `ConsoleUI.devForceAiFailure` (the missing-function name). Both are off by default, but they still ship code.
- `tools/fixtures/*.json` can stay in the repo (not in the Lens), as test data.
