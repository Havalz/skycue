# SKYCUE build log

One entry per session, newest last. Format: date, goal, agents and skills, what changed, how it was verified, open issues, next step, one line on what we learned.

## 2026-11-23 · P0 Foundations and visual language

**Goal.** Phase P0 of `docs/PROTOTYPE_SPEC.md`: tokens, theme, font, icon pipeline, stroke font and the `_DevTests/ThemePreview` sheet. No show logic.

**Agents and skills.** lens-studio-router, specs-prototype-builder, step-init (agent), font-selector, icon-selector, specs-build-ui, lens-api, shader-graph.

**What changed.**
- Core (engine-agnostic): `Scripts/Core/Tokens.ts`, `ShowSpec.ts` (types only), `StrokeFont.ts` (39 glyphs on a 4 × 6 grid, dot sampler).
- Lens: `Scripts/Lens/SkycueTheme.ts` (token to vec4, cap-height sizing, weights, wordmark styling, SVG to texture).
- Font: Rethink Sans variable (OFL, licence in `docs/licenses/`). The spec prefers Manrope, but Manrope digits are proportional and Lens Text has no `tnum` switch; Rethink Sans has tabular digits by default.
- Icons: Icons.lspkg play, pause, restart; three original SVGs (drone dot, shield, sparkle) drawn at runtime with `VectorRenderer` and tinted from tokens.
- Materials and shaders: `GlowDot`, `IconTint`, `WordmarkGlow` (Text Custom Material, SDF inner glow in `cue`).
- Scene: `_DevTest ThemePreview` with six panels (palette, type, icons, buttons, pills, glyphs). It stays enabled until Haval approves P0.

**How it was verified.**
- Recompile and preview logs: 0 errors. 3 warnings, all from packages or the engine (UIKit `capitilizationOverride` deprecation, depth-format fallback, material batcher).
- Runtime measurements: cap heights 1.411 / 0.907 / 0.806 cm (targets 1.4 / 0.9 / 0.8), tabular digits equal width (6.697 = 6.697 cm), wordmark tracking 8.0 %, wordmark material parameters read back at runtime.
- Live button press in preview: handler log and `LiveStatus` text read back ("pressed 1×").
- Screenshots: `docs/prototype/p0-*.png` (overview, start pose, six panels, live press).
- No LEAF tests: P0 has no behavior criteria and the design brief does not exist yet.

**Open issues.**
- No press sound yet: the spec requires an original tick made with build-sfx.
- The 3 × 2 review board does not fit one start-pose view (the start pose shows the centre column only).
- PreviewInteractTool (the spec asks for LEAF interactors instead) installed `AiPreviewAgentInteract.lspkg`, `Leaf.lspkg`, `Bitmoji 3D.lsc` and an enabled `AiPreviewAgent Handler` scene object. Not removed; waiting for Haval.
- Unused files kept until Haval decides: `Assets/Fonts/Manrope.ttf`, `.font_tmp/`, duplicate `Materials/uber_unlit.graphShader` and `Materials/Base.png`, empty `Icons/IconShield.vectorTexture`.
- UIKit button label uses UIKit's own font; its cap height (about 0.83 cm) is estimated, not measured.
- Feel unproven on hardware: 2 px icon strokes, glow dot size, wordmark glow strength.

**Next step.** Haval's visual approval of P0. Then disable ThemePreview and start P1 (stage and swarm).

**Learned.** After editing a `.graphShader` on disk, an existing material can keep a stale pass with no parameters, and Text then silently falls back to its built-in shader; re-applying the pass with `PassInfo.setPassConfiguration` fixed it.

## 2026-11-23 · P0 approved, cleanup

**Goal.** Apply Haval's P0 decisions (visual look approved). Press tick deferred to P2; ThemePreview accepted as a review board (start-pose rule applies to product UI from P1). No P1 work.

**Agents and skills.** specs-leaf-install-packages (version check only), editor-api (`save-project-safe`). No agents.

**What changed.**
- Removed the `AiPreviewAgent Handler` root object (it held `AgentInteractScript` and `AgentInspectScript`).
- Removed `Packages/AiPreviewAgentInteract.lspkg` and `Packages/Bitmoji 3D.lsc` through the Editor API asset manager.
- Kept `Packages/Leaf.lspkg` 4.0.0: it is the newest Leaf in the Asset Library and depends on InteractionKit 4.0.0, which is installed. Its manifest also lists Bitmoji 3D 10.0.1, but its code uses a bundled avatar fork and the built-in `BitmojiModule`, and it compiles without the package.
- Deleted `Assets/Fonts/Manrope.ttf`, `Assets/_Prototype/Icons/IconShield.vectorTexture` (no references found by asset ID or file name) and `.font_tmp/`.
- Not deleted: `Assets/_Prototype/Materials/uber_unlit.graphShader` and `Materials/Base.png`, because `IconTint.mat` references both (the shader is byte-identical to `Shaders/uber_unlit.graphShader`; `Base.png` is only the default texture, replaced at runtime).
- Disabled `_DevTest ThemePreview`.

**How it was verified.**
- Recompile succeeded, 0 TypeScript errors.
- Editor and preview logs since the cleanup: 0 errors; 26 warning lines of 3 kinds, none from project scripts (depth-format fallback ×12, InteractionKit `CursorVisual` batching ×12, editor converter notice during asset removal ×2).
- Saved `Scene.scene`: no `AiPreviewAgent` object; `_DevTest ThemePreview` and `_DevTest SignIn` both `Enabled: false`; no references to the removed packages under `Assets/`.

**Open issues.**
- Duplicate `Materials/uber_unlit.graphShader` and `Materials/Base.png` wait for Haval's decision.
- `Packages/AiPreviewAgentInspect.lspkg` is still installed (not in the removal list). It probably belongs to the runtime inspection tools, which may re-add a handler object when used.
- A full LEAF install in P5 may bring Bitmoji 3D back as Leaf's declared dependency.
- `Assets/Fonts/` is now an empty folder.

**Next step.** P1 (stage and swarm) when Haval says go.

**Learned.** A package's declared dependencies are not the same as its compile dependencies: Leaf lists Bitmoji 3D but compiles cleanly without it, so check by recompiling, not by reading the manifest.

## 2026-11-23 · P1 stage and swarm

**Goal.** Spec P1 only: StagePlacement, VenueBlueprint, 300 drones with power-on and twinkle, renderer benchmark A vs B at N = 150/300/500, VRS test on the glow material, fit check from the start pose. Gates G1, G2, G6.

**Agents and skills.** lens-studio-router (gate), specs-prototype-builder, shader-graph, mesh-builder-scripting (reference), specs-capture-perf-trace, perfetto-trace-analysis, editor-api (`save-project-safe`). No agents.

**What changed.**
- New: `Shaders/DroneGlow.graphShader` (vertex-stage billboard, core + halo, twinkle, `powerOn`), `Materials/DroneGlow.mat` (Add, no depth write, two-sided, ShadingRate 1x1), `Materials/BlueprintLine.mat` (existing `uber_unlit` pass with vertex color, Add).
- New scripts: `Core/Venue.ts` (venue, pad, stage and audience constants in meters; not in the spec's file list), `Lens/StagePlacement.ts`, `Lens/VenueBlueprint.ts` (one ribbon mesh, 84 segments, label and scale bar), `Lens/SwarmRenderer.ts` (backends A and B, default B).
- Dev only, disabled: `_DevTests/SwarmBenchmark` (moving pad ↔ sphere load, VRS probe), `_DevTests/FitCheck` (frustum angles and overlay).
- Scene: `SKYCUE_Prototype > StageRoot > Venue, Swarm` (renderer B, 300 drones); `_DevTest SwarmBenchmark` and `_DevTest FitCheck` disabled.
- `DroneGlow.mat` `ShadingRate` was edited on disk three times for the VRS test (no API exposes it) and restored to `Rate1x1`.

**How it was verified.**
- Recompile succeeded. Final refresh of Preview 1: 0 errors, 1 warning kind (engine depth-format fallback ×3, also seen in P0).
- Benchmark: 8 s Perfetto traces of Preview 1 per config, every drone moving every frame, plus in-Lens timers. Numbers in `docs/prototype/p1-benchmark.json`. At N = 300: A Lens CPU p50 8.30 / p95 8.72 ms, B 2.55 / 3.40 ms; A at 500 drops the preview to 33 fps, B holds 45.
- VRS: in the Specs preview, 2x2 and 4x4 on DroneGlow visibly break the dots (pixel crosses, square blocks, halo lost). `p1-vrs-zoom-*.png`.
- Fit check from the live camera (FOV 32.3 × 36.6°): level start pose fails (venue and console 21 to 28° below the gaze, view floor −18.5°); looking down 12° fits (union 27.5 × 33.2°). Pitch window −13.4 to −9.6°.
- Saved; no AiPreviewAgent objects in the scene.

**Open issues.**
- G6 fails at a level start pose. Two options proposed to Haval (start pose looking down 12°, or stage 22 cm below eye).
- The console as specified (P2) covers the middle 55 % of the venue and its full depth from the start view, and sits about 82 cm from the eye.
- `Pass.shadingRate`, `ShadingRate` and `getSupportedShadingRates` are undefined in the 5.25 preview script runtime; VRS is settable only in the material.
- Mac preview CPU numbers only; GPU time and device cost unmeasured (B issues about 300 draw calls).
- Power-on and twinkle not checked frame by frame. No LEAF tests in P1 (no interactions yet).
- Preview runs the Evening Outdoor scene; the spec names Evening Room.
- Backend A code kept until Haval decides.

**Next step.** Haval reviews G1 screenshots and picks a G6 option. Then P2.

**Learned.** MeshBuilder has no bulk vertex write, so one dynamic mesh for 300 moving drones costs about 25 µs per drone per frame in script, and 300 transformed objects are 3× cheaper in total Lens CPU.

## 2026-11-23 · P1b fit fixes (after P1 review)

**Goal.** Haval approved G1 for now (pad close-up is the reference look) and updated spec section 4. Apply it: Evening Room preview, stage 100 cm ahead, 100 m altitude cap, fit check around a 12° downward start gaze (target ±5°), console zone check, remove renderer A and the benchmark. No P2 work.

**Agents and skills.** editor-api (`save-project-safe`, AssetManager.remove). No agents.

**What changed.**
- Preview 1 and the headless preview use the Evening Room interactive scene (editor setting, not stored in the repo).
- `StagePlacement.ts`: 100 cm ahead (was 90), still 40 cm below eye.
- `Core/Venue.ts`: altitude cap and show volume height 100 m (was 120), so the show volume is 40 x 40 cm.
- `SwarmRenderer.ts`: renderer A (one dynamic mesh) and the renderer input removed; one object per drone only.
- Removed `_DevTest SwarmBenchmark` (scene object), `_DevTests/SwarmBenchmark/SwarmBenchmark.ts` and its folder through the Lens Studio APIs. `docs/prototype/p1-benchmark.json` kept.
- `VenueBlueprint.ts`: `plaqueFrame()` and `PLAQUE_HEIGHT_CAPS` exported, so the fit check measures the same label strip the venue draws.
- `_DevTests/FitCheck`: per-feature angles (outline, pad, stage, audience arc, label plaque), show volume, console zone, pass/fail against the measured camera view, and the gaze window. Disabled after the run.
- No asset files were edited by hand.

**How it was verified.**
- Recompile succeeded. Final refresh of Preview 1: 0 errors, 1 warning kind (engine depth-format fallback ×3, seen since P0). Swarm built 300 drones in 20.0 ms.
- Fit check in Preview 1 with the live camera (32.3 x 36.6°), stage at 100 cm:
  - Start gaze −12°: venue + show span 25.0 x 25.5°, fit.
  - Gaze window −18.3 to −7.2°, so around −12° the margins are −6.3 / +4.8. The label plaque sets the upper limit; without it the window is −18.3 to −6.9 (+5.1).
  - Checked directly: −17° fits (show top +17.0°); −7° does not (plaque bottom −18.5° vs view edge −18.3°).
- Console zone 18 x 8 cm, top edge 4 cm in front of the near edge and 3 cm below the plane, tilt 28.0° (faces the eye): its top is 2.5° below the lowest venue feature (the plaque), so it covers nothing; at −20° it spans v −12.9 to −8.0°, fully in view; it is fully visible for any gaze from −14.7° down.
- A Python model of the same geometry matched the Lens numbers and was used for the two options below.
- Saved; no AiPreviewAgent objects, no SwarmBenchmark references in `Scene.scene`.

**Open issues.**
- G6 misses the ±5° target by 0.2° on the upper side (+4.8°). Options proposed: stage at 105 cm (model: −6.3 / +6.1), or the label plaque tucked onto the near edge (model: +5.1).
- `ShowSpecLimits.sizeM` allows 90 m formations; centered at 70 m they reach 115 m, above the new 100 m cap. Needs a P2 decision (smaller max size, lower center, or compiler clamp).
- The console zone's 4 cm and 3 cm are my reading of "in front of the near edge" and "a few centimeters below"; confirm before P2.
- In Evening Room the fixed pose leaves the venue floating just above the coffee table, not on it.
- `MovePreviewCamera` relative rotate from a pitched pose flipped the camera to +89°; absolute poses (reset, then rotate) work.

**Next step.** Haval picks a G6 option. Then P2.

**Learned.** The upper edge of the fit window is set by the lowest thing in view, and here that is the label strip in front of the venue, not the venue itself: 0.3° of label decides pass or fail.

## 2026-11-23 · P2 show engine and console

**Goal.** Apply the P1b decisions (stage 105 cm ahead, formations centered at 60 m, `sizeM` max 80) and re-run the fit check. Then P2 only: show engine, console, envelope clamp in the compiler, UI tick, drone glow tuned so HELLO reads from the start pose, compile benchmark, and a short capture for Haval.

**Agents and skills.** specs-build-ui, specs-audio, build-sfx, specs-leaf-write-scenarios, specs-leaf-run-in-preview, specs-prototype-builder, lens-studio-router. No agents.

**What changed.**
- P1b: `StagePlacement.ts` 105 cm ahead (was 100); `Core/Venue.ts` formation center 60 m (was 70); `Core/ShowSpec.ts` validates and clamps specs, `sizeM` at most 80 m.
- Core (new): `Shapes.ts` (formation points, stroke-font text), `Assignment.ts` (LAPJV with the augmenting row reduction capped at 2 x free rows; Hungarian kept as the test reference), `Compiler.ts` (envelope clamp scales a formation into the 20 to 100 m band and the geofence and logs it; active/reserve split; CAPT assignment; smoothstep segments), `Evaluate.ts` (pure function of time), `Presets.ts` (Opening 44 s, Celebration 42 s, a 5-scene benchmark show).
- Lens (new): `ShowPlayer.ts` (compiles both presets at start; play, pause, restart, seek; pauses on `OnPauseEvent` and resumes on `OnResumeEvent` only if it was playing; on `SnapOS.onThrottleStateChanged` Medium/High it lowers the glow, stops the twinkle, and at High draws every second frame), `SystemEvents.ts`, `AudioCues.ts` (2 LowLatency tick voices), `ConsoleUI.ts` (UIKit Frame 18 x 8 cm: scene label and time, play/pause and restart 3 cm, scrub slider with `isDragging`, two preset chips 7.75 x 1.5 cm, auto-dim to 50 % after 4 s, 180 ms smoothstep fade, tick on every press).
- `SwarmRenderer.ts`: glow tuned for HELLO at the start pose (dot 0.35 -> 0.55 cm, core 0.28 -> 0.30, halo 0.35 -> 0.55, falloff 2.5 -> 1.6); `applyFrame`; power modes.
- `Core/Tokens.ts`: `Copy.landing` = "Landing" (not in the spec's copy table).
- Audio: `Assets/_Prototype/Audio/ui_tick.wav` (build-sfx, original).
- Tests: `tools/core-tests.ts` (Node), `_DevTests/CompileBench`, `_DevTests/ShowDriver` (holds a show time; a key-stepped frame list for captures), `_DevTests/Leaf` (5 scenarios and `LeafIndex`).
- Scene: Console (in StageRoot), ShowEngine and Audio under `SKYCUE_Prototype`; `_DevTest CompileBench`, `_DevTest ShowDriver`, `_DevTest LeafIndex` disabled. The LEAF panel added a root object `LEAF Plugin Bridge`; saved disabled. Lens Studio added `leaf_plugin_settings.json` to `.gitignore`.
- No asset files were edited by hand.

**How it was verified.**
- Fit check (Preview 1, stage at 105 cm): gaze window −18.3 to −5.9°, so −6.3 / +6.1 around −12° (target ±5): pass. Console zone: covers nothing (its top is 2.4° below the lowest venue feature), fully in view at −20°, fully visible for any gaze from −13.0° down, tilt 26.6°. `docs/prototype/p2-fit-*.png`.
- `tools/core-tests.ts`: 247 passed, 0 failed (validation, shape counts and extents, separation, LAPJV equals Hungarian on 120 matrices, determinism, counts, bounds, envelope clamp, evaluate purity and continuity).
- Compile inside the Lens preview (CompileBench): 5 scenes x 300 drones, warm median 747 ms, max 754 ms, limit 1500 ms: pass. Opening 298 ms, Celebration 718 ms. With Hungarian before LAPJV: Opening 1.41 s, Celebration 2.76 to 3.02 s. Node runs the 5-scene show in 43 ms.
- LEAF in Preview 1 on the final code, all passed: opening-plays (played 2.40 s, "Scene 1 of 3 · Sun", ticks +2), scrub-pauses (paused mid-drag at 12.05 s, resumed after release to 22.17 s, released at the end stays at 44.00 s paused, ticks +2), console-buttons (4 presses, 4 ticks, dimmed 0.50, 1.00 on hover), console-reach-ik (far-field ray: the console is beyond arm reach), system-events (pause holds the time, resume continues, a user-paused show stays paused, throttle Full -> Medium -> High -> Full).
- Final startup refresh of Preview 1: 0 errors; 4 warning lines, none from project code (UIKit TextMeasurement deprecated `capitilizationOverride` on 2 lines, engine depth-format fallback x3, SceneMaterialBatcher notice). At start Opening compiles in 325 ms and Celebration in 744 ms.
- HELLO at the start pose before/after: `p2-hello-before.png`, `p2-hello-after.png`; pad close-up after the change: `p2-pad-glow-after.png`.
- Short capture: 13 Opening frames at gaze −14° (pad, takeoff, Sun, Sun to Heart, Heart, Heart to HELLO, HELLO, landing, pad), each matched to its ShowDriver log line: `p2-capture-01..13.png`, `p2-capture-sheet.png`, `p2-capture.mp4` (18.6 s). The capture showed the "Opening" chip cut to "Openin" at 6 cm; chips are now two equal halves of the row, recaptured.
- Saved; no AiPreviewAgent objects in the scene; every `_DevTest` object disabled.

**Open issues.**
- Speeds over the 5 m/s limit: takeoff 15 to 17 m/s, landing 10 to 11 m/s, some transitions 6.7 to 10.8 m/s. P3's checker will flag them; takeoff and landing need a rule.
- The capture is stepped stills with crossfades, not a real-time recording (no preview video tool). Judging motion for G3 may need Haval to watch it play in Preview.
- At the −12° start pose the chip row is cut by the bottom edge of the view; it is fully visible from −13° down (section 4 allows the console at the bottom of the start view).
- About 1.1 s of compile at Lens start blocks the first frames; device cost unmeasured.
- System Menu pause and throttle: logic proven through the same entry points; the real OS events cannot be raised in the preview (`SnapOS.onThrottleStateChanged` does subscribe there).
- Console 18 x 8 cm per section 4; section 3 still says about 22 x 10 cm.
- Text size: the console is about 96 cm from the eye, but the section 3 cap heights assume about 70 cm, so the 0.83 cm labels subtend 0.49° instead of 0.68° (about 1.14 cm cap would match). Not yet judged on a device.
- The System 3.0 slider shows as a 9 x 3 cm filled track with no distinct knob; the time label shows elapsed time only.
- `Copy.landing` is outside the copy table.
- LEAF registers its scenarios at Lens start even with `_DevTest LeafIndex` disabled (nothing runs). The LEAF tests, the bridge object and the package must go before the final build.
- Evening Room: the venue still floats just above the coffee table (from P1b).

**Next step.** Haval reviews the capture for G3 and the open issues. Then P3 (safety, G4).

**Learned.** The Lens JS engine ran this compiler about 19 times slower than Node, so compile budgets must be measured inside the Lens: LAPJV with a capped row reduction took Celebration from about 3 s to 0.72 s there.
