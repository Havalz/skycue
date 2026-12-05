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

## 2026-11-23 · P2 review decisions and P3 (interrupted, no code changed)

**Goal.** Apply the P2 review decisions (computed takeoff and landing, Opening passes every check, Celebration with only the density issue, text sized by visual angle, console up to about 21 x 9.5 cm, a distinct slider knob, elapsed / total time), then P3 Safety. Stopped early: the usage limit was reached.

**Agents and skills.** specs-build-ui, specs-audio, build-sfx (read only). No agents.

**What changed.**
- Before screenshots only: `docs/prototype/p3-console-before-gaze-20.png` (Preview 1, gaze −20°, Opening held at 0:31) and `p3-console-before-closeup.png`.
- `_DevTest ShowDriver` was enabled for the capture, then put back as it was (frames list restored, seekS 0, disabled). No scripts, assets or project save changed.

**How it was verified.** `tools/core-tests.ts` baseline: 247 passed, 0 failed. Peak speeds confirmed: takeoff 15 to 17 m/s, landing 10 to 11 m/s, Opening Heart to HELLO 6.7 m/s, Celebration transitions 8.8 and 10.8 m/s.

**Findings for the next session (measured, not built).**
- Rethink Sans widths at 0.68° (1.14 cm cap at the console's 96 cm): "Scene 1 of 3 · Starburst" 17.4 cm, "0:31 / 1:12" 8.0 cm, "Celebration" 8.75 cm, "Safe · closest pass 2.1 m" 18.3 cm, "Fixed · closest pass 1.6 m" 18.9 cm, "Too dense · 1.1 m (min 1.5 m)" 22.1 cm. The scene label and the time cannot share a row at 21 cm. Plan: status row = scene label (19 cm content); transport row = play, restart, then a column with the slider over a right-aligned time; chip row.
- Python model of the console zone (it matches P2's measured −13.0°): 21 x 9.5 is fully visible from −13.9° down and in view at −20°, with the same top edge (section 4 still passes). A safety card below the console is only visible from −18° down and its leader line would cross the console. A card docked on the console's right edge with three-line copy ("Too dense" / "0.1 m" / "(min 1.5 m)"), about 12 x 9.5 cm, ends near 14° (the half-view is 16.15°). "Safe" and "Fixed" copy fits on the status row.
- UIKit 4.0.1 System 3.0 hides the slider knob through theme componentData (`SliderKnob.knobVisible: false`, `Slider.createDefaultKnobVisual` → `setKnobRenderMeshEnabled`). A distinct knob needs a supported override, for example assigning `knobVisual` or a `knobIcon`; this is not decided yet.
- Celebration "2027" (24 m, 300 forced) has a minimum separation of 0.10 m, so Respace will reach the size bound and then turn drones off. Its transition into "2027" must be speed-safe for both the original and the respaced formation (12 s gives at most 40 m).
- Crossfire's Slow down gives 25 s, above the authoring limit `transitionS` ≤ 12; the fix must write the compiled timeline without re-validating.

**Open issues.** None of the requested work is built yet. An `AgentInspectScript` handler showed up in the runtime scene during inspection; check for AiPreviewAgent objects before the next save.

**Next step.** Apply the P2 decisions (Compiler, Presets, Tokens/Theme, ConsoleUI, FitCheck, LEAF durations), take the after screenshots, then P3.

**Learned.** At the 0.68° minimum, the safety copy is wider than the whole 21 cm console, so the card has to sit beside it and its copy has to break across lines.

## 2026-11-23 · P2 review decisions applied, P3 Safety (gate G4)

**Goal.** Apply the P2 review decisions, show before/after console screenshots, then build P3 only: `Safety`, `Fixes`, `SafetyView` (ring, leader line, card), the audio cues and the Crossfire dev preset, with core tests for detection and both fixes.

**Agents and skills.** build-sfx, specs-audio, specs-build-ui, specs-leaf-write-scenarios, specs-leaf-run-in-preview, editor-api (`save-project-safe`). No agents.

**What changed.**
- P2 decisions: the compiler computes takeoff and landing durations at the speed limit. Opening (78 s) passes every check, closest pass 1.53 m. Celebration (84 s) has only density issues, all on "2027". Text is sized by visual angle from the start pose (`Theme.capCm`, `textSize`, `styleTextAt`; labels 0.68° = 1.143 cm cap at 96.3 cm). The console is 21 x 9.5 cm with a status row, a transport row (play, restart, then the slider over a right-aligned "0:52 / 1:18") and a chip row. The slider has a round white knob (`RoundedRectangleVisual` as `knobVisual`, `knobCornerRadiusOverride`). Chip and button labels use Rethink Sans; chips are sized to their labels (8 and 10.5 cm). The label during takeoff reads "Takeoff".
- `Core/Safety.ts`: spatial hash (cell 1.5 m), 24 samples per move, speed 1.5·d/T, bounds, closest pass. Issues of the same type and fix target form one group, so the player pauses once per cause.
- `Core/Fixes.ts`: Respace scales by the needed factor + 5 % in up to 4 rounds, within 80 m and the envelope, then turns drones off evenly. Slow down sets T = ceil(1.5·d/5 + 0.5). Each fix recompiles and rechecks only the affected segments.
- `ShowPlayer`: pauses at an issue, precomputes the fix one frame later, applies it at the same point of the move, plays on after the 600 ms ripple. Crossfire and Crossfire with assignment off load only with the `devPresets` flag.
- `SafetyView`: conflict ring (1.8 cm, 1.2 Hz pulse), `cue` leader line, a 12 x 10.5 cm card docked 0.5 cm right of the console (top edges aligned, three label lines, one 3 cm fix button), 180 ms fade with scale 0.96 to 1, green ripple 600 ms.
- `AudioCues`: show swell, mono conflict tone spatialized at the conflict, resolve chime (all new, made with build-sfx), 5 voices. AudioListener on the camera.
- `UiLayout.ts` (shared flex, frame and brand-label helpers). `SwarmRenderer` parks drones a show does not use.
- Fixed: a dev show kept the Opening chip lit, because `toggle(false)` is explicit and the ToggleGroup turned it back on. The console now mirrors the player with `isOn`.
- Scene: `ScrubColumn`, `SafetyCard` hosts under `Console`, `SafetyView` under `StageRoot`. FitCheck inputs set to 21 x 9.5. `AiPreviewAgent Handler` removed. All `_DevTest` objects and `LEAF Plugin Bridge` disabled. Saved.
- Dev tests: `ShowDriver` gained `fixAfterS` and `holdAfterFixS`. New LEAF scenarios `celebration-conflict-respace` and `crossfire-slowdown`; P2 scenarios updated for the new durations and the "Takeoff" label.

**How it was verified.**
- `npx tsx tools/core-tests.ts`: 318 passed, 0 failed. This includes the hash vs brute force (60/60), detection, Respace (Celebration and a mild 30 m ring), Slow down and Crossfire.
- LEAF in Preview 1, 7/7 passed:
  - celebration-conflict-respace: 3 density issues, worst 0.10 m, paused at 54.75 s, card "Too dense / 0.1 m / (min 1.5 m)". After Respace: 0 issues, closest pass 1.59 m, status "Fixed · closest pass 1.6 m", tick +1, chime +1, plays on.
  - crossfire-slowdown: 60.0 m/s at 31.00 s. After Slow down: 0 issues, transition 25 s, show 62 to 85 s. With assignment off: 2 crossing issues, closest 0.11 m.
  - Also passed: opening-plays, scrub-pauses, console-buttons, console-reach-ik and system-events.
- Logger after the last recompile and run: 0 errors. Warnings: UIKit's deprecated `capitilizationOverride` (package code, 2 lines), the engine depth-format notice, SceneMaterialBatcher.
- In-Lens timings:
  - Compile + check: Opening 296 + 270 ms, Celebration 675 + 245 ms, Crossfire 4 + 23 ms.
  - Fix precompute: Respace 411 to 448 ms, Slow down 7.6 ms. Both run during the pause, so the press itself is instant.
- FitCheck at 21 x 9.5:
  - Console: fully visible for gazes −44.9° to −13.9°, inside the view at −20°, covers no venue feature, 2.4° below the plaque.
  - Card at −20°: 13.7° horizontal (limit 16°), −6.1° to −12.4° vertical (limit 18.5°).
- Screenshots in `docs/prototype/`:
  - `p3-console-before-gaze-20.png`, `p3-console-before-closeup.png`, `p3-console-after-gaze-20.png`, `p3-console-after-closeup.png`, `p3-console-before-after.png` (same cm per pixel)
  - `p3-celebration-issue.png`, `p3-celebration-after-respace.png`, `p3-crossfire-speed-issue.png`, `p3-crossfire-after-slowdown.png`, `p3-card-closeup.png`

**Open issues.**
- About 1.5 s of compile and check blocks `OnStart` (Opening + Celebration). Device cost unmeasured.
- The spec lists a `SafetyRing` shader; the ring, ripple and leader use clones of `BlueprintLine.mat` instead.
- Durations are 78 s and 84 s against "about 70" and "about 60": computed takeoff and landing at 5 m/s take most of the difference.
- Respace on "2027" reaches the 80 m bound and lights 69 of 300 drones. This follows the spec rule; the formation reads well in the capture.
- The card is 1 cm taller than the console, to give its three lines about 1.1 em leading above a 3 cm button. Not in the spec.
- During an issue, 6 targets are visible (the limit).
- `Copy.outOfBoundsLines` is not in the copy table; no preset produces a bounds issue.
- The "assignment off" toggle is a dev show id (`crossfireNaive`), not a UI toggle.
- The 3 s "Fixed" status flash is proven by LEAF and the log, not by a screenshot.
- Conflict tone direction, ripple and pulse: feel unproven (needs hardware).
- Preview 1's camera was left at pitch −20°, position (0, 0, 18.05).

**Next step.** Haval reviews G4, the screenshots and the open issues. Then P4.

**Learned.** UIKit's ToggleGroup treats `toggle(false)` as a user action and re-enables the last chip, so UI that mirrors model state must set `isOn` instead.

## 2026-11-24 · P3 review decisions applied, P4 AI choreography up to the live test (gate G5, fallback half)

**Goal.** Apply the P3 review decisions with before/after screenshots and startup times, then build P4 up to the live test: check the current Gemini model and thinking setting, write the Edge Function, `ChoreographClient`, the Compose button and the fallback, prove the fallback with a forced failure, and write the deploy steps for Haval. The live test is not run.

**Agents and skills.** specs-snap-cloud, specs-leaf-write-scenarios, specs-leaf-run-in-preview, editor-api (`save-project-safe`). One web-fetch agent read the Gemini docs (models, pricing, thinking, structured output, generateContent).

**What changed.**
- Baked presets: `Core/Bake.ts`, `tools/bake-presets.ts` and `tools/bake-common.ts` write `Core/PresetsBaked.ts` (generated, 113.3 KB, do-not-edit header). Positions are rounded to 1 mm, the safety check runs on the rounded positions, and fixes are prepared and fully rechecked. The hash covers the import closure of `Bake.ts` and `Presets.ts` (including `Tokens.ts`) plus the preset specs. `ShowPlayer` hydrates both presets at start and compiles nothing.
- Staged compile: compile, check and prepare-fixes are generators (`Steps<T>`, `drain`). Dev and AI shows compile one stage per frame (`ShowPlayer.compileStaged`). `buildFormation` no longer throws: a shape that cannot fit spreads its drones evenly along the outline (`sparse`, logged).
- Safety: the altitude rule is 20 to 100 m (limits from `Venue`). Issues group by `type/fix/scene` (`groupIssues`) and one fix is prepared per group. Fixed two latent P3 bugs: a partial recheck mutated the previous report's issue times, and the worst bounds issue was picked with the wrong comparison.
- Presets use warm colors only: HELLO `warm`, the Crossfire rings `white`.
- Console 21 x 10.5 cm. Rows are 0.875 cm apart (at least 0.3 cm). The card is 12.5 x 10.5 cm, so the top and bottom edges align.
- Card copy: a headline, then the detail broken at " · " (`Copy.cardLines`): "Too dense / 0.1 m apart / min 1.5 m", "Too fast / 60 m/s / max 5 m/s". The fix button uses UIKit `Primary`.
- Fixed state: the same card turns to "Fixed" (`safe`) with its result and cost, and no button ("Closest 1.6 m / 69 of 300 lit", "Peak 4.8 m/s / show +23 s"). It stays until the next scene, a scrub, a preset change or Compose. The old "Fixed · closest pass" status flash is gone.
- Thin `conflict` ticks on the scrub track mark each issue time. They sit at z 0.0125, between UIKit's fill (0.01) and knob (0.015), so the knob hides them.
- While an issue is open, the chips and Compose recede to 50 % (opacity scale on the console's fade group, 180 ms smoothstep) with `inputPaused`.
- P4 `supabase/functions/choreograph/index.ts`: one paste-able Deno file with no imports.
  - Gemini `generateContent` with a system instruction, JSON output, a `responseSchema` matching ShowSpec v1 and a 15 s timeout. Model and thinking come from `GEMINI_MODEL` (default `gemini-3.8-flash`) and `GEMINI_THINKING_LEVEL` (default `low`, `off` omits it). The key is `GEMINI_API_KEY`, sent in the `x-goog-api-key` header.
  - The server validates and clamps (vocabulary, limits, 25 to 90 s authored total) and rejects tokens whose role is not `authenticated`.
  - It returns `{spec, source, model, latencyMs}` or `{error}` with the status. It logs one line per call: status, latency, prompt length.
- P4 Lens side:
  - `ChoreographClient`: Snapchat sign-in once (3 tries, no anonymous), a 20 s overall timeout, client-side revalidation, and the function's short error read into the log.
  - `ComposeFlow`: cycles the three sample prompts, pauses the show, pauses all inputs, shows "Composing…". It compiles the AI show staged and plays it, or falls back to Opening.
  - `PromptCard`: 16 x 10.5 cm in the card slot, showing the quoted prompt while composing, or "AI unavailable / playing Opening".
  - A Compose button (round 3 cm Secondary with the sparkle in `cue`, the 6th target).
  - Status queue (flash, queue, hold, clear).
  - DEV flag `ConsoleUI.devForceAiFailure`, read at each press.
- Scene: ConsoleUI `iconSparkle` and `iconMaterial` wired. ShowDriver gained a `console` input and a `promptCard` option (holds the composing or fallback card for screenshots, no network). FitCheck height set to 10.5. ShowDriver inputs restored. All `_DevTest` objects and `LEAF Plugin Bridge` are disabled, there are no AiPreviewAgent objects, and the Preview 1 camera is reset with pitch −12°. Saved.
- LEAF: `celebration-conflict-respace` and `crossfire-slowdown` updated (two-line copy, Fixed card, ticks, recede, a staged-compile wait via `prepared()`). New `ai-fallback`. `ThemePreview` shows the Fixed copy.

**How it was verified.**
- `npx tsx tools/core-tests.ts`: 367 passed, 0 failed. This includes: staged = sync, a bounds property test (150 random specs, 0 bounds issues, altitude 20.00 to 100.00 m), baked presets with no drift (hash, exact rebake, size, hydrate = rounded compile, max rounding ≤ 0.5 mm), all copy strings and warm-only presets.
- `npx tsx tools/edge-tests.ts`: 54 passed, 0 failed. It covers:
  - Vocabulary and limits match Core.
  - 357 random and hostile model outputs, all unchanged by `validateShowSpec` and all compile.
  - Auth: anon and expired tokens are rejected.
  - Statuses 200, 401 ×2, 405, 400, 500, 502 ×4 and 504 (timeout), with a mocked Gemini.
  - No log line carries the key, the prompt or the token.
- LEAF in Preview 1, 8/8 passed:
  - ai-fallback: the real call left the Lens, signed in, and Snap Cloud answered `FunctionsHttpError 404` for the missing function after 3.6 to 3.9 s. During composing, 6 controls had input paused, the status read "Composing…", the show was paused and the prompt card showed prompt 1. Then Opening played, the card read "AI unavailable / playing Opening", the controls were live again, and the card was gone after 3 s.
  - celebration-conflict-respace: ticks at 54.75, 55.00 and 61.48 s; card "Too dense / 0.1 m apart / min 1.5 m"; chips and Compose at 50 % with input paused. After Respace: "Fixed / Closest 1.6 m / 69 of 300 lit", no button, 0 ticks; hidden on scrub.
  - crossfire-slowdown: "Too fast / 60 m/s / max 5 m/s", then "Fixed / Peak 4.8 m/s / show +23 s".
  - opening-plays, scrub-pauses, console-buttons, console-reach-ik and system-events passed unchanged.
- Logger on the saved project: 0 errors. Warnings: UIKit's deprecated `capitilizationOverride` (2 lines), the engine depth-format notice, SceneMaterialBatcher.
- Startup:
  - `ShowPlayer.start()` blocked 1,526 and 1,586 ms before, and 4.8 to 8.0 ms after (9 runs).
  - Lens reset to stage placed: 2.47 s before, 0.71 to 1.08 s after (4 runs, both previews).
- Staged compile, Crossfire: 12 frames, longest frame 10.8 ms (check segment 0), 44 ms compute, 294 ms wall. Before, compile and check took 4.3 + 22.9 ms in one frame.
- Fit at −20° gaze (limits 16.0° horizontal, 18.5° vertical):
  - Safety card: 13.8 to 14.0° horizontal, −5.8 to −12.1° vertical.
  - Prompt card: 15.8 to 16.0° horizontal, −6.6 to −12.8° vertical.
- Screenshots in `docs/prototype/`:
  - `p3r-before-*` and `p3r-after-*` (card-open, fixed, closeups, hello)
  - `p4-composing.png`, `p4-composing-closeup.png` (ticks visible), `p4-fallback-closeup.png`

**Open issues.**
- G5 is only half done: the fallback is proven, the live test is pending the deploy (`docs/prototype/P4_DEPLOY.md`).
- The prompt card's right edge sits at 16.0°, exactly the view limit (0° margin).
- The spec says the active prompt shows "on the console". It shows on the prompt card in the card slot, because a 74-character prompt does not fit the 19 cm status row at the label size. The prompt uses the label role (0.68°), not body, so prompt 1 fits in 5 lines.
- Card copy uses three lines (headline + detail split at " · "). The words match the spec, but one-line details measure 17 to 20 cm against a card that can be at most about 16.3 cm wide.
- UIKit `Primary` fills the fix button with UIKit's own grey, not a token. Screenshot: `p3r-after-card-open-closeup.png`.
- `Tokens.ts` is in the bake hash, so any copy change needs `npx tsx tools/bake-presets.ts` (the drift test catches it).
- `Copy.respaced` would read "300 of 300 lit" if no drones were turned off.
- The 54.75 and 55.00 s ticks merge into one mark.
- The Gemini field names for `generateContent` (`thinkingConfig.thinkingLevel`, `responseSchema`) were not shown on the current docs pages, which use the Interactions API. `GEMINI_THINKING_LEVEL=off` is the escape hatch. The free tier ends Dec 31, 2026, and free-tier prompts may be used to improve Google products.
- The first Compose includes Snapchat sign-in (2.2 to 3.8 s in the preview).
- `ai-fallback` needs network: offline, the failure would not be a server 404 and the scenario would fail on purpose.
- Tick layering by depth, the recede and the prompt card's readability: feel unproven (needs hardware).

**Next step.** Haval deploys and sets the secrets per `docs/prototype/P4_DEPLOY.md`, then tells Claude. Claude runs the live test with the three prompts and reports G5.

**Learned.** The Lens runtime has no `AbortController`, so `functions.invoke` with a `timeout` fails before the request leaves the device. The first fallback test passed for that wrong reason, so a fallback test must assert why the call failed, not only that it fell back.

## 2026-12-02 · P4 part 2: card margin, Fixed copy, G5 live test (gate G5 live half failed)

**Goal.** Give the prompt card at least 1° of margin inside the view, drop "lit" from the Respace Fixed copy when no drones were turned off (re-bake, drift test), then run the G5 live test in Preview 1 with the three sample prompts and the forced failure. Haval deployed `choreograph` with "Verify JWT with legacy secret" on and set `GEMINI_API_KEY` and `GEMINI_MODEL=gemini-3.8-flash`.

**Agents and skills.** specs-leaf-write-scenarios and specs-leaf-run-in-preview (patterns from earlier sessions), LEAF MCP tools. No agents. Supabase connector checked (it only sees an unrelated project, not Snap Cloud `skycue`).

**What changed.**
- `Core/Tokens.ts`: `Copy.respaced` shows "· N of M lit" only when Respace turned drones off ("Closest 1.6 m" otherwise). New core test. `PresetsBaked.ts` re-baked (hash 1201e94b…, 113.3 KB, data unchanged apart from the hash).
- `Lens/ConsoleUI.ts`: `CONSOLE_ZONE.shiftXCm = -2`. The console and both docked cards move 2 cm left. The card could not get narrower: at the 0.68° label size prompt 1 needs 14 cm of inner width to fit 5 lines in the 8.5 cm inner height (12.25 cm gives 7 lines), measured with the font's advance widths.
- `Lens/SafetyView.ts`: its fit log now runs one frame later, after the console is placed (it was reading the authored pose).
- `Lens/ChoreographClient.ts`: on an HTTP error it reads the body as text; it shows the function's `{error}` if present, otherwise a one-line excerpt (at most 160 characters).
- `Lens/ComposeFlow.ts`: read-only `lastRun` (prompt, client result, staged compile, press-to-playing) for tests.
- New dev scenario `_DevTests/Leaf/AiLiveScenario.ts` (`ai-live`, parameters `prompt` 1 to 3 and `mode` live/fail), registered in `LeafIndex`.
- `docs/prototype/P4_DEPLOY.md`: measured notes (502/504 bodies replaced by the platform; the legacy JWT check accepts the Snap Cloud user token).
- Scene: `LEAF Plugin Bridge` disabled again (the LEAF panel had re-enabled it). Preview 1 camera reset, pitch −12°. Saved.

**How it was verified.**
- `npx tsx tools/core-tests.ts`: before re-baking the drift test failed as expected (2 failures: stale hash, rebake mismatch); after re-baking 368 passed, 0 failed. `tools/edge-tests.ts`: 54 passed, 0 failed.
- Fit at −20° gaze (Preview 1 log): prompt card right corners 14.7° / 14.8° (were 15.8° / 16.0°), 1.2° inside the logged 16.0° half-view (1.35° inside the measured 16.15°). Safety card 12.7° / 12.8°.
- G5 live, `ai-live` in Preview 1, each run a real signed-in call (sign-in attempt 1 every time, 1.5 to 3.0 s):

  | Run | Result | Press to playing | Call after sign-in | Lens sees |
  |---|---|---|---|---|
  | Prompt 1 (3 runs) | fallback, Opening | 7.45 / 5.46 / 4.79 s | 4.4 / 3.9 / 3.1 s | 502, body `error code: 502` |
  | Prompt 2 | fallback, Opening | 4.99 s | 3.1 s | 502, body `error code: 502` |
  | Prompt 3 | fallback, Opening | 16.95 s | 15.4 s | 504, body `error code: 504` (the function's 15 s Gemini timeout) |
  | Forced failure (DEV flag) | fallback, Opening, PASSED | 2.00 s | 0.25 s | 404 `{"code":"NOT_FOUND",…}` |

  No AI show was produced, so there is no spec, validation or safety verdict to report for any prompt. Screenshots: `docs/prototype/p4-live-prompt1.png`, `p4-live-prompt2.png`, `p4-live-prompt3.png`, `p4-live-forced-failure.png` (each with LEAF's result banner at the top).
- Regression LEAF in Preview 1 after the changes: 8/8 passed (opening-plays, scrub-pauses, console-buttons, console-reach-ik, system-events, celebration-conflict-respace with "69 of 300 lit" unchanged, crossfire-slowdown, ai-fallback).
- Logger on the final refresh: 0 errors; warnings only UIKit's deprecated `capitilizationOverride` (2 lines) and the engine depth-format notice. `start()` blocked 5.3 ms.

**Open issues.**
- G5 live half fails: every live call ended in 502 (prompts 1 and 2) or 504 (prompt 3). The function runs and passes the JWT check, but its 502 reason is invisible: the platform replaces 5xx bodies, and the function logs only status, latency and prompt length. Prompt 3 timing out at 15 s suggests Gemini accepts the request (a bad key, model name or field would fail fast for every prompt), but this is an inference.
- `_DevTest FitCheck` still models a centered console (no 2 cm shift).
- `ai-live` leaves LEAF's result banner in screenshots even with `__leaf__diagnostic_report_duration_ms` 0.
- The 401 contingency did not occur; the function was not changed.

**Next step.** Haval picks how to get the 502 reason (options in the session report), then the live test is run again.

**Learned.** Snap Cloud passes 4xx bodies through but replaces 502 and 504 bodies with its own "error code" page, so an Edge Function that reports upstream failures as 5xx needs another channel (log line or header) to say why.

## 2026-12-03 · P4 live test 1 fix: retry, fallback model, reason codes in the log (gate G5, live half pending redeploy)

**Goal.** Haval found the cause of live test 1 in Google AI Studio usage: all 5 requests reached Gemini (1,425 input tokens, 0 output) and got 503 ServiceUnavailable (model overloaded). Key, model name and request shape are fine. Free tier on this key for `gemini-3.8-flash`: 5 RPM, 250K TPM, 20 RPD. Inside the existing 15 s upstream budget: retry once on 503/429, then one fallback model, and report which model answered. Option B approved: the log line may carry fixed reason codes, `finishReason`, the attempt count and the model. Tests, spec section 8 and the deploy steps. No live test (daily limit).

**Agents and skills.** One web-fetch agent read the current Gemini docs (aistudio.google.com/docs: models, pricing, rate limits, the 3.5 Flash-Lite and 3.8 Flash model pages, the 3.6 what's-new page). No CLAD skills needed: no Lens files changed.

**What changed.**
- `supabase/functions/choreograph/index.ts` (still one self-contained file, no imports):
  - On Gemini 503 or 429 only: wait 1 s ± 25 % jitter and try `GEMINI_MODEL` once more. If that also ends in 503 or 429, try `GEMINI_FALLBACK_MODEL` once (new optional secret, default `gemini-3.5-flash-lite`, `off` disables it, skipped when equal to the primary). Every other failure ends the call with no retry.
  - One shared deadline (15 s) for all attempts and the wait. An attempt starts only with at least 3 s left; if the wait does not fit, the fallback runs at once. Each attempt is aborted at the shared deadline.
  - The fallback gets no thinking config. The docs list `minimal` (default), `medium` and `high` for 3.5 Flash-Lite, not `low`, and 3.8 Flash rejects `minimal`.
  - The response `model` is the model that answered. Client error strings are unchanged.
  - One log line: `status, latencyMs, promptLength, reason, finishReason, attempts, trail, model`. Reason codes come from a fixed list (`model_http_NNN` by pattern). `finishReason` is allowlisted to Gemini's enum names, otherwise `UNRECOGNIZED`. The model must look like `gemini-*`, otherwise `unrecognized`. A final guard replaces any line that contains the key, the prompt or the Authorization header with `{status, reason: "log_redacted"}`. A body read that is aborted now counts as `model_timeout`; it used to be a "no usable show" 502.
- `tools/edge-tests.ts`: 91 checks (was 54). Added: retry and fallback paths with mocked 503/429; no retry on 400, 500, network errors, invalid JSON or no answer; overrides and `off`; the jitter range; the shared budget in real time (scaled to 600 ms, 100 ms wait, 150 ms minimum attempt); the production constants; a hostile-Gemini leak test (error bodies, answers and finishReasons echoing the prompt and the key, model env set to the key or the prompt, a key shaped like a model id); a 200-string fuzz of `logLine`.
- `docs/PROTOTYPE_SPEC.md` section 8: retry and fallback, `model` = the model that answered, the approved log fields and codes. Status line updated.
- `docs/prototype/P4_DEPLOY.md`: fallback model facts and the quota note (up to 3 requests per Compose, 2 on 3.8 Flash), the `GEMINI_FALLBACK_MODEL` secret row, redeploy steps, the new log line example, a troubleshooting table keyed by log `reason`.

**How it was verified.**
- `npx tsx tools/edge-tests.ts`: 91 passed, 0 failed. `npx tsx tools/core-tests.ts`: 368 passed, 0 failed.
- Mutation check of the new tests (each bug planted, then the file restored): no retry → 6+ failures; prompt added to the log → caught by the guard, field checks fail; guard disabled → 2 failures (key-shaped model id); per-attempt timeout instead of the shared deadline → the budget test fails (909 ms against a 600 ms budget).
- `tsc --strict --noEmit` on the function: 0 errors.
- Lens Studio: recompile succeeded; Headless Preview refresh 0 errors, 0 warnings. No AiPreviewAgent objects; every `_DevTest` and `LEAF Plugin Bridge` disabled. No Lens files changed, so no project save was needed.
- Not verified: the function against the real Gemini or Snap Cloud (no redeploy yet, no live test by request).

**Open issues.**
- G5 live half still open: needs Haval's redeploy, then the live test.
- Retrying a 429 after 1 s rarely helps against a per-minute or per-day quota on the same model; the fallback (separate per-model limits) is what helps there.
- Free-tier limits for `gemini-3.5-flash-lite` were not on the docs pages read; check them in AI Studio.
- The Lens still shows only `error code: 502/504` for those statuses; the reason is in the function log, not in the Lens.
- Gemini's `finishReason` list is from the API reference as known; a newer value logs as `UNRECOGNIZED`.

**Next step.** Haval redeploys per `docs/prototype/P4_DEPLOY.md` ("Redeploy after a code change"), then Claude runs the live test with the three prompts and reads the log `reason` and `trail` for each call.

**Learned.** Model ids are not interchangeable even within one family: the default and fallback models accept disjoint sets of thinking levels, so a fallback has to carry its own request settings.

## 2026-12-03 · P4 live test 2 (gate G5, live half)

**Goal.** After Haval redeployed `choreograph` with the retry and fallback change (`GEMINI_FALLBACK_MODEL` unset, so `gemini-3.5-flash-lite`), run the G5 live test while saving quota: prompt 1 once, then prompts 2 and 3 once each only if prompt 1 succeeds. Never repeat a failed prompt. No code changes.

**Agents and skills.** LEAF MCP tools (`ai-live` scenario from live test 1), lens-js-debugger (tried for the in-air screenshot, not usable, see open issues). No agents. The Supabase connector still sees only an unrelated project, not Snap Cloud `skycue`.

**What changed.**
- Screenshots: `docs/prototype/p4-live2-prompt1.png`, `p4-live2-prompt2.png`, `p4-live2-prompt3.png`, and `p4-live2-ai-show-in-air.png` (a crop of the prompt 1 frame).
- `LEAF Plugin Bridge` was enabled for the runs, then disabled again. Preview 1 camera reset, pitch −12°. Saved. No scripts, assets or scene content changed.

**How it was verified.** `ai-live` in Preview 1, one real signed-in call per run (Snapchat sign-in attempt 1 each time, 2.4, 1.5 and 1.5 s, included in the times below).

| Run | Result | Press to playing | Client round trip / server `latencyMs` | Model that answered | Lens validator changes | Safety |
|---|---|---|---|---|---|---|
| Prompt 1 | AI show "Calm Wedding Opening": ring gold 30 m, heart rose 40 m, "LOVE" warm 50 m; 75 s | 10.92 s | 9,960 / 6,685 ms | `gemini-3.5-flash-lite` | 0 | 2 speed issues: 6.58 m/s at 32.00 s, 5.17 m/s at 43.50 s (Slow down prepared for both) |
| Prompt 2 | Fallback, Opening; LEAF FAILED as designed (`expected ai`) | 17.10 s | 17,097 ms, `504`, body `error code: 504` | none | n/a | n/a |
| Prompt 3 | AI show "New Year 2027": "3", "2", "1" gold 30 m, starburst white 60 m, "2027" sky 50 m; 80 s | 14.91 s | 8,852 / 6,831 ms | `gemini-3.5-flash-lite` | 0 | 6 issues: speed 6.18, 22.94, 10.86 m/s (Slow down prepared); density 1.42, 1.48, 1.48 m at 36.08, 50.40, 65.56 s (no fix prepared) |

- Staged compile: prompt 1 took 17 frames, longest 113.6 ms (assignment 1), compute 683 ms. Prompt 3 took 26 frames, longest **1,614.6 ms** (assignment 4), compute 4,991 ms, wall 6,049 ms. No compile-log clamps either time.
- Both AI shows played and paused at their first issue with the card open ("Too fast / 6.6 m/s / max 5 m/s", "Too fast / 6.2 m/s / max 5 m/s").
- The function log lines (reason, trail, attempts, finishReason) were not read: the Snap Cloud logs are only in the dashboard.
- Logger since the first run: 0 engine `E` lines. The only error-level lines are LEAF's two `FAILED` lines for prompt 2. Warnings come from packages or the engine only: depth-format fallback, SceneMaterialBatcher, UIKit `capitilizationOverride`.
- Saved: 0 AiPreviewAgent objects, every `_DevTest` and `LEAF Plugin Bridge` disabled, and `Scene.scene` unchanged on disk.

**Open issues.**
- Both AI shows came from the fallback model. By the function's code that means `gemini-3.8-flash` answered 503 or 429 first, but the trail is unconfirmed until Haval reads the three log lines.
- The prompt 2 504, 15.6 s after sign-in, looks like the 15 s budget ran out (`model_timeout`?). This is an inference; the log line will say.
- Prompt 3 has three density issues with no fix. The spec only defines Respace for holds, so a density issue during a transition has no fix. What the card shows when playback reaches one is not checked.
- One 1.6 s frame during Composing (prompt 3, assignment stage 4). On a device this is a visible freeze.
- The AI picks transitions that break the 5 m/s limit (up to 22.9 m/s), so every AI show so far opens with issues.
- `p4-live2-ai-show-in-air.png` is a crop, not a separate capture: it still shows the conflict ring and the leader line. A clean shot needs a seek without a Lens reset. The JS debugger needs the `websockets` pip package, which was not installed.
- Quota: this session used up to 9 Gemini requests, at most 6 of them on `gemini-3.8-flash`.

**Next step.** Haval pastes the three `choreograph` log lines and decides on the density-in-transition, 1.6 s frame and AI speed-awareness issues. Then P5.

**Learned.** The fallback model, not the primary, delivered every live AI show, so the fallback made G5 pass and not just a backup. The AI shows also have more issues than the presets, which exercises the safety layer.

## 2026-12-03 · P4 review: Fix all, Respace for a move, per-frame compose budget

**Goal.** Apply Haval's three P4 review decisions and update the spec sections they touch: (1) one button "Fix all · N" that fixes every issue, re-checks and repeats, with the total cost on the Fixed card; (2) a fix for density during a transition (scale both end formations by the needed factor + 5 %), so no issue appears without a fix button; (3) no frame may block more than 50 ms while composing, with LAPJV resumable under a per-frame budget. Prove 1 and 2 on the two live test 2 AI specs, saved as fixtures, without calling Gemini.

**Agents and skills.** No agents. LEAF MCP tools (new `fix-all` scenario plus the 8 regression scenarios), Lens Studio MCP (recompile, scene-graphql, camera, screenshots, editor save), Node `npx tsx` for the core and edge tests.

**What changed.**
- Fixtures: `tools/fixtures/ai-live2-prompt1.json` and `ai-live2-prompt3.json`, rebuilt from the live test 2 `ai-live` log lines (notes were not logged). They reproduce the logged verdicts exactly. `Assets/_DevTests/Leaf/AiFixtures.ts` mirrors them for the Lens; a core test keeps the two equal.
- `Core/Assignment.ts`: LAPJV is resumable (generators yield between chunks of 12 cost rows, the column and row reductions, and 64 scanned columns of an augmenting path). It returns exactly the one-go result.
- `Core/Safety.ts`: a density issue in a move whose ends are well spaced gets the new fix `respaceMove`. The staged check yields after every sample. The separation grid now uses cells of 2 × min separation with 27 neighbours instead of 1 × with 125: the same pairs, about 20× less check time in the Lens. The grid is zero-initialised (no fill) and is allocated once, 1 s after start.
- `Core/Fixes.ts`: `respaceMoveSteps` (an exact scaled copy of both ends: size and outline spacing scale together, capped at 80 m and the envelope); `fixAllSteps` (Respace first, then Slow down, a full re-check per round, at most 4 rounds, keeps the best result, logs anything left); `fixButtonFor`; Fix all copy for the Fixed card.
- `Core/Compiler.ts`: `recompileScenesSteps` (several scenes at once); formation building yields between sampling attempts; internal `spacingM` on `SceneSpec`, which cannot be set from input.
- `Core/Tokens.ts`: `Copy.fixAll` ("Fix all · N") and `Copy.fixedAll` ("Closest 1.6 m · show +22 s", "Show +22 s · 69 of 300 lit", ...).
- `Lens/ShowPlayer.ts`: 20 ms per-frame budget. Each frame stops before a chunk that would not fit, predicted from the slowest chunk of its stage. The compile log now lists per-stage chunk times, with a progress line every 2 s. Pressing a fix that is still computing now applies it once ready (it used to finish it in one blocking frame). `Lens/SafetyView.ts`: the button label is "Fix all · N" when there is more than one issue group.
- LEAF: `FixAllScenario.ts` registered as `fix-all` (prompt 1 or 3, phase before or after).
- Spec: status line, section 3 copy, section 5 (resumable solver, frame budget), section 6 (grid, Respace for a move, Fix all, every issue has a fix), section 9 (fixtures), section 10 (P5 LEAF list).
- Re-baked presets: the baked data is identical, only the inputs hash changed.
- Screenshots: `docs/prototype/p4r-fixall-prompt3-before.png`, `-after.png`, `p4r-fixall-prompt1-before.png`, `-after.png` (taken at pitch −20° so the card is in frame).

**How it was verified.**
- Core tests 421 passed, 0 failed; edge tests 91 passed, 0 failed. Both fixtures reach 0 issues with one Fix all: prompt 1 "Fix all · 2", 75 → 79 s, "Fixed / Closest 1.5 m / show +4 s"; prompt 3 "Fix all · 6", 1 round, 80 → 102 s, closest 1.57 m, "Fixed / Closest 1.6 m / show +22 s".
- LEAF `fix-all` in Preview 1: prompt 3 before and after PASSED, prompt 1 before and after PASSED. The Lens printed the same change lines and cards as Node.
- Prompt 3 longest compose frame (Lens Studio in front): **30.1 ms** (assignment 2 cost), longest chunk 22.1 ms, 373 frames, compute 2.44 s, wall 9.6 s. A second, partly throttled run: 37.7 ms. Before this work it was 1,614.6 ms.
- Prompt 1 longest frame: 19.8 ms (compute 0.5 s, wall 0.9 s).
- Regression LEAF, all PASSED: opening-plays, scrub-pauses, console-buttons, console-reach-ik, system-events, celebration-conflict-respace (still one "Respace", "69 of 300 lit"), crossfire-slowdown, ai-fallback (forced 404, no Gemini call).
- Logger after the final recompile: 0 errors. Warnings only from the engine or packages: depth-format fallback, SceneMaterialBatcher, UIKit `capitilizationOverride`. The LEAF FAILED lines earlier in the log came from measurement runs, described under open issues.
- Saved: 0 AiPreviewAgent objects, every `_DevTest` and `LEAF Plugin Bridge` disabled, Preview 1 camera reset and set to pitch −12°. `Scene.scene` is unchanged on disk.

**Open issues.**
- macOS throttles Lens Studio when it is not the front app (every thread at priority 4). Throttled runs were 7–20× slower, with 100–140 ms OS pauses inside chunks that average 1–3 ms. They failed the 50 ms check (one throttled prompt 3 run took 274 s wall). With Haval's OK, Lens Studio was brought to the front for the passing runs. Every Lens timing in this project, G5 included, depends on this.
- G5 time: the prompt 3 compose (now including Fix all) takes 9.6 s of wall time in the foreground, against about 6 s for the old one-frame compile. With the 8.9 s network call of live test 2 that is about 18.5 s press to playing, close to the 20 s limit. Not measured live (no Gemini call this session).
- Fix all can leave issues: in 80 random AI-like specs, 10 of 79 were left with 1–2 issues (formations near the 80 m cap, or a round that makes no progress). The card then still says "Fixed", and there is no partial state. Haval to decide the copy.
- Crossfire-naive (dev, deliberately reversed assignment) cannot be fixed by scaling. Fix all stops and logs what is left (a known limit, in the tests).
- N counts issue groups, not raw issues (prompt 3: 6 groups = 6 issues; Celebration: 3 issues = 1 group, so it stays "Respace").
- Respace for a move scales a formation through an internal `spacingM`; it is not part of the authored ShowSpec.
- Feel unproven on SPECS hardware: frame times and Fix all response come only from the preview.
- Prompt 1 "after" screenshot shows LEAF's "PASSED" overlay in the top corner.

**Next step.** Haval reviews the screenshots and decides on the partial Fix all card and on the G5 time margin, then P5.

**Learned.** The Lens preview runs this JS 20–140× slower than Node, and the spread comes from macOS throttling a background Lens Studio as much as from the code. Measure with Lens Studio in front, and keep every chunk small enough that even a slow frame stays under the limit.

## 2026-12-03 — P4 review decisions: "Fixed" only at zero issues, play while checking, model secrets

**Goal.** Apply Haval's three decisions after the Fix all commit: (1) never say "Fixed" unless the show has zero issues: Respace for a move turns drones off when the 80 m cap stops it, then a "Partly fixed" card for anything left; (2) start playback as soon as the compile is done, check and prepare fixes during takeoff, hold with "Checking…" when playback reaches an unchecked part, and measure compose-to-playing for both AI fixtures with Lens Studio in front; (3) read the Edge Function and give the secret values for gemini-3.5-flash-lite as primary and gemini-3.8-flash as fallback (no edit, no Gemini call).

**Agents and skills.** No agents. Skill `ls-clad:specs-audio` (playback modes). LEAF MCP tools (new `check-hold` and `partly-fixed`, `fix-all`, the 8 regressions), Lens Studio MCP (recompile, logs, scene-graphql, camera, editor save), Node `npx tsx` for the core and edge tests and the scratchpad study of 80 random shows.

**What changed.**
- `Core/Fixes.ts`: move Respace thins both end formations evenly (count / (needed factor + 5 %) per round, at most 6 rounds) when the bounds stop the scale; the thinning is undone if it does not clear the move. `cardAfterFix` and `worstIssue` (largest excess over its limit) give the Partly fixed card; the Fixed card is used only at zero issues.
- `Core/Tokens.ts`: `Copy.partlyFixedHeadline`, `partlyFixed`, `issueValue` (two decimals below 0.1 m), `checking`.
- `Core/Safety.ts`: optional `CheckProgress` (checked, violation, done) on the staged check; the speed issue is computed before the samples so it is announced before playback reaches it. Same reports as before.
- `Lens/ShowPlayer.ts`: the staged job compiles, then loads the show as a step of its own at the start of a frame once the check covers 0.5 s, then checks and prepares fixes while it plays. Playback holds before the checked point or a found violation until the report is ready (`isWaitingForCheck`, resumes 0.5 s ahead). A pressed fix still being prepared applies when ready. Partly fixed issues do not stop playback again. Slow compose frames (over 30 ms) are logged with their chunk time and the time outside the chunks.
- `Lens/AudioCues.ts`: the swell is LowLatency and warmed silently at start. In LowPower its first `play()` blocked the script 48–160 ms.
- `Lens/SafetyView.ts`: Partly fixed card in warn, no button, ring on the worst issue left, no chime or ripple. `ConsoleUI.ts`: ticks and the Safe verdict when the report arrives, "Checking…" in warn. `ComposeFlow.ts`: done at playing, callbacks guarded per run.
- LEAF: `CheckHoldScenario.ts` (`check-hold`), `PartlyFixedScenario.ts` (`partly-fixed`); `FixAllScenario.ts` and `AiLiveScenario.ts` report compose-to-playing and report time.
- Spec: status line, sections 3, 5, 6, 10. Presets re-baked (data identical, hash only).

**How it was verified.**
- Core tests 445 passed, 0 failed; edge tests 91 passed, 0 failed.
- 80 random AI-like shows (seed 4242): 79 with issues, **0 left after one press** (was 10); full recheck agrees; 13 shows turn drones off, worst scene keeps 16 % lit. Other samples: seed 99 leaves 1 of 78; the wider generator leaves 2 of 75 (a single-group fix that creates a new issue).
- Compose-to-playing, Lens Studio in front: prompt 3 **1.38–1.54 s** (report 1.62–1.83 s, Fix all ready 4.5–5.0 s, 0 holds after the load deferral); prompt 1 **0.56–0.65 s** (report 0.84 s and 2.62 s in two runs, Fix all ready 1.1 s and 5.9 s).
- LEAF, all PASSED in the final runs: fix-all prompt 3 and prompt 1 (after), check-hold (held at 35.000 s with "Checking…", card exactly at 36.00 s, "Fix all · 6", 6 ticks, Fixed after), partly-fixed ("Partly fixed / 2 issues left / 0.2 m apart", ring on density 0.20 @53.73 s, no chime, played past it), opening-plays, scrub-pauses, console-buttons, console-reach-ik, system-events, celebration-conflict-respace, crossfire-slowdown, ai-fallback.
- Logger after the final recompile: 0 errors; warnings only UIKit `capitilizationOverride` ×2, depth-format fallback ×8, SceneMaterialBatcher ×2. Startup: start() blocked 5.4 ms, swell warmed in 21.2 ms.
- Saved: 0 AiPreviewAgent objects, every `_DevTest` and `LEAF Plugin Bridge` disabled, Preview 1 camera reset and set to pitch −12°. `Scene.scene` unchanged on disk.

**Open issues.**
- 50 ms rule: our chunks now stay ≤ 21 ms (the load step 10–21 ms), but 2 of 6 measured AI composes still had one frame over 50 ms (77.1 ms, 55.7 ms). The diagnostic shows 25 chunks summing 15.3 ms plus **40.5 ms outside any chunk**: a pause in the engine or preview host (likely garbage collection now that the show plays during the check), not compose work. One fix-all run FAILED on it before the final passing runs; check-hold has no frame assertion.
- A single-group fix can create a new issue (seeds above); Fix all handles it, one fix does not.
- Decision 3 needs a code change for the fallback's thinking level: the fallback request sends no thinking config, so gemini-3.8-flash would run at its own default. A new optional secret `GEMINI_FALLBACK_THINKING_LEVEL` would fix it.
- Feel unproven on SPECS hardware: all timings are from the preview.

**Next step.** Haval decides on the outside-chunk pauses (trace them with a Perfetto capture, or cut allocations during playback) and on the fallback thinking secret, then P5.

**Learned.** A "frame budget" only covers what the loop measures: audio `play()` in LowPower and engine pauses between chunks can each break 50 ms on their own, so log the time outside the chunks as well as the chunks.

## 2026-12-03 — P4 review decisions: frame pauses, a single fix loops, fallback thinking secret

**Goal.** Apply Haval's three decisions: (1) option b, time-boxed: cut per-frame allocations in playback and the check, re-measure 6 AI composes with Lens Studio in front, and add the frame rule to the spec (our chunks under 50 ms per frame; an occasional engine pause under 100 ms accepted and reported); stop and report if one simple pass does not help, no tracing; (2) a single fix keeps fixing what it causes with the Fix all loop, then re-run the second seed and the wider generator; (3) add the optional secret `GEMINI_FALLBACK_THINKING_LEVEL`, extend the edge tests, list the exact secrets and redeploy steps in `P4_DEPLOY.md`. No Gemini call.

**Agents and skills.** No agents. Skill `ls-clad:editor-api` (`save-project-safe`). LEAF MCP tools (fix-all ×7 and the 10 regressions), Lens Studio MCP (recompile, logs, scene-graphql, preview camera, preview list), Node `npx tsx` for the core and edge tests and the random-show study (last session's script, copied to the scratchpad with a seed argument).

**What changed.**
- `supabase/functions/choreograph/index.ts`: the fallback attempt sends the thinking level from `GEMINI_FALLBACK_THINKING_LEVEL` (unset or `off`: no thinking config, as before). `GEMINI_THINKING_LEVEL` still applies to the primary only. Code defaults unchanged.
- `tools/edge-tests.ts`: 9 new checks (fallback-only level, `off` and empty, the primary level never reaches the fallback, unused when the primary answers, never logged, and the exact deploy secrets: 3.5 Flash-Lite `minimal` twice, then 3.8 Flash `low`).
- `docs/prototype/P4_DEPLOY.md`: the five exact secrets (`GEMINI_MODEL=gemini-3.5-flash-lite`, `GEMINI_THINKING_LEVEL=minimal`, `GEMINI_FALLBACK_MODEL=gemini-3.8-flash`, `GEMINI_FALLBACK_THINKING_LEVEL=low`, plus the key), the role swap, the quota per Compose, a "Redeploy for the fallback thinking level" section, and the 400 troubleshooting row.
- `Core/Fixes.ts`: `applyFixLoopSteps`: a single group's fix is round 1; if issues are left, the Fix all loop (`fixRoundsSteps`, shared with `fixAllSteps`) runs up to 4 rounds in total and keeps the best result; the group's own fix is always kept. `FixResult.followUps` counts the extra fixes; the Fixed card then uses the total-cost copy. `prepareFixesSteps` and `ShowPlayer`'s unprepared-fix path use it. `Core/Bake.ts` carries `followUps`.
- Allocation pass (playback and the check):
  - `Core/Safety.ts`: the sample loop keeps the closest pair and the worst bounds excess as plain numbers; `SeparationGrid.closest` returns the distance and leaves the pair in fields; sample positions are computed inline; stage labels are made once per segment; the report loop has no closure.
  - `Core/Assignment.ts`: LAPJV stage labels are made once per label (no template string per chunk).
  - `Lens/ShowPlayer.ts`: stage classes are memoized (the regex ran twice per chunk); `label` and `clock` are rebuilt only when the segment or the shown second changes; `lastTime` is a loop. New `longestChunkSumMs` and `longestOutsideMs` per job (and in the compose log line); the load step counts as our chunk time.
  - `Lens/ConsoleUI.ts`: the chip mirror iterates a list made once; the recede has no array spread. `Lens/SafetyView.ts`, `Lens/PromptCard.ts`: reused vectors for the fade, pulse and ripple; `Theme.lightInto` writes into a reused vec4 and parses each token once.
- LEAF: `FixAllScenario.ts` asserts our chunk time per frame under 50 ms and any frame under 100 ms, and prints both; `CheckHoldScenario.ts` prints both.
- Spec: status line, section 5 (frame rule, no per-frame allocations), section 6 (a single fix keeps fixing), section 8 (fallback thinking secret, deployed secrets), section 10 (fix-all criterion), section 8 deploy line.
- Presets re-baked: data identical to the committed file, only the inputs hash changed (`0fa4baef…`).

**How it was verified.**
- Core tests 454 passed, 0 failed (new section: seed 99 and the wider generator end safe on every show, a full check agrees, at least one single fix needed the loop, the looped card states the total cost, a fix that is safe at once is unchanged). Edge tests 100 passed, 0 failed. `tsc --strict` on the function: 0 errors.
- Mutation checks (planted, then restored): fallback sends no thinking config → 2 edge failures; fallback reuses the primary level → 5 failures; loop disabled → 4 core failures (seed 99 R57 density 1.41 at takeoff; wide R16 speed 5.89, R71 speed 5.20).
- Random AI-like shows, one press (Node): seed 4242 0 of 79 left (unchanged); **seed 99 0 of 78 left (was 1)**; **wider generator 0 of 75 left (was 2)**; extra seeds 7 and 31: 0 of 76, 0 of 78. In these runs 1, 2, 1 and 1 single fixes needed the loop.
- 7 AI composes with Lens Studio in front (`fix-all`, fixtures, no network), all PASSED:

  | Run | Most chunk time in a frame | Longest frame | Most outside the chunks | Compose to playing | Report | Fix all ready |
  |---|---|---|---|---|---|---|
  | Prompt 3 #1 | 44.7 ms (load) | 44.7 ms | 0.2 ms | 3.51 s | 3.85 s | 10.1 s |
  | Prompt 3 #2 | 45.8 ms (load) | 45.8 ms | 0.3 ms | 3.52 s | 3.81 s | 16.7 s |
  | Prompt 3 #3 | 45.0 ms (load) | 45.0 ms | 0.2 ms | 3.54 s | 3.83 s | 10.0 s |
  | Prompt 3 #4 (hidden preview closed) | 45.9 ms (load) | 45.9 ms | 0.2 ms | 3.47 s | 3.74 s | 9.8 s |
  | Prompt 1 #1–3 | 27.8–28.1 ms | 27.8–28.1 ms | 0.2 ms | 1.62–1.66 s | 1.78–1.83 s | 2.0 s |

  Plus the check-hold compose: 45.7 ms (load), 0.2 ms outside. Last session 2 of 6 composes had a frame over 50 ms (77.1, 55.7 ms, with up to 40.5 ms outside the chunks); now 0 of 8, and the time outside the chunks is at most 0.3 ms. Longest real frames (rendering included): 42–89 ms.
- LEAF regressions, all PASSED: check-hold (held at 35.000 s with "Checking…", card at 36.00 s, "Fix all · 6", Fixed after), partly-fixed ("Partly fixed / 2 issues left / 0.2 m apart", ring on density 0.20 @53.73 s, played past it), opening-plays, scrub-pauses, console-buttons, console-reach-ik, system-events, celebration-conflict-respace, crossfire-slowdown, ai-fallback (forced 404 after 3.83 s, no Gemini call).
- Logger since the regressions: 0 error lines; warnings only from the engine or packages (depth-format fallback, SceneMaterialBatcher, UIKit `capitilizationOverride` ×2 per reset). Startup in Preview 1: `start()` blocked 5.1–6.5 ms (19 resets).
- Saved with `save-project-safe`: 0 AiPreviewAgent objects, every `_DevTest` and `LEAF Plugin Bridge` disabled (the bridge was enabled for the runs), Preview 1 camera reset and set to pitch −12°. `Scene.scene` unchanged on disk.

**Open issues.**
- Our own chunks pass the 50 ms rule with little margin: the load step takes 44.7–45.9 ms (last session 10–21 ms), and a single LAPJV cost chunk takes 21–29 ms (last session at most 2.9 ms). The same pattern is already in last session's final run (04:22: load 45.8 ms, cost chunk 31.6 ms), before this session's code, so it is not from the allocation pass. The idle swell warm-up also went from 21 ms to 36–76 ms, which fits the load step (it plays the swell), but this is an inference. Closing the hidden Headless Preview changed nothing. Not traced, per the time box.
- Wall times are slower than last session for the same compute (2.6 s): prompt 3 compose to playing 3.5 s (was 1.4–1.5 s), Fix all ready 9.8–16.7 s (was 4.5–5.0 s), because the slow cost chunks make the budget loop end frames early (375–689 frames instead of about 140). With the 8.9 s network call of live test 2, press to playing would be about 12.5 s, still under 20 s.
- The secret change needs Haval's redeploy (secrets and code); the function was not called.
- Feel unproven on SPECS hardware: all timings are from the preview.

**Next step.** Haval sets the secrets and redeploys per `P4_DEPLOY.md`, and decides whether the 45 ms load step and the slow cost chunks need a look before P5 (for example moving the swell start out of the load step, or reusing the cost matrix between assignments). Then the live test and P5.

**Learned.** Removing allocations from the frame loop moved the measured pause out of the gaps between chunks (40 ms → 0.3 ms), but the heaviest frames are now single steps of our own, so the rule has to be measured per chunk, not per frame.

## 2026-12-03 · P4 live test 3, P4 closed (gate G5)

**Goal.** Haval redeployed `choreograph` and set the five secrets from `P4_DEPLOY.md` (primary `gemini-3.5-flash-lite` at `minimal`, fallback `gemini-3.8-flash` at `low`). Run the G5 live test once per sample prompt, never repeating a failed prompt. For each run, report press to playing, the model that answered, whether the spec passed the Lens validator unchanged, the safety verdict, and whether the fix reached "Fixed". Save screenshots, including one clean shot of an AI show in the air with no card open and no LEAF banner. Close P4.

**Agents and skills.** No agents. Skills: `ls-clad:specs-leaf-run-in-preview` and `ls-clad:editor-api` (`save-project-safe`). Tools: LEAF MCP (`ai-live` ×3, `ai-fallback`) and Lens Studio MCP (recompile, logs, scene-graphql, preview camera and config, screenshots). Node `npx tsx` for the core and edge tests.

**What changed.**
- `_DevTests/Leaf/AiLiveScenario.ts`, `LeafIndex.ts`: new parameter `fix` (default `"1"`). When the AI show has issues, the scenario plays into the first issue and pinches the card button (Fix all · N or the single fix) with a LEAF interactor, then reports the card it ends on (Fixed or Partly fixed) and asserts Fixed. It also leaves two delayed steps on the ShowPlayer so screenshots need no second call or Lens reset: at +1 s it hides LEAF's result overlay (it reaches into LEAF's private `Logger.overlay`), and at +25 s it scrubs to the middle of the last hold and pauses, which closes the card.
- Screenshots in `docs/prototype/`:
  - Clean in-air shots from the start pose (−12°), no card, no banner: `p4-live3-ai-show-in-air.png` (prompt 1, LOVE) and `p4-live3-prompt3-in-air.png` (2027).
  - `p4-live3-prompt1-in-air-gaze-20.png`: LOVE at −20° with the console.
  - Cards at −20°: `p4-live3-prompt1-safe.png` (Safe status and prompt card), `p4-live3-prompt2-fixed.png`, `p4-live3-prompt3-fixed.png`.
- `LEAF Plugin Bridge` was enabled for the runs, then disabled again. No Lens product code, function code or secrets changed.

**How it was verified.** `ai-live` in Preview 1 with Lens Studio in front. Each run made one real signed-in call (Snapchat sign-in attempt 1 every time, included in the times), and each scenario PASSED.

| Run | Press to playing | Client round trip / server `latencyMs` | Model that answered | Lens validator changes | Safety verdict | Fix |
|---|---|---|---|---|---|---|
| Prompt 1: "Wedding Opening" (ring gold 30 m, heart rose 40 m, "LOVE" warm 50 m), 78 s | 7.19 s | 5,075 / 1,106 ms | `gemini-3.5-flash-lite` | 0 (unchanged) | Safe, closest pass 1.52 m, 0 issues | n/a (nothing to fix) |
| Prompt 2: "Product Launch Show" (spiral sky 40 m, starburst gold 60 m, "LAUNCH" white 50 m), 74 s | 4.26 s | 3,135 / 1,099 ms | `gemini-3.5-flash-lite` | 0 (unchanged) | 3 issues: density 1.45 m @32.40 s, speed 10.29 m/s @32.50 s, speed 13.46 m/s @43.00 s | **Fix all · 3 → Fixed** in 1 round: 0 issues, closest 1.58 m, 74 → 89 s, card "Fixed / Closest 1.6 m / show +15 s", no button, 0 ticks |
| Prompt 3: "New Year 2027" ("3", "2", "1" gold 30 m, starburst sky 60 m, "2027" white 40 m), 77 s | 7.71 s | 3,705 / 1,235 ms | `gemini-3.5-flash-lite` | 0 (unchanged) | 6 issues: speed 5.37, 8.24, 17.21, 14.57 m/s; density 1.42 and 1.45 m | **Fix all · 6 → Fixed** in 1 round: 0 issues, closest 1.57 m, 77 → 102 s, card "Fixed / Closest 1.6 m / show +25 s", no button, 0 ticks |

- Compose (after the answer): prompt 1 playing after 2.12 s, report 2.32 s, longest frame 45.1 ms (load). Prompt 2 playing after 1.13 s, report 1.34 s, Fix all ready 2.77 s, longest frame **56.1 ms (load)**. Prompt 3 playing after 4.00 s, report 4.29 s, Fix all ready 10.48 s, 404 frames, longest frame 44.8 ms (load). No compile-log clamps.
- Forced failure: `ai-fallback` PASSED. Snap Cloud answered 404 after 2.60 s, then Opening played with "AI unavailable / playing Opening". No Gemini call.
- G5 **passes**: three valid AI shows in 4.3 to 7.7 s (limit 20 s), the forced failure plays Opening, and the repo scan found no Google API key pattern. All three shows came from the primary model; live test 2's came from the fallback.
- `npx tsx tools/core-tests.ts`: 454 passed, 0 failed. `tools/edge-tests.ts`: 100 passed, 0 failed.
- Logger since the first live run: 0 error lines. Warnings only from the engine or packages: SceneMaterialBatcher notices, depth-format fallback, UIKit `capitilizationOverride`.
- Saved with `save-project-safe`: 0 AiPreviewAgent objects, every `_DevTest` and `LEAF Plugin Bridge` disabled, Preview 1 camera reset and set to pitch −12°. `Scene.scene` unchanged on disk.

**Open issues.**
- Frame rule: prompt 2's load step took 56.1 ms, over the 50 ms limit for our own chunks (spec section 5). The other two loads took 45.1 and 44.8 ms. The 45 ms load step was flagged last session; this is the first measured breach.
- Preview 1 runs **Evening Outdoor**, not the Evening Room of spec section 4 (P1b set it; it is an editor setting, not stored in the repo). Every live3 screenshot shows the outdoor plaza, including a storefront sign in the top right. Check it for third-party marks before any demo recording.
- Card copy rounds a density breach to the limit: 1.45 m shows "1.5 m apart / min 1.5 m", which reads as no issue.
- The first `run_leaf_scenario` call timed out because `LEAF Plugin Bridge` was disabled. The scenario never started (no `RUNS` line, no network call), so no prompt was spent or repeated.
- The function log lines (`trail`, `attempts`) were not read; they exist only in the dashboard. Server latencies of 1.1 to 1.2 s suggest one attempt per call (at most 3 Gemini requests this session), but this is an inference.
- `ai-live` relies on LEAF's private `Logger.overlay` to hide the banner, so a LEAF update may break that step. Dev only.
- No "issue card before the fix" screenshot this session: the scenario ends after the fix. `p4r-fixall-*-before.png` and `p4-live2-*` show that card.
- The previous session's work (`a9d0425` is HEAD) is still uncommitted together with this session's.
- Feel unproven on SPECS hardware: every timing comes from the preview.

**Next step.** P4 is closed. Before P5, Haval decides on the load step (for example, move the swell start out of it or split the load across two frames) and on the preview scene (switch Preview 1 back to Evening Room before the P5 captures). Then P5.

**Learned.** A LEAF run with its plugin bridge disabled does not fail, it hangs until the MCP timeout, so check the bridge before any run that spends quota.

## 2026-12-03 · P5 decisions applied, P5 verification and report

**Goal.** Apply three decisions, then run P5:
- Decisions: split the show load across two frames so no frame exceeds 50 ms; switch Preview 1 to Evening Room and re-run the fit check; card numbers never round to the limit.
- P5: every LEAF scenario, perf traces of Opening and of one AI fixture with Fix all, the final Design QA, the Evening Room screenshots and `docs/prototype/PROTOTYPE_REPORT.md`.
- No Gemini calls.

**Agents and skills.** No agents. Skills: `ls-clad:specs-capture-perf-trace`, `ls-clad:perfetto-trace-analysis` (Phase 1 plus targeted SQL on track 0), `ls-clad:specs-leaf-run-in-preview`, `ls-clad:editor-api` (`save-project-safe`). Tools: Lens Studio MCP (recompile, logs, scene-graphql, preview camera, screenshots, LEAF). Node `npx tsx` for the core and edge tests and the re-bake.

**What changed.**
- **Two-frame load** in `Lens/ShowPlayer.ts`:
  - Frame 1 (`loadShow`) sets the show state and runs the load listeners.
  - A later frame (`runPendingStart`) sets playing, starts the swell, runs the change listeners and the compose callback.
  - `LoadTiming` records both steps and `isPlaying` covers a pending autoplay. `play`, `pause`, `restart` and the System Menu pause respect the pending start.
- **Card numbers** in `Core/Tokens.ts`:
  - New `cardNumbers()`: distances round down, speeds round up, and values within 0.1 of the limit show two decimals (the limit too).
  - Used by `tooDense`, `tooFast`, `respaced`, `slowedDown`, `fixedAll`, `issueValue` and the new `closestCardText`. `Core/Fixes.ts` passes the limits.
  - `PresetsBaked.ts` re-baked (113.3 KB).
  - The safety card is 13.5 cm wide (was 12.5), so "Closest 1.58 m" fits without shrinking.
- **Third AI fixture:** `tools/fixtures/ai-live3-prompt2.json` ("Product Launch Show"). `AiFixtures.ts` and `LeafIndex.ts` now take prompts 1, 2 and 3.
- **LEAF:**
  - `fix-all` and `celebration-conflict-respace` assert the two-frame load.
  - `fix-all` has a new `air` phase and hides the LEAF overlay 1 s after the run, for screenshots (it uses LEAF's private `Logger.overlay`, like `ai-live`).
  - Expectations updated to the new copy (Celebration "Closest 1.58 m").
- **FitCheck:** `consoleShiftXCm` input (−2 cm).
- **Spec:** `docs/PROTOTYPE_SPEC.md` sections 3, 4, 5, 9 and 10 and the status line.
- **Preview:** Preview 1 and the headless preview on Evening Room (an editor setting, not in the repo).
- **New docs:**
  - `docs/prototype/PROTOTYPE_REPORT.md`
  - `docs/prototype/p5-traces.json`
  - 14 `p5-*.png` screenshots
- Raw traces stay in the session scratchpad, not in the repo.

**How it was verified.**
- Core and edge tests:
  - `tools/core-tests.ts`: 479 passed, 0 failed. This includes a 20,000-case property test that a card value never reaches its limit.
  - `tools/edge-tests.ts`: 100 passed, 0 failed.
- LEAF in Preview 1, all 12 scenarios. All passed except `crossfire-slowdown`: 1 timeout, then a pass. `ai-live` ran in mode `fail` only.
- Two-frame load: 9 loads, load step 0.4–1.6 ms. Start steps on a later frame:
  - prompt 3: 38.8–46.0 ms
  - prompt 2: 25.9–27.8 ms
  - prompt 1: 14.8 ms
  - Celebration: 9.8 ms
  - 0 over 50 ms.
- Compose and frame rule: largest chunk 40.7 ms, longest real frame 78.8 ms.
- Traces:
  - Opening: 45.1 fps, Lens CPU p50 / p95 2.84 / 4.91 ms, script 0.55 / 0.92 ms.
  - Fix all prompt 3: after the Lens reset, 0 frames over 100 ms.
- Fit check in Evening Room at −12°:
  - margins −6.3 / +6.1
  - the console covers nothing and is fully in view at −20°
  - card edge 13.4°, prompt card 14.8° (limit 16.0°)
- Secret scan: 0 hits.
- Design QA: 8 of 8 pass. The 100 ms press timing was not timed in P5.
- Logger: 0 errors. Warnings come only from packages or the engine (UIKit `capitilizationOverride`, depth-format fallback, SceneMaterialBatcher).
- The final refresh ran with another app in front (macOS throttling): `start()` blocked 157.5 ms, and the swell warmed in 146.1 ms. Every P5 measurement was taken with Lens Studio in front.
- Saved with `save-project-safe`:
  - 0 AiPreviewAgent objects
  - every `_DevTest` and `LEAF Plugin Bridge` disabled
  - ShowDriver inputs as committed
  - Preview 1 camera reset to pitch −12°

**Open issues.** Full list in `PROTOTYPE_REPORT.md` section 4:
- The swell `play()` sets the start-frame margin (about 4 ms).
- Single chunks of about 40 ms.
- The `crossfire-slowdown` flake from the slowest-chunk prediction.
- The status row keeps one decimal.
- Prompt 3's Fix all is ready at about 10 s.
- The venue floats above the coffee table.
- G3 motion approval is not recorded.
- Feel unproven on SPECS hardware.

**Next step.** Haval reviews the report, the Evening Room screenshots and the open issues, decides on the swell and the chunk prediction, and commits. Then comes the plan-lens brief for the submission build.

**Learned.** Once the load is split, the last expensive thing in the start frame is not our code but one engine audio call, so the frame budget now depends on the asset (a 740 KB stereo swell), not on the script.

## 2026-12-03 · P5 follow-up decisions (P5r): short swell, moving-average planner, one rounding rule, venue on the table

**Goal.** Apply Haval's four decisions after P5, update the spec and the report, run every LEAF scenario (no Gemini, Lens Studio in front), then stop:
1. A shorter mono swell made with build-sfx; start the swell one frame later only if the start step still exceeds 30 ms.
2. A decaying (moving-average) chunk prediction, a core test that reproduces the 764-frame stall, and crossfire-slowdown ×5.
3. The rounding rule for every number in the UI, including the status row.
4. The venue on the Evening Room coffee table, with the section 4 fit checks still passing, before and after screenshots.

**Agents and skills.** No agents. Skills: `ls-clad:build-sfx`, `ls-clad:specs-leaf-run-in-preview`, `ls-clad:editor-api` (`save-project-safe`). Tools: Lens Studio MCP (recompile, logs, scene-graphql, preview camera, screenshots, LEAF). Node `npx tsx` for the core and edge tests and the re-bake.

**What changed.**
- **Swell:** new `Assets/_Prototype/Audio/show_swell_short.wav` (build-sfx: sine open fifth plus a swept noise layer, 1.5 s, mono, 44.1 kHz, 132 KB, peak 0.95). `AudioCues.swell` now points to it (scene-graphql, read back). The old `show_swell.wav` is kept, unused. `AudioCues.ts` comments updated. No one-frame deferral (not needed, see below).
- **Chunk planner:** new `Core/ChunkPlanner.ts`. It holds `stageClass` and the `ChunkPlanner` class (moving average, weight 0.3 on the newest chunk, plus max, total and count for the log) and `planFrames`, which replays a chunk trace through the stepJob loop for tests. `Lens/ShowPlayer.ts` drops its local `ChunkStats` and uses `ChunkPlanner.shouldStop` for the compose job and for an unprepared fix.
- **Numbers:** in `Core/Tokens.ts`, `Copy.safe(closestPassM, minM)` uses the card rule (Opening reads "Safe · closest pass 1.52 m", was "1.5 m"). `cardNumbers` gains the kind `excess` (rounds up) for bounds ("2.1 m out"). `aiSuccess` uses `formatNumber`. `closestText` is removed. Callers updated in ConsoleUI (3 places), ComposeFlow and ThemePreview. Presets re-baked (only the hash changed).
- **Venue on the table:** measured in the preview, the coffee table top is at y ≈ −144 cm, centered at (0, −289) cm, about 112 cm across. Moving only the stage there would be 3.2 m away and 26° down, so the Preview 1 start pose moved instead: eye at (0, −104, −184) cm from the reset pose, pitched −12° (an editor setting). StagePlacement is unchanged and places `StageRoot` at (0, −144, −289).
- **Tests:** `tools/core-tests.ts` gains a chunk planner section:
  - It replays crossfireNaive (2060–2061 chunks, 986 check chunks, per-class times from the P5 log).
  - With a 22.2 ms spike at check chunk 225, the old rule takes 764 frames and the new one 12.
  - Over all 986 spike positions the new rule takes at most 15 frames.
  - The prediction decays within 8 chunks, steady heavy chunks still stop the frame, and an unseen class predicts 0.
  - New copy tests cover the status row, bounds and AI latency, plus a grep that no UI file formats numbers itself.
- **Docs:** `docs/PROTOTYPE_SPEC.md` (status line, sections 3, 4, 5 and 9) and `docs/prototype/PROTOTYPE_REPORT.md` (P5r decisions table, evidence, LEAF table, screenshots, open issues).

**Verification.**
- Core tests 490 passed, 0 failed; edge tests 100 passed, 0 failed. Mutation check: reverting `predict` to the slowest chunk fails 3 tests.
- Swell start step (8 loads, Lens Studio in front): prompt 3 = 14.2, 11.6, 14.6 ms; prompt 2 = 8.9, 11.8, 11.2 ms; prompt 1 = 13.9 ms; Celebration = 12.1 ms (P5: up to 46.0 ms). All under 30 ms and on a later frame than the load.
- crossfire-slowdown ×5: 5 of 5 pass. crossfireNaive took 11–12 frames and 384–399 ms wall (P5 stall: 764 frames).
- LEAF, all 12 scenarios pass, with 3 first-run failures that passed on rerun:
  - `fix-all` prompt 2, run 1: `Expected: "< 50" - Received: "56.815833999999995"` (one 37.4 ms `assignment 1 reduction transfer` chunk).
  - `fix-all` prompt 3, run 2: `Received: "53.386919"` (one 42.5 ms `assignment 3` chunk).
  - `console-reach-ik`, run 1: `[IK right] ray failed to converge on "PlayPause"`.
- AI compose with the new planner: prompt 3 playing in 1.40–1.43 s (P5: 3.6 s), Fix all ready in 4.47–4.48 s (P5: 10.1 s).
- FitCheck from the new pose: identical to P5 (span 23.7 × 24.2°, window −6.3 / +6.1, the console covers nothing, the console zone at −20° is inside the view).
- Screenshots: `docs/prototype/p5r-venue-{before,after}-{start,side}.png`, `p5r-fit-table-gaze-12.png`, `p5r-fit-table-console-gaze-20.png`.
- Logger after the last recompile: 0 errors, 4 distinct warnings (UIKit `capitilizationOverride` ×2, depth-format fallback, SceneMaterialBatcher). The status row reads "Safe · closest pass 1.52 m".
- Secret scan: 0 hits.
- Saved with `save-project-safe` (the scene diff is only the swell reference). 0 AiPreviewAgent objects; all six `_DevTest` objects and `LEAF Plugin Bridge` disabled; Preview 1 camera at the new start pose (0, −104, −184), pitch −12°.

**Open issues.** Full list in `PROTOTYPE_REPORT.md` section 4:
- Single-chunk spikes (37–42 ms) broke the 50 ms rule in 2 of 7 fix-all runs; this needs a decision.
- The record sleeve under the venue (colored print, including red) and the console drawn over the table edge.
- The start pose is an editor setting.
- console-reach-ik flake.
- The old swell file is unused.
- G3 motion approval is not recorded.
- Feel unproven on SPECS hardware.

**Next step.** Haval reviews the P5r screenshots and the report, decides on the single-chunk spikes (trace, lower budget, or accept as engine pauses), and commits.

**Learned.** Predicting from the worst case looked safe, but one outlier made it the slowest choice: a prediction that forgets lets the job recover. A chunk that is ten times its class average is a pause that no prediction can see coming, so it needs a different guard.

## 2026-12-03 · P5 review decisions (P5t): 4x takeoff and landing, typed prompt "Your idea"

**Goal.** Apply Haval's two decisions after the P5 review, update the spec, stop. (1) Takeoff and landing play at 4x, labeled "Takeoff · 4×" / "Landing · 4×"; the clock, the scrub track, `evaluate()`, the safety check and every number stay in real show time; no new target. (2) Typed prompt, time-boxed: first verify that the Specs system keyboard opens from a Lens and returns text in the Preview; if so, Compose gets "Your idea" (max 280 characters, sent as the prompt and shown on the prompt card), the three samples stay, at most 6 live targets, no Gemini call (prove it with a LEAF scenario and a mocked response).

**Agents and skills.** specs-keyboard (TextInputSystem reference), specs-leaf-write-scenarios, specs-leaf-run-in-preview, editor-api (`save-project-safe`). No agents.

**What changed.**
- **Feasibility check first:** new dev script `_DevTests/KeyboardProbe/KeyboardProbe.ts` on a new scene object `_DevTest KeyboardProbe` (created through ExecuteEditorCode, saved disabled). In Preview 1 the keyboard opened from the Lens, and "hello haval", typed by Haval on the Mac keyboard, came back key by key through `onTextChanged`; Done fired `onReturnKeyPressed`. The headless preview never opens the keyboard, and MCP-injected key events do not reach it.
- **Design (Haval's choice, "Chooser on the card"):** Compose opens a chooser in the prompt card slot: `Next: Wedding` and two 14 x 3 cm System3 Capsule Secondary buttons, **Use sample** and **Your idea**. The show pauses, the chips recede to 50 % with `inputPaused`, and exactly 6 targets stay live (play, restart, scrub, Compose, the two choices). Compose again closes it and the show plays on.
- **Core:**
  - `Tokens.ts`: `Motion.padPlaybackRate` 4, `Copy.takeoff` / `landing` with " · 4×", chooser and typing copy, and `Copy.promptForCard` (start cut at a word with "…", or the tail while typing).
  - `Evaluate.ts`: `playbackRateAt` and `advanceShowTime` (piecewise by segment, no allocation).
  - `ShowSpec.ts`: `PROMPT_MAX_CHARS` 280 and `cleanPrompt`, identical to the Edge Function's.
  - Presets re-baked (only the hash changed).
- **Lens:**
  - `ShowPlayer.ts`: playback uses `advanceShowTime`, and the check-hold gate is 0.5 s of playback × the rate.
  - New `PromptKeyboard.ts`: the system keyboard wrapper with the test seams `devType` / `devDone`.
  - `PromptCard.ts`: chooser and typing modes, `liveTargets`. The composing budget is 74 characters, so every sample still shows whole.
  - `ComposeFlow.ts`: stages idle / choosing / typing / composing; `useSample`, `yourIdea`, `cancel`; typed runs have `source: "typed"`.
  - `ConsoleUI.ts`: separate recede groups for the chips and Compose; the chips are paused while choosing; `liveTargets`.
  - `ChoreographClient.ts`: `devMock` (dev seam, no network, passed through the client's own validation).
- **Tests:**
  - `tools/core-tests.ts`: the playback rate section and the typed prompt card and copy section.
  - `tools/edge-tests.ts`: 400 random prompts where the Lens `cleanPrompt` equals the server's.
  - LEAF:
    - `ConsoleRig` CONTROL gains `useSample` / `yourIdea`.
    - `opening-plays` measures the 4x rate.
    - `console-buttons` uses the new label and a restart threshold for 4x.
    - `ai-fallback` and `ai-live` press Compose, then Use sample.
    - New `typed-prompt` (phases `check`, `chooser`, `typing`), registered in `LeafIndex`.
- **Docs:**
  - `docs/PROTOTYPE_SPEC.md`: status line and sections 3 (chooser layout, copy rows), 5 (4x playback, the gate in playback time), 8 (Your idea, 280, test seam), 9 (files), 10 (`typed-prompt`) and 12 (only voice stays out of scope).
  - `docs/prototype/PROTOTYPE_REPORT.md`: P5t decisions table and open issues 13 and 14.
  - Screenshots `docs/prototype/p5t-chooser.png` and `p5t-typing.png`.

**Verification.**
- Core tests 508 passed, 0 failed; edge tests 104 passed, 0 failed.
- LEAF, all 13 scenarios pass with Lens Studio in front (`ai-live` in mode `fail` only, no Gemini).
  - First-run failures, all fixed or passed on rerun:
    - `typed-prompt`: the test expected the whole idea on the typing card, which shows the tail by design; the test was fixed.
    - `console-buttons`: the restart threshold "< 1 s" became too tight at 4x; the test was fixed.
    - `ai-fallback`: a real product finding. The 72-character card budget cut sample 1 (74 characters); the budget is now 74.
    - `fix-all` prompts 2 and 3: single chunks of 51.6 and 63.9 ms gave 61.8 and 74.5 ms frames. They passed on 2 reruns each (30.1–34.0 ms). This is open issue 1 again.
  - `opening-plays`: takeoff rate 4.00x, label "Takeoff · 4×", clock 0:10 / 1:18.
  - `typed-prompt`:
    - The chooser has 6 live targets, and Compose closes it.
    - The keyboard is shown by the system, and a system close goes back to the chooser.
    - A 65-character idea is sent exactly. The mocked AI show plays 0.62 s after Done.
    - 320 characters are sent as 280.
    - 0 Gemini calls.
- Logger after the final recompile (Preview 1 refresh): 0 errors, 4 distinct warnings, none from project code (UIKit `capitilizationOverride` ×2, depth-format fallback ×4, SceneMaterialBatcher). `start()` blocked 5.6 ms.
- Saved with `save-project-safe`. 0 AiPreviewAgent objects. All seven `_DevTest` objects (KeyboardProbe included) and `LEAF Plugin Bridge` are disabled. The Preview 1 camera is at the start pose (0, −104, −184), pitch −12°.

**Open issues.**
- LEAF cannot type into the system keyboard, so it types through the handler seam; real typing was checked once by hand.
- Text over 280 characters is cut silently, since the keyboard cannot be capped.
- A sample now takes two presses.
- Single-chunk spikes in `fix-all` (2 of 7 runs) still need Haval's decision.
- Feel unproven: the 4x pace and the AR keyboard on device. No live typed call to Gemini was made.

**Next step.** Haval reviews `p5t-chooser.png` and `p5t-typing.png`, tries "Your idea" in Preview 1 with the Mac keyboard, decides on the chunk spikes, and commits.

**Learned.** The keyboard opens in the visible preview but never in the headless one, and injected keys never reach it, so the proof needs one human keystroke plus a seam that calls the very same handlers.

## 2026-12-03 · P5t decisions (P5f): final frame rule, typing counter and trim notice

**Goal.** Two small decisions, then stop: (1) record the frame rule as final in the spec (our own chunks under 50 ms per frame; an occasional single-chunk engine pause under 100 ms is accepted and reported in the evidence, not as an open issue) and remove it from the report's open issues; (2) while typing, the prompt card counts characters ("214 / 280", textMuted), and over 280 it says "Trimmed to 280 characters" (warn) before sending, so nothing is cut silently; extend the `typed-prompt` LEAF scenario. Run every LEAF scenario with Lens Studio in front. No Gemini.

**Agents and skills.** No agents. Skills: `ls-clad:specs-leaf-write-scenarios`, `ls-clad:specs-leaf-run-in-preview`, `ls-clad:editor-api` (`save-project-safe`). Tools: Lens Studio MCP (recompile, logs, scene-graphql, preview camera, screenshots, LEAF). Node `npx tsx` for the core and edge tests and the re-bake; fontTools in a scratchpad venv to measure the new strings with the font's advance widths.

**What changed.**
- **Frame rule:**
  - `Core/ChunkPlanner.ts` gains `OWN_CHUNK_LIMIT_MS` 50, `ENGINE_PAUSE_LIMIT_MS` 100, `enginePauseExcessMs` (a chunk at least 30 ms over its prediction, its class's moving average before it ran, is an engine pause) and `ownChunkMs` (with exactly one such chunk in a frame, its excess leaves our time; its predicted part stays ours).
  - `Lens/ShowPlayer.ts` uses them in `stepJob` and reports `longestOwnChunkSumMs`, `pauseFrames`, `longestPauseFrameMs` and `longestPause` per job (StagedResult, the compose log line, the slow-frame line). The start step is never a pause.
  - `FixAllScenario.ts` asserts ours < 50 ms and every frame < 100 ms, and prints the pause frames; `CheckHoldScenario.ts` prints them.
- **Typing counter:**
  - `Core/ShowSpec.ts`: `collapsePrompt` (cleanPrompt before the 280 cut; `cleanPrompt` is now `collapsePrompt` cut to 280, same output).
  - `Core/Tokens.ts`: `Copy.promptCount` ("214 / 280") and `Copy.promptTrimmed` ("Trimmed to 280 characters"). Presets re-baked (hash `00f7613b…`, only the hash lines changed).
  - `Lens/PromptKeyboard.ts`: `changed(text, chars)` also gives the cleaned length before the cut. `Lens/ComposeFlow.ts` passes it on.
  - `Lens/PromptCard.ts`: a footer row in typing mode, the counter in textMuted, or the notice in warn (two lines). Measured at the card's 98 cm: the counter (7.4 cm) does not fit beside "Your idea" (7.2 cm) on the 14 cm row; the notice is 20.8 cm. The typed words keep 2 lines (28 characters) above the counter, or 1 line (14) above the notice; the body rect is sized by whole line boxes.
  - `TypedPromptScenario.ts`: the counter on open and on every keystroke, 280 / 281 / back to 279, the notice on screen when Done is pressed, the typing card over the limit; new screenshot phase `trimmed` (`LeafIndex.ts`).
- **Tests:** `tools/core-tests.ts` gains the counter and trim section (copy; `cleanPrompt` = `collapsePrompt` cut to 280 on 500 random texts) and the frame rule section (the two P5r spikes replayed with their logged class averages; a heavy class, two spikes in one frame and a 102 ms pause frame still fail).
- **Docs:** `docs/PROTOTYPE_SPEC.md` (status line, sections 3, 5, 8, 10); `docs/prototype/PROTOTYPE_REPORT.md` (P5f decisions table and evidence, open issues 1 and 14 removed and the list renumbered, the typed prompt issue updated, console-reach-ik updated). Screenshots `docs/prototype/p5f-typing-counter.png`, `p5f-typing-trimmed.png`.

**How it was verified.**
- Core tests 523 passed, 0 failed (was 508); edge tests 104 passed, 0 failed. Mutation check: `ownChunkMs` without the pause subtraction fails 3 tests; restored.
- LEAF in Preview 1, Lens Studio in front, start pose, serial runs: 12 of 13 scenarios pass.
  - `typed-prompt`: counter "0 / 280" on open, 65 of 65 keystrokes right, "280 / 280" at the limit, "Trimmed to 280 characters" (warn) at 281 and on screen at Done, "279 / 280" back under it, 320 characters sent as 280, 0 Gemini calls. The first call timed out with no RUNS line: it reached the panel 5 s after enabling `LEAF Plugin Bridge` reloaded the Lens; after a scenario listing every run returned a status.
  - `fix-all` ×6 (prompts 1–3, before and after moving the rule into Core) and `check-hold` ×2 pass. Ours per frame 20.6–33.6 ms. One single-chunk pause seen live: prompt 2, `assignment 3` 46.1 ms (predicted 0.1 ms) in a 51.3 ms frame, ours 30.1 ms, reported and passed; under the old assertion this run would have failed.
  - `console-reach-ik` failed 2 of 2: `Error: [IK right] ray failed to converge on "PlayPause"` (unchanged code, report open issue 6).
  - Also passed: opening-plays (4.00x), scrub-pauses, console-buttons, system-events, celebration-conflict-respace, crossfire-slowdown, ai-fallback (404 after 3.46 s), ai-live in mode `fail`, partly-fixed.
- Screenshots: a first card layout lost a body line to Lens Text truncation (2 lines need the first line box plus one pitch, 3.83 cm, and had 3.43 cm); fixed and re-captured.
- Logger after the last recompile: 0 errors; 4 warning kinds, none from project code (depth-format fallback, SceneMaterialBatcher "batching retries exhausted" and "parameter group created", UIKit `capitilizationOverride`). `start()` blocked 5.8 ms.
- Saved with `save-project-safe`: 0 AiPreviewAgent objects, all seven `_DevTest` objects and `LEAF Plugin Bridge` disabled, Preview 1 camera at the start pose (0, −104, −184), pitch −12° (it had drifted to z −164.15 before the session's runs). `Scene.scene` unchanged on disk.

**Open issues.**
- `console-reach-ik` now fails 2 of 2 (P5r 1 of 2); not investigated, Haval to decide.
- The pause rule relies on the class prediction: a first chunk of an unseen class predicts 0 ms, so an unusually heavy first chunk of our own (30 ms or more) would count as a pause. None seen; the per-frame budget keeps ordinary first chunks far below that.
- Over the limit the typing card shows 1 line of the idea; the keyboard's own preview still shows everything typed (it cannot be capped). Real Mac-keyboard typing was not re-checked in P5f.
- The start pose is an editor setting and had drifted; it was restored.

**Next step.** Haval reviews `p5f-typing-counter.png` and `p5f-typing-trimmed.png`, decides on `console-reach-ik`, and commits.

**Learned.** Lens Text truncates whole lines against the first line's full line box, not the line pitch, so a rect that "fits two lines" by pitch shows one; size text rects by line box plus pitch, and check them in a screenshot, not only in the test strings.

## 2026-12-03 · P6: G6 reach proven in LEAF, and the "logo" shape from an SVG

**Goal.** Two tasks, in order, then stop. (1) Time-boxed: find out whether `console-reach-ik` (failed 2 of 2 since the start pose moved to the coffee table) fails because of the harness or the product, fix it, and pass 3 of 3 with the cause and the hand-to-console numbers. (2) A new shape `logo`: a pure-TS SVG path parser in Core, an original single-stroke SKYCUE mark in one swappable SVG file, `logo` in the ShowSpec vocabulary, the Edge Function and its system instruction (edge tests in sync, redeploy step in P4_DEPLOY.md), and Opening ending with the mark before landing with zero issues and re-baked presets. No Gemini.

**Agents and skills.** No agents. Skills: `ls-clad:editor-api` (`save-project-safe`). Tools: Lens Studio MCP (recompile, logs, scene-graphql, MovePreviewCamera, panel screenshot, LEAF). Node `npx tsx` for the core and edge tests and the bake, `tsc --strict` for the function and Core, `qlmanage` for the SVG and dot-preview renders.

**What changed.**
- **Task 1, cause: the harness, not the product.**
  - The failing runs had the right eye (0, −104, −184) and StageRoot (0, −144, −289). They came after `MovePreviewCamera` screenshots that left the editor camera at a −20° gaze. StagePlacement ignores pitch, so the stage was right, but LEAF's IK arm never left rest from a −20° head. Reproduced 2 of 2 at −20°: ray hits none ×289, closest wrist 116.9 cm.
  - The console distance did not change with the move. Old pose (stage at (0, −40, −105)): shoulder to PlayPause 89.0 cm, eye to PlayPause 96.2 cm. Coffee-table pose: 89.0 cm and 96.2 cm. Both are over the 67.5 cm wrist reach, so LEAF uses the far-field ray in both, and the console stays where it is.
  - `ConsoleReachIKScenario.ts` now:
    - checks the eye against StageRoot (105 cm ahead, 40 cm above, within 0.5 cm);
    - pauses the camera's DeviceTracking for the run (LEAF's reset restores it) and sets the −12° start gaze;
    - logs ray hits and the closest wrist, and logs before rethrowing a failure.
    A rotation-only first attempt failed 3 of 3, because DeviceTracking rewrites the camera every frame.
- **Task 2:**
  - `Core/SvgPath.ts` (new, no Lens APIs):
    - Parses M L H V C S Q T Z, absolute and relative, with implicit L after M and S/T reflection.
    - Any other command is rejected with one log line naming it, its position and the supported set.
    - Flattens curves at 32 steps and samples all subpaths by arc length with the shapes' rule (`max(1, floor(L / spacing))` steps per subpath, merge under `minSeparation`).
    - `Shapes.ts` now uses it for every outline. The baked entries are byte-identical apart from the hash.
  - `Assets/_Prototype/Logo/skycue-mark.svg` (new, swappable): an original mark, a sky dome over a horizon with a four-point spark breaking through the horizon gap. One path, 4 subpaths, no letters, no fonts, no third-party marks. Two earlier drafts read like the Wi-Fi icon and were dropped. Lens Studio imports it as a plain asset (`.meta` only, unused at runtime).
  - `tools/logo-common.ts` (new) checks the SVG: only `<path d>`, no transforms, data must parse. `tools/bake-presets.ts` now writes `Core/LogoMark.ts` (generated, with the SVG's sha256) before baking. A core test fails if LogoMark.ts is stale.
  - `ShowSpec.ts`: `logo` in `SHAPE_KINDS`, synonyms `skycue`, `skycue logo` and `skycue mark`. `Presets.ts`: Opening gains `logo` `gold` 77 m, hold 6, transition 8, "The SKYCUE mark to close the night". Re-baked: hash `e97fc490…`, 121.5 KB.
  - Logo size: from HELLO, only 65, 66, 71, 72 and 77 m keep the move over 1.5 m (scan of 60 to 80 m, transitions of 6 to 12 s change nothing). 77 m has the widest margin, 1.511 m.
  - Edge Function: `logo` in `SHAPES` (schema enum), and the system instruction says "logo" draws the SKYCUE mark and cannot draw any other brand's logo (use `text` for a client's name). The header points to the redeploy step. `P4_DEPLOY.md`: "Redeploy for the logo shape (P6)". Not deployed.
  - LEAF: new `opening-logo`. `opening-plays` (clock `/ 1:36`) and `console-buttons` (duration 96) updated.
- **Docs:**
  - `docs/PROTOTYPE_SPEC.md`: status line; sections 3, 5 (shape list and new "SVG shapes"), 7 (Opening 96 s), 8, 9, 10 (P6).
  - `docs/prototype/PROTOTYPE_REPORT.md`: open issue 6 resolved.
  - Screenshots: `docs/prototype/p6-logo.png`, `docs/prototype/p6-logo-svg.png`.

**How it was verified.**
- Core tests: 593 passed, 0 failed (was 523). New sections cover:
  - every command, relative equal to absolute, 3 subpaths, 5 rejections and even spacing (chords within 1 %);
  - the mark's drift, bake rejections and vocabulary;
  - readability at 60, 70 and 80 m: 89, 103 and 118 drones, 2 m spacing, closest pair 1.65 m or more, dome top and spark tip on the center line, spark tip more than 5 m below the horizon, at least 20 horizon dots;
  - a seed-606 random study with logo (single fix: 75 shows with issues, 0 left after one press).
  The historic seeds 99 and 777 stay pinned to the pre-P6 shapes.
- Edge tests: 108 passed, 0 failed (was 104). `tsc --strict` is clean on the function and the Core files.
- Opening: 96 s; active drones Sun 91, Heart 69, HELLO 85, Logo 112; 0 issues; closest pass 1.5111 m; status row "Safe · closest pass 1.51 m".
- LEAF in Preview 1, Lens Studio in front, start pose, serial runs: 18 of 18 runs passed.
  - All 14 scenarios, with `fix-all` prompts 1, 2 and 3 and `ai-live` in mode `fail` (404, no Gemini).
  - `console-reach-ik` 3 of 3: PlayPause hit 13 times, closest wrist 19.3 cm, head to −29.5°. While fixing it, it also passed 6 of 6, 3 of them with the editor camera left at −20° ("head pitch −20.0 -> −12.0").
  - `opening-logo`: 4 scenes; logo hold 64–70 s before landing (70–96 s); "Scene 4 of 4 · Logo"; 112 of 112 lit.
- Logger: 0 errors and 0 warnings from project code. Engine and editor lines only: SGTexture, SceneMaterialBatcher, UIKit text-metrics `capitilizationOverride`, and the editor's analytics transmitter (network). `start()` blocked 7.8 ms.
- Saved with `save-project-safe`. 0 AiPreviewAgent objects. All seven `_DevTest` objects and `LEAF Plugin Bridge` are disabled. The Preview 1 camera is at (0, −104, −184), pitch −12°. `Scene.scene` is unchanged on disk.

**Open issues.**
- The Edge Function with `logo` is not deployed (Haval, `P4_DEPLOY.md`). Until then the AI cannot choose the mark; nothing breaks.
- The logo's size is constrained by the HELLO-to-logo move: most sizes in 60 to 80 m cross 1.5 m there. A different mark design may need a new size; the core tests and the Opening check will catch it at bake time.
- Opening is now 96 s (was 78 s). The video can scrub.
- Readability of the mark at 60 to 80 m is logic proven by the dot checks and the screenshot; feel unproven on SPECS.

**Next step.** Haval reviews `p6-logo.png` against `p6-logo-svg.png`, redeploys `choreograph` if the AI should be able to choose the mark, and commits.

**Learned.** A LEAF IK failure can come from the editor camera's leftover pitch, not the scene: DeviceTracking rewrites the camera every frame, so a scenario that needs a start gaze has to pause tracking and set the gaze itself.

## 2026-12-04 · S0: Sky view survey of Evening Outdoor (no product code)

**Goal.** Survey only, then stop. Measure the Evening Outdoor preview scene for the "Sky view" feature:
- camera pose, eye height and street axis;
- a 24-frame panorama;
- the skyline elevation across the forward 120°;
- a recommended direction, distance and formation elevation;
- render limits, occlusion, brand risk, and how the skyline reveal would be set on a device.

Output: `docs/prototype/SKY_VIEW_PLAN.md`.

**Agents and skills.** No agents, no CLAD skills. Tools: Lens Studio MCP (`MovePreviewCamera`, panel screenshots, `PreviewPanelTool`, logs, `scene-graphql` read, knowledge base). Python with numpy and OpenCV in the session scratchpad for calibration, stitching, skyline extraction, parallax and the geometry search.

**What changed.**
- New: `docs/prototype/SKY_VIEW_PLAN.md` and `docs/prototype/s0-*.png`:
  - 24 panorama frames and a contact sheet;
  - an equirectangular stitch and the skyline overlay;
  - the framing images and the occlusion test;
  - two sign crops.
- No scripts, scene, assets, packages or project settings changed. Preview 1 was switched to Evening Outdoor for the survey and switched back.

**How it was verified.**
- Panel calibration from rotation pairs: f = 2854.5 px, 39.7° × 36.6° panel; the device's 32.3° is the central 1653 px.
- Eye height 173.3 cm from 7 paving-line observations (rms 1.0 px). Street axis is world Z within 0.1°.
- Skyline table from an in-display stitch at 0.1° resolution.
- Occlusion was checked from two poses with buildings between the camera and StageRoot: the venue draws on top.
- The recommended framing was captured and its display area checked with crops: no signs.
- Preview 1 is back on Evening Room, camera (0, −104, −184) at pitch −12°. Headless preview is on Evening Room. 0 AiPreviewAgent objects. Not saved (nothing in the project changed).

**Open issues.**
- The requested 185 m does not fit this street: the only open-sky gap is azimuth −10.7° to +10.1° (skyline 8° to 9.4°). The 80 m width needs D ≥ 223 m, while a 15° look-up at the 60 m center needs D ≤ 217 m. Recommended: 230 m, reveal 10.0°.
- Sky view in the preview needs Evening Outdoor, which conflicts with the Evening Room rule in spec section 4.
- Two neon lettering signs sit in the panel's outside bands, so the recording must be cropped to the display area.
- The far clip must grow from 100 m to 500 m.
- Eight open questions for Haval are in the plan.

**Next step.** Haval answers the open questions in `SKY_VIEW_PLAN.md` (distance, elevation, scene, crop), then the Sky view build starts.

**Learned.** Without occlusion, a single skyline reveal angle only works if the whole formation width sits inside one gap in the skyline. The gap's width, not the comfort angle, sets the audience distance.

## 2026-12-04 · S1: Sky view

**Goal.** Build Sky view as decided on the S0 survey questions (230 m, no lift of the show's altitudes, Evening Outdoor for Sky view only, recordings cropped to the 32.3° display area, palm crowns accepted, no skyline UI, far clip 500 m, direction from the site profile). Add it to the spec as section 13, then stop. No Gemini calls.

**Agents and skills.** No agents. CLAD skills: `specs-capture-perf-trace` and `perfetto-trace-analysis` (Phase 1 metrics and a Phase 2 drill, with the skill's Python deps in a scratchpad venv). Tools: Lens Studio MCP (`scene-graphql`, `asset-graphql`, `RecompileTypeScriptTool`, `RunAndCollectLogsTool`, `run_leaf_scenario`, `PreviewPanelTool`, `MovePreviewCamera`, panel screenshots, `ExecuteEditorCode` for the trace actions and `save-project-safe`). `sips` for the display-area crops.

**What changed.**
- Core: new `SiteProfile.ts`, pure TS. It holds:
  - the profiles `Preview · Evening Outdoor` (−0.3°, 230 m, reveal 10.0°) and `Open site` (the user's facing, 230 m, 0°), and `pickSiteProfile`;
  - `Sky` constants;
  - the heading, anchor, lift (stepLift, smoothstep ease, venue fade, logLerp, liftPosition), visual-size (sizeForAngle, angleOfSize, blendedSize) and reveal (elevationDeg, revealLevel, revealedLed) math.
- `Tokens.ts` Copy: `skyView(230)` → `Sky view · 230 m away`, and `tableView` → `Table view` (new copy; it is not in the brief). Presets re-baked: only the two hash lines changed.
- Lens: new `SkyView.ts` (the toggle, the 1.5 s lift, the sky pose in LateUpdate, onPose listeners, lift stats, and `devHold` for screenshots). Changes in existing scripts:
  - `SwarmRenderer`: a glow half-size override and the per-drone skyline reveal on the drawn LED level.
  - `VenueBlueprint`: a cloned material and `setOpacity`.
  - `ShowPlayer`: `lastUpdateMs` and `redraw()`.
  - `SafetyView`: the ring at true depth with a 2° size, and a tapered world-space leader in the sky.
  - `AudioCues`: `moveConflictTo`.
  - `ConsoleUI`: Sky replaces Restart, a round toggle with the dome glyph.
- New icon: `Icons/icon_sky.svg`, the dome and horizon of the SKYCUE mark, 2 px outline on the 64 px grid.
- Scene, changed through `scene-graphql`:
  - new `SkyView` object under `SKYCUE_Prototype`, with player, swarm, venue and camera wired;
  - `SafetyView.sky`, `ConsoleUI.sky` and `ConsoleUI.iconSky` wired;
  - `Restart` renamed to `Sky`;
  - Camera far 10000 → 50000 cm.
- LEAF:
  - new `SkyViewScenario.ts` (`sky-view`, with a `shot` parameter: none, sun, logo, issue, fixed, liftmid, table, play, playtable);
  - `ConsoleRig`: `CONTROL.sky` and `skyRig()`;
  - `console-buttons` now checks that Play at the end of a show restarts it;
  - the live-target lists in `typed-prompt` and `celebration-conflict-respace` name Sky.
- `tools/core-tests.ts`: a Sky view section, 26 new checks.
- Spec: status line, sections 3, 4, 9 and 10 (S0 and S1 phases), and the new section 13. `docs/prototype/s1-traces.json` and six `s1-*.png` frames.

**How it was verified.**
- Core tests: 619 passed, 0 failed (was 593). Edge tests: 108 passed, 0 failed.
- LEAF `sky-view` in Preview 1, Evening Outdoor, camera at the reset pose: passed twice. From its log:
  - Lift up: 1.492 s, our own time at most 1.9 ms. Scale 250.000. Anchor (−120.4, −173.3, −22999.7) cm, heading −0.30°. Venue 0. Core 0.1500°.
  - Takeoff plays at 4.00x.
  - Reveal: all 300 drones hidden on the pad during takeoff, and 300 lit at 54.75 s in the air; worst LED error 0.0013.
  - Celebration ring: 0.000 cm from the issue's true position, 236.5 m away, 2.000° across. Tone direction cos 1.0000000.
  - Respace → `Fixed / Closest 1.58 m / 69 of 300 lit`.
  - Fix all in the sky (fixture prompt 2, no network): `Fix all · 3` → `Fixed / Closest 1.57 m / show +15 s`, 0 issues.
  - Lift down: 1.499 s, at most 1.5 ms. Table pose restored, venue 1, dot 0.55 cm, LEDs as evaluated (worst 0.0005).
- LEAF in Preview 1, Evening Room, Lens Studio in front: all 14 other scenarios passed, with `fix-all` prompts 1, 2 and 3 and `ai-live` in mode `fail` only (404, no Gemini).
- Frame rule during the lift (in-Lens timers, SkyView step plus `ShowPlayer.update`): at most 1.6 to 3.2 ms over five lifts. Limit 50 ms.
- Perf (Perfetto, Mac, `s1-traces.json`), Lens CPU p50 / p95:
  - Sky view at the recording gaze: 2.50 / 4.83 ms at 45.0 fps;
  - Sky view at the table pose: 2.22 / 3.11 ms;
  - table baseline: 2.63 / 4.60 ms.
  - The first three traces ran in a degraded preview (12 to 34 fps, the table baseline too). They were re-taken; the A/B runs ruled out the large glow quads.
- Screenshots, cropped to the display area (x 204 to 1857 of 2062, resampled to 1200 × 1369 like S0):
  - at gaze yaw −2.5°, pitch +16.8°: `s1-sky-opening-sun.png`, `s1-sky-logo.png`, `s1-sky-celebration-issue.png`, `s1-sky-celebration-fixed.png`;
  - `s1-lift-mid.png` at pitch +3°, where the swarm is at mid-lift;
  - `s1-table-outdoor.png` at the start gaze, pitch −12°.
  - Every frame checked for brand text: none (only our own UI text).
- Logger after the last recompile: 0 errors. 5 distinct warnings, all from packages, the engine or the editor: an editor network auth notice, UIKit `capitilizationOverride` ×2, the depth-format fallback, SceneMaterialBatcher.
- Secret scan of the 29 changed text files: 0 hits.
- Saved with `save-project-safe`. The scene diff holds only the changes above. 0 AiPreviewAgent objects. All seven `_DevTest` objects and `LEAF Plugin Bridge` are disabled. Preview 1 is back on Evening Room at (0, −104, −184), pitch −12°.

**Open issues.**
- From the start gaze (−12°) the show ends above the view: its center is at +14°, and the view top is at +6.5°. Nothing points the user up. The project rules ask for a sound or a small arrow for anything out of view; this needs a decision.
- At mid-lift the swarm crosses the street at about eye level, 16 m away and half revealed, drawn over the arch (no occlusion). Feel unproven.
- The glow size is exact at the formation center; across the formation's depth (230 to 253 m) it varies by about ±5 %. A one-line DroneGlow change (size per distance in the shader) would make it exact, but it needs approval to edit the `.graphShader`.
- The 1.733 m eye height is also used on a device, where it is an assumption until world placement.
- `Table view` is new copy, not in the brief.
- `docs/prototype/SKY_VIEW_PLAN.md` and the `s0-*.png` frames are still untracked in git, although the request said the survey was committed.
- Screenshots: LEAF's result overlay fades by itself 5.5 s after a run, but only as the preview renders. Take a small capture first, then the full one.

**Next step.** Haval reviews the six frames and decides on the out-of-view cue for the end of the lift. Then the Sky view recording.

**Learned.** Check a slow perf trace against a baseline taken under the same conditions before blaming the feature. Here a degraded preview made the table look slow too, and the same setup ran at 45 fps a few minutes later.

## 2026-12-04 · S2: two-phase lift, off-view cue, sky swell, eye height in the profile

**Goal.** Apply Haval's S2 decisions, update spec section 13, then stop:
- a two-phase lift (2.0 s, smoothstep in each phase: rise near, then push out along the view ray), the reveal only in phase 2, the glow blended to 0.15° across the lift, the return on the same path;
- an off-view chevron and the show-start swell from the sky when the lift ends;
- `eyeHeightM` in the site profile.
DroneGlow unchanged. No Gemini calls.

**Agents and skills.** No agents. CLAD skills: `specs-audio` (playback modes for the spatial swell), `editor-api` (`save-project-safe`). Tools: Lens Studio MCP (`scene-graphql`, `RecompileTypeScriptTool`, `RunAndCollectLogsTool`, `run_leaf_scenario`, `list_leaf_scenarios`, `leaf_status`, `PreviewPanelTool`, `MovePreviewCamera`, panel screenshots, `ExecuteEditorCode`). `sips` for the display-area crops.

**What changed.**
- Core `SiteProfile.ts`:
  - `eyeHeightM` on the profile: `Preview · Evening Outdoor` 1.733 m, `Open site` 1.65 m. `Sky.eyeHeightM` removed.
  - `Sky.liftS` 1.5 → 2.0 s; new `riseShare` 0.5, `nearM` 3 and `revealShareOfPushOut` 0.5.
  - `liftPose`, `liftPhases` and `liftRevealWeight` replace `liftPosition`.
- `SkyView.ts`: places the swarm with `liftPose`; the rotation turns in phase 1; the reveal weight comes from `liftRevealWeight`. New `onLiftEnd` (called inside the measured frame time), `revealWeight` and `swarmDistanceCm`.
- `SwarmRenderer.ts`: the box of the drones drawn in each `applyFrame` (`drawnCount`, `drawnBoxMin`/`Max`) and `droneWorld(d)` for tests.
- New `Lens/OffViewCue.ts`:
  - a 2.4 cm `cue` chevron, 110 cm deep, 2.5° inside the matching view edge, when the drawn box is fully outside the camera view;
  - 180 ms smoothstep fade in and out, with the fade-out starting in the first frame any part is in view;
  - no collider;
  - the sky swell at the end of the lift up.
- `AudioCues.ts`: a sixth voice, `SkySwell` (mono, spatial, direction only, LowPower, warmed at start), and `playSwellFrom`, `skySwellPosition` and `cueCounts.skySwell`.
- Scene (through `scene-graphql`): new `OffViewCue` object, the last child of `SKYCUE_Prototype` (below `SkyView`), with sky, swarm, camera, audio and `BlueprintLine.mat` wired.
- LEAF `SkyViewScenario.ts`:
  - per-frame mid-lift sampling against the S0 skyline (from the cue object's LateUpdate, outside the measured time);
  - the swell checks, and the cue checks (up, hide, down);
  - shots `lift25`, `lift50`, `lift75` and `cueup`.
- LEAF `ConsoleRig.ts`: `SkyRig.cue` and `SkyRig.camera`.
- `tools/core-tests.ts`: the lift section was rewritten for the two phases (625 checks, was 619).
- Spec section 13: the profile, the two-phase lift with its done criterion, sky rendering, a new "Off-view cue and sky swell" part, testing and labels. No other spec section was edited.
- Frames: `docs/prototype/s2-lift-25.png`, `s2-lift-50.png`, `s2-lift-75.png`, `s2-cue-up.png`.

**How it was verified.**
- Core tests: 625 passed, 0 failed. Edge tests: 108 passed, 0 failed. Among the core checks:
  - phase 1 ends 3 m away on the anchor's view ray at the final angular scale;
  - in phase 2 every point stays on its own view ray (worst under 1e-4°);
  - the reveal completes at √(3 m × 230 m) = 26.3 m, inside the about 38 m rooftops.
- LEAF `sky-view` in Preview 1, Evening Outdoor, camera at the reset pose, Lens Studio in front: passed twice.
  - Lift up 1.995 / 1.993 s and down 1.981 / 1.998 s.
  - Frame rule: our own time at most 24.7 ms on the first run's lift up (the player's update; one frame after a refresh), 1.8 ms on the second, and 1.9 / 1.5 ms down. Limit 50 ms.
  - Mid-lift, every lift frame: the farthest drone drawn over the rooftops or the arch was 26.0 m away going up (both runs) and 17.7 / 18.5 m going down. Drawn over them while farther than about 38 m: 0. Frames sampled 84 to 89 per lift, 42 to 45 of them in phase 2.
  - Swell: 1 play at the end of the lift up, direction cos 1.0000000 to the formation center, play() 0.1 ms; none on the return.
  - Cue at the start gaze (−12°): outside (up), chevron at −0.32 / 15.79° in view (top edge 18.29°), 114.3 cm away, level 1, cue tint. At the recording gaze: in view, level 0.83 two frames later, 0 after the fade. Back on the table, looking up at +16.8°: down.
  - Unchanged S1 checks: scale 250, heading −0.30°, 0.1500° core, ring 2.000° at true position, Respace and Fix all in the sky, table pose restored.
- Shots, with the gaze on the formation center:
  - `lift25`: yaw −0.16°, pitch +2.99°, 1.81 m.
  - `lift50`: yaw −0.30°, pitch 14.22°, 3.09 m, reveal 0.
  - `lift75`: the same yaw and pitch, 27.10 m, reveal 1.
  This confirms in the preview that phase 2 keeps the image fixed.
- LEAF in Preview 1, Evening Room, start pose, Lens Studio in front, serial: 16 of 16 runs passed (all 14 other scenarios, `fix-all` with prompts 1, 2 and 3, `ai-live` in mode `fail` only: 404, no Gemini). The chevron never showed at the start pose in these runs.
- Screenshots cropped to the display area (x 204 to 1857 of 2062, resampled to 1200 × 1369). At 25 % the swarm, 1.8 m away, draws over the arch, nearer than it (allowed). At 50 % and 75 % it is the same image; at 75 % the spoke tips below 10° are hidden. `s2-cue-up` shows the chevron at the top center. No brand text in the frames.
- Logger:
  - Since the startup check at 13:08:55: 0 errors and 0 warnings from project code.
  - Before it, transient lines only while editing and wiring: 2 mid-edit compile failures, and "Input sky was not provided" between adding the OffViewCue script and wiring it.
  - Remaining warnings come from the engine, editor and packages: the depth-format fallback, SceneMaterialBatcher, UIKit `capitilizationOverride`, and the editor's analytics network auth.
- Secret scan of the changed text files: 0 hits.
- Saved with `save-project-safe`.
  - The scene diff is only the `OffViewCue` object and its wiring.
  - 0 AiPreviewAgent objects. All seven `_DevTest` objects and `LEAF Plugin Bridge` are disabled (the bridge was enabled for the runs).
  - Preview 1 is on Evening Room at (0, −104, −184), pitch −12°.

**Open issues.**
- "Weighted by phase 2 progress" taken literally fails the done criterion. A weight equal to the full phase 2 progress draws hidden drones at part brightness while the swarm is 38 to 230 m away. The reveal therefore follows phase 2 progress but completes at half of phase 2 (26.3 m). Phase split 1.0 s + 1.0 s and the 3 m near distance are my choices; the brief gave only the 2.0 s total and "a few meters".
- The 38 m nearest-rooftop figure is S0's rough parallax estimate. The check has a 12 m margin (26 m).
- Phase 2 changes only depth (stereo), so on glasses the second second may read as a pause: feel unproven.
- The chevron's box uses drawn drones only. While takeoff is hidden behind the skyline nothing is drawn, so the chevron stays hidden until the first drones clear 10°.
- The sky swell is the sixth voice, at the section 3 limit of 6. Startup warming of both swells took 25 to 76 ms in OnStart (was one swell).
- The 24.7 ms frame on the first `sky-view` run was not reproduced. It is under the 50 ms rule.
- `Open site` eye height 1.65 m is an assumption until world placement.

**Next step.** Haval reviews `s2-lift-25/50/75.png` and `s2-cue-up.png`, and decides on the reveal timing within phase 2, then commits.

**Learned.** A fixed-image push-out (scale in proportion to distance) makes depth the only thing that changes, so the skyline reveal must finish while the swarm is still nearer than the rooftops: the done criterion sets when the reveal may run, not how far it fades.

## 2026-12-04 · S3: refit the Evening Outdoor profile against a sky map (not applied; profile unchanged)

**Goal.** Drones draw over the two small palm crowns in the street gap (HELLO is the worst case), and masking them is ruled out because real Specs cannot hide drones behind real trees. Refit `Preview · Evening Outdoor` by moving the audience only:
- build a 2D sky map;
- search distance, heading and reveal under a hard constraint: no visible drone on an object pixel in any sampled frame;
- apply the best profile.
After the first result Haval decided: keep 230 m, −0.3°, reveal 10.0°, and make two quick checks first (the full 360° of the panorama, and moving the preview camera along the street). Report any position with at least 85 % of hold drones visible and no drone over an object, then stop.

**Agents and skills.** No agents, no CLAD skills. Tools: Lens Studio MCP (`MovePreviewCamera`, panel screenshots, `PreviewPanelTool`, `scene-graphql` read, `ExecuteEditorCode` read). Node `npx tsx` to export the shows. Python with numpy and OpenCV in the session scratchpad, reusing the S0 frames and calibration (f = 2854.5 px, 2062 × 1888 panel).

**What changed.**
- New: `docs/prototype/s3-skymap.png`, the forward sky map. It covers azimuth −60° to +60° and elevation −5° to 63° at 10 px per degree. Objects (buildings, palms, trees, the arch, poles and unsurveyed corners) are light, with a 0.2° margin drawn around them. Long, thin horizontal wires are not objects. It is for verification only.
- New: `docs/prototype/s3-skymap-candidates.png` (HELLO from three profiles) and `s3-position-b-west.png` / `s3-position-b-east.png` (camera position B, below).
- No scripts, scene, assets, profile, tests or spec changed.

**How it was verified.**
- Shows sampled every 0.05 s of show time from the data the Lens plays: Opening and Celebration (baked), Celebration after its prepared Respace, and the three AI fixtures before and after Fix all. That is 3.50 M lit-drone samples. Each drone's azimuth and elevation come from the sky pose (eye at (0, eyeHeight, D) in show meters). A drone is "on an object" when it falls on a pixel of the map dilated by 0.2° (the 0.075° core radius plus survey error). The smallest safe reveal is the highest elevation of any lit drone on an object.
- Forward search (120 to 260 m in 5 m steps, heading −5° to +5° in 0.5° steps): every show, every segment kind (holds included) crosses a crown.
  - From 200 m out, the two small crowns in the gap (azimuth ±7°, up to 16.6°) set the reveal at 16.6° to 17.3°.
  - Nearer in, the 80 m width reaches the taller palms at −11° and +14° and the brick tower (about 26°).

| D (m) | Heading | Reveal | Center | Visible, all samples | Visible, holds | HELLO hold |
|---:|---:|---:|---:|---:|---:|---:|
| 125 | +4.5° | 26.2° | 25.0° | 10.1 % | 35.5 % | 21 % |
| 215 | −0.5° | 16.7° | 15.2° | 8.0 % | 28.8 % | 15 % |
| 230 | −1.0° | 16.6° | 14.2° | 5.2 % | 18.7 % | 0 % |
| now: 230 | −0.3° | 10.0° | 14.2° | 31.4 % | 94.4 % | 100 % (77,346 samples over objects) |

- Check 1, 360° from the reset camera (the 34 S0 frames): the best direction is behind the camera, at 43.6 % of hold drones (heading 179°, 200 m, reveal 16.6°). The best forward result is 42.3 %. No direction reaches 85 %.
- Check 2, moving the camera:
  - Top-down captures showed the layout. The arch spans z −33 to −50 m, the gap palms stand at z −59 m, a cross street runs from z −70 to −88 m, and a plaza goes to z −138 m. Behind the camera, two rows of trees line about 95 m of street.
  - Quick looks: the plaza, just past the arch and looking back down the street are all blocked.
  - Full panorama at B = (0, 0, −79 m), the cross street (20 frames at pitch 5° and 28°). Along the cross street the sky is open to the horizon, because the modeled world ends there.
  - At 230 m, 100 % of hold drones are visible with no drone over an object for headings −107.5° to −101.5° (west) and +101.5° to +113.0° (east). No reveal is needed: even takeoff from the pad never touches an object.
  - These windows are a lower bound. The panel's lighter outside band showed up near ±90° in the stitch and was counted as an object. A 9 m sideways shift confirmed that no real object is there.
- Brand check of the two B crops: no text or logos. Both show untextured magenta back-faces in the display area: a building edge on the left (west), and a strip along the horizon and up the right edge (east).
- Preview 1 was found on Evening Outdoor at the session start, although S2 recorded Evening Room. It is now on Evening Room, camera at (0, −104, −184), pitch −12°. 0 AiPreviewAgent objects. Not saved: nothing in the project changed.

**Open issues.**
- The profile stays at 230 m, −0.3°, reveal 10.0°, so drones still draw over the two gap crowns (HELLO's H and O). With a single reveal angle, no audience distance or heading on this street avoids them without hiding most of the show.
- Position B passes the constraint, but only by looking off the edge of the modeled world. The view has a flat ground edge, the magenta back-faces and no city skyline. Using it would also move the Sky view eye away from the table pose; recording would need a camera move between table and sky, or the whole demo there.

**Next step.** Haval decides whether to record Sky view from position B (west at about −104.5° looks cleaner than east), keep the street and accept the crowns, or look at another scene.

**Learned.** With one reveal angle, the constraint is set by the single highest object any drone crosses, not by the skyline. Two thin palm crowns inside the gap cost more than the buildings around it.

## 2026-12-04 · S4: site mask in the preview profile (drones hidden behind the modeled objects)

**Goal.** Haval's decision after S3, which replaces "do not mask". The profile stays at 230 m and −0.3°. The preview site profile gets a site mask: drones are hidden behind the preview's palms, trees, arch and buildings, as real objects would hide a real show from this audience position. This is disclosed and never implied to be a device feature. The work:
- bake the S3 sky map into Core (about 5 px per degree, preview only);
- multiply each drone's glow alpha by the mask, with a soft edge of about 0.3°, in phase 2 and at rest, so the mask replaces the single reveal angle;
- add Core tests;
- write the disclosure in spec section 13 and the report;
- retake five frames;
- run LEAF.
"Open site" has no mask and keeps the skyline reveal. `evaluate()`, safety and every number are unchanged, and the ring is never masked. No Gemini calls.

**Agents and skills.** No agents. CLAD: `editor-api` (`save-project-safe`). Tools: Lens Studio MCP (`RecompileTypeScriptTool`, `RunAndCollectLogsTool`, `run_leaf_scenario`, `list_leaf_scenarios`, `leaf_status`, `PreviewPanelTool`, `MovePreviewCamera`, panel screenshots, `scene-graphql`, `ExecuteEditorCode`). Python with numpy (the S3 session's scratchpad venv) for the bake, and `sips` for the crops.

**What changed.**
- New `tools/bake-site-mask.py`. It reads the S3 object map (10 px/°, the map in `s3-skymap.png` without its 0.2° margin) and writes `Core/SiteMaskBaked.ts`:
  - 600 × 340 cells at 5 px/°, azimuth −60° to +60°, elevation +63° to −5°;
  - a cell is an object if any of its four source pixels is one, and the script asserts that no source object pixel is lost;
  - 79,315 object cells (38.9 %), run-length encoded in 6.4 KB.
- New `Core/SiteMask.ts`:
  - the decoder checks row count, row width and an object-cell checksum;
  - `isObjectAt` and `distanceToObjectDeg` (azimuth weighted by cos(elevation));
  - `siteMaskLevel`: 0 on an object cell, then smoothstep over 0.3° of angular distance on the sky side;
  - outside the map, everything above +63° is sky and everything else is an object.
- `Core/SiteProfile.ts`:
  - `siteMask` on the profile (decoded mask on `Preview · Evening Outdoor`, null on `Open site`);
  - new `skyVisibility(site, az, el)`, which uses the mask when there is one, otherwise the reveal angle;
  - the S0 reveal angle 10.0° stays in the preview profile for reference only.
- `SwarmRenderer.setReveal(eyeShowM, headingDeg, site, weight)`: each lit drone's LED is multiplied by `skyVisibility` at its world direction (heading plus its show-frame azimuth). `SkyView` passes its heading and profile, and its startup log names the mask.
- LEAF `SkyViewScenario.ts`:
  - the lift-frame done criterion now uses the mask's object cells instead of the S0 angle and gap;
  - the drawn-LED check uses the mask by world direction;
  - new check: no drone over an object cell is drawn above 0.05 (lift-up and issue frames);
  - new shot `hello` (Opening's HELLO hold).
- `tools/core-tests.ts`: new section "site mask", 16 checks.
- Spec section 13 (only that section): the S4 intro, the profile field, the lift and rendering lines, the new "Site mask (S4, preview only)" part with the disclosure, the done criterion, testing, frames and labels.
- `docs/prototype/PROTOTYPE_REPORT.md`: an S4 update block at the top with the disclosure.
- Frames: `docs/prototype/s4-sky-hello.png`, `s4-sky-sun.png`, `s4-sky-logo.png`, `s4-sky-celebration-issue.png`, `s4-sky-celebration-fixed.png`.
- Scene: unchanged. `LEAF Plugin Bridge` was enabled for the runs and disabled again.

**How it was verified.**
- Core tests: 641 passed, 0 failed (was 625). Edge tests: 108 passed, 0 failed.
  - Mask checks:
    - spot checks: sky in the gap at the formation center; objects at the end of the street, the street, the brick tower, the fluted building, both small gap palms (±7°, 15°) and the left buildings; outside-map rules;
    - soft edge: exactly 0 up to an object edge, 0.5 at 0.15°, 1 from 0.3°, monotonic, at most 0.05 % change per 0.0001°; cos(elevation) weighting; diagonal corner distance;
    - 3000 random directions match a brute-force distance, with 0 leaks on object cells;
    - the decoder rejects corrupted data.
  - Shows in the sky at rest, every 0.1 s, in world terms (six shows: Opening, Celebration, Celebration after Respace, AI prompts 1 to 3):
    - 1,173,830 lit-drone samples, 652,888 of them over object cells (takeoff and landing included);
    - worst alpha over an object cell 0, and 0 samples above 0.05;
    - the renderer's azimuth formula equals the world azimuth (error under 1e-9°).
  - Hold drones shown: Opening 83.9 %, Celebration 97.1 %, Celebration after Respace 92.5 %, AI 92.0 to 93.9 %.
  - HELLO hold: 59 of 85 lit drones show.
  - Cost: about 0.41 µs per lit drone in Node.
- LEAF `sky-view` in Preview 1 on Evening Outdoor, camera at the reset pose, Lens Studio in front: passed twice.
  - Lift up 1.989 / 1.988 s, down 2.003 / 1.999 s. Own time at most 2.2 ms per frame (frame rule 50 ms).
  - Mid-lift, every frame: the farthest drone drawn over an object cell was 25.2 / 28.1 m away going up and 19.0 / 18.7 m going down. Drawn over one while farther than 38 m: 0.
  - Lift-up check, during takeoff: 274 drones over object cells, brightest 0.000; worst LED error 0.0074.
  - Issue frame: 300 lit, 0 over objects, worst LED error 0.0013.
  - Ring 2.000°, 0.000 cm from the issue's true position. Swell, cue, Respace, Fix all and table restore as in S2.
- Shots `hello`, `sun`, `logo`, `issue`, `fixed` passed. In the Lens, 59, 85, 93, 300 and 57 drones were drawn: the HELLO count matches the Core test.
- Frames captured at gaze yaw −2.5°, pitch +16.8° (full 2062 × 1888), cropped to x 204 to 1857 and resampled to 1200 × 1369.
  - HELLO: the gap palms hide parts of the H and the O.
  - Sun: the lower rays end at the palm crowns.
  - The ring and leader are drawn over the palms and the arch (never masked).
  - No brand text in the display area.
- LEAF in Preview 1 on Evening Room, start pose, Lens Studio in front, serial: 16 of 16 configurations passed, with one retry. They were the 13 other scenarios, `fix-all` with prompts 1, 2 and 3, and `ai-live` in mode `fail` (404, no Gemini).
  - `console-reach-ik` failed on its first run with "ray failed to converge on PlayPause": the IK ray hit nothing in 286 frames. It passed on the rerun. No code it uses changed.
  - Longest compose or check frames 20.2 to 28.3 ms (limit 50 ms).
- Logger after the last recompile: 0 errors and no warnings from project code. Warnings come only from the editor, engine or packages: network auth, UIKit `capitilizationOverride` ×2, the depth-format fallback, SceneMaterialBatcher.
- Secret scan of the changed text files: 0 secrets (the one match is the report's sentence naming the scan patterns).
- Saved with `save-project-safe`. 0 AiPreviewAgent objects. All seven `_DevTest` objects and `LEAF Plugin Bridge` are disabled. Preview 1 is on Evening Room at (0, −104, −184), pitch −12°.

**Open issues.**
- With the mask, takeoff and landing, and the lower parts of tall shapes, are hidden more often than with the 10° angle wherever they pass behind buildings or palms. For example, Opening hides 68.7 % of all lit samples (mostly takeoff and landing) and 16 % of hold drones. That is the intended realism, but HELLO loses 26 of 85 drones behind the two gap palms.
- Inside the gap the mask is lower than 10° (the solid skyline there is 8.0° to 9.4°), so drones between the palms show lower than before.
- The baked mask is valid only at the preview's reset eye. If the preview camera is moved before pressing Sky, the mask is wrong for that eye (the reveal angle had the same limit for elevation).
- `console-reach-ik` was flaky once (see above).
- `tools/bake-site-mask.py` needs the S3 object map (`objmask.npy`), which is still only in the S3 session scratchpad, not in the repo. `SiteMaskBaked.ts` is the committed source of truth.

**Next step.** Haval reviews the five `s4-*` frames, then the Sky view recording.

**Learned.** Putting the soft edge entirely on the sky side (smoothstep of the distance to the nearest object cell) makes "fully hidden over an object" exact by construction. A soft edge centered on the boundary would leave half-bright drones over the palm crowns.

## 2026-12-04 · S5: audience moved closer in the preview profile (175 m, +0.5°)

**Goal.** In Sky view the show should sit higher, above the two far palm crowns in the center of the gap, and look bigger. Do it only by moving the audience in `Preview · Evening Outdoor`: altitudes, sizes and safety data unchanged, and the site mask keeps hiding drones behind buildings and palms.
- Search 140 to 200 m (5 m steps) and heading −3° to +3° (0.5° steps) with the mask. Constraints: the 80 m box fits the 32.3° display width at the recording gaze with at least 1° per side; the formation center is above the far crowns; look-up at most 25°. Objective: the share of hold drones shown across Opening, Celebration before and after Respace, and the three AI fixtures.
- Apply the best one, recompute the recording gaze, check that the mask stays valid, retake four frames, run LEAF, then stop.

**Agents and skills.** No agents. CLAD: `editor-api` (`save-project-safe`). Tools: Lens Studio MCP (`MovePreviewCamera`, panel screenshots, `PreviewPanelTool`, `RecompileTypeScriptTool`, `RunAndCollectLogsTool`, `run_leaf_scenario`, `list_leaf_scenarios`, `scene-graphql`, `ExecuteEditorCode`). Node `npx tsx` for the search (scratchpad script on the repo's Core and baked shows, the S4 core-test method: every 0.1 s, alpha after 6-bit quantization above 0). Python with numpy and OpenCV (an earlier session's scratchpad venv) for the parallax and crops, and `sips` for the crops.

**What changed.**
- `Core/SiteProfile.ts`: `Preview · Evening Outdoor` is now heading **+0.5°, 175 m** (was −0.3°, 230 m); comments updated (the reveal now completes at √(3 m × 175 m) = 22.9 m). `Open site` is unchanged (230 m).
- `tools/core-tests.ts`: the profile values and status copy ("Sky view · 175 m away"); the survey check is replaced by an S5 check (center 18.42°, above the crowns plus the 0.3° soft edge, at most 25°); a new check measures both far crown tops in the mask (16.4° and 16.6°); the rising-drone reveal check uses the profile's distance.
- LEAF `SkyViewScenario.ts`: status copy from the profile, anchor 17500 cm at heading 0.5°, ring distance relative to the profile, recording pitch 17.6°.
- Comments only: `Lens/SkyView.ts`, `Lens/ConsoleUI.ts`.
- Spec section 13 only (profile and S5 search, status row, reveal distance, glow sizes, mask validity and the known over-cover, recording gaze, S5 frames, labels).
- Frames: `docs/prototype/s5-sky-sun.png`, `s5-sky-hello.png`, `s5-sky-logo.png`, `s5-sky-celebration-fixed.png`.
- Scene: unchanged on disk. `LEAF Plugin Bridge` was enabled for the runs and disabled again.

**How it was verified.**
- Far palm crowns in the gap, from the baked mask: left azimuth −7.7° to −4.6°, top 16.4°; right +5.6° to +9.2°, top 16.6°.
- Search: 169 candidates, 94 meet the three constraints (160 to 195 m). Baseline 230 m, −0.3°: 92.5 % of hold drones shown, center 14.2° (2.4° below the crowns). Top candidates (gaze yaw clamped to the S0 brand-safe window −5° to 0°, pitch centered on the 20 to 100 m box):

  | D | Heading | Holds shown | Opening / Cel / Cel+R / AI1 / AI2 / AI3 | Center | Over crowns | Gaze yaw, pitch | Margin L / R | Mask valid |
  |---:|---:|---:|---|---:|---:|---|---|---|
  | 170 | +1.0 | 96.05 % | 89.4 / 98.4 / 93.1 / 100 / 97.9 / 97.9 | 18.92° | +2.32° | 0.0, 18.1 | 3.7 / 1.7 | no (−0.6 m) |
  | **175** | **+0.5** | **95.95 %** | 88.5 / 98.6 / 94.7 / 98.5 / 97.4 / 96.9 | 18.42° | +1.82° | 0.0, 17.6 | 3.6 / 2.6 | **yes (+4.4 m)** |
  | 170 | 0.0 | 95.86 % | 89.4 / 98.4 / 93.4 / 100 / 97.1 / 97.0 | 18.92° | +2.32° | 0.0, 18.1 | 2.7 / 2.7 | no (−0.6 m) |
  | 165 | 0.0 | 95.77 % | 87.8 / 98.7 / 93.1 / 99.3 / 97.6 / 97.6 | 19.45° | +2.85° | 0.0, 18.6 | 2.3 / 2.3 | no |
  | 185 | 0.0 | 95.59 % | 90.9 / 98.2 / 94.0 / 95.6 / 96.9 / 95.6 | 17.48° | +0.88° | 0.0, 16.8 | 3.8 / 3.8 | yes (+14.3 m) |

  Below 155 m the box does not fit with 1° margins. From 200 m on, the center is below the crowns.
- Mask validity (the eye is unchanged, so the directions hold; the question is depth):
  - A top-down capture (300 m up over z −130 m) showed the modeled world ends at the plaza (about z −136 m), with one rooftop box beyond it and a dark ring about 190 to 196 m away.
  - Views raised 20 m and 40 m above the eye put the ring at ground level, below the eye's skyline. They put the box at about 156 m and 18 m tall: its top at −1.44° and −8.70°. A zoomed top-down view puts its faces at z −152.3 to −156.2 m.
  - At 170 m the nearest drones (155.7 m, climbing, at 6.7°) reach the box's depth: margin −0.6 m, inside the measurement error. At 175 m the nearest drone the mask hides is 160.7 m away: margin +4.4 m. That is why 175 m, +0.5° was applied instead of the top-scoring 170 m (0.1 point higher).
- Recording gaze: yaw 0.0°, pitch +17.6° (box centered vertically; the balanced yaw +0.5° is outside the S0 brand window, which ends at 0.0°).
- Core tests 642 passed, 0 failed (was 641). Edge tests 108 passed, 0 failed. Hold shares in the core test equal the search: 88.5 / 98.6 / 94.7 / 98.5 / 97.4 / 96.9 %. HELLO 75 of 85 (S4: 59). No drone over an object cell above alpha 0.05: 542,667 samples over object cells, worst alpha 0.
- LEAF `sky-view` in Preview 1, Evening Outdoor, reset pose, Lens Studio in front: passed twice.
  - Status "Sky view · 175 m away". Anchor (152.7, −173.3, −17499.3) cm, heading 0.50°, scale 250, core 0.1500°.
  - Lift up 1.988 / 1.998 s, down 1.984 / 1.984 s; own time at most 2.5 ms per frame.
  - Mid-lift: the farthest drone drawn over an object cell was 23.9 / 25.6 m away going up and 13.2 / 16.8 m going down; drawn over one while farther than 38 m: 0.
  - Takeoff: 176 / 184 drones over object cells, brightest 0.000. Issue frame: 300 lit, 0 over objects.
  - Ring 2.000°, 183.4 m away, 0.000 cm from the issue's true position. Swell cos 0.9999999 (one play). Cue up at the start gaze, faded at the recording gaze, down on the table. Respace "Fixed / Closest 1.58 m / 69 of 300 lit". Fix all · 3 → Fixed.
- Shots `sun`, `hello`, `logo`, `fixed` passed. The Lens drew 85, 75, 89 and 56 drones (the Core counts are 85, 75, 89).
- Frames captured at yaw 0.0°, pitch +17.6° (full 2062 × 1888), cropped to x 204 to 1857 and resampled to 1200 × 1369.
  - Every formation sits above the two far crowns.
  - At 175 m the formations are wider than the gap. The right edge of HELLO (O: 10 of 18 drones; S4: 8 of 18), the right foot of the logo's dome and most of the 7 of 2027 after Respace (5 of 13; S4: 9 of 13) go behind the brick building.
  - No sign, logo or third-party text in any display area (lower corners checked at full resolution; the lettering in the panel's outside bands is cropped away).
- LEAF in Preview 1 on Evening Room, start pose, Lens Studio in front, serial: 16 of 16 configurations passed. They were the 13 other scenarios, `fix-all` with prompts 1, 2 and 3, and `ai-live` in mode `fail` (no Gemini).
  - `crossfire-slowdown` and `ai-fallback` were interrupted on the first try. At 16:13:46 the LEAF plugin reloaded mid-run; `crossfire-slowdown` was cancelled and `ai-fallback` never started (no RUNS line). Neither reported a verdict. Both passed when rerun one at a time.
  - `ai-fallback`: Snap Cloud 404 after 2.73 s, then Opening.
  - `fix-all` ours per frame 28.2 / 32.7 / 20.4 ms. Prompt 3 had one single-chunk engine pause frame of 50.4 ms (`check segment 2`, 42.7 ms against a 1.0 ms prediction), reported and accepted under the frame rule.
- Logger after the last recompile and the final refresh: 0 errors. 5 distinct warnings, none from project code: editor network auth, UIKit `capitilizationOverride` ×2, the depth-format fallback, SceneMaterialBatcher.
- Secret scan of the changed files: 0 hits.
- Saved with `save-project-safe`. 0 AiPreviewAgent objects. All seven `_DevTest` objects and `LEAF Plugin Bridge` are disabled. Preview 1 is on Evening Room at (0, −104, −184), pitch −12° (it was found on Evening Outdoor at the session start).

**Open issues.**
- Wide formations at 175 m reach past the gap. The O of HELLO and the 7 of 2027 after Respace are partly behind the brick building on the right, and the frames read close to "HELL…" and "202…". The objective (share of hold drones) does not measure legibility; Haval to judge `s5-sky-hello.png` and `s5-sky-celebration-fixed.png`.
- The mask over-covers the gap center. The S3 map, and so the baked mask, has an object band at 7.0° to 8.4° from azimuth −4° to +5°, where the preview shows only sky and a thin wire above the real rooftops (about 6.2°). At 175 m it hides drones at about 23 to 27 m altitude in the gap center. This predates S5 and the mask was not changed.
- The validity margin rests on rough depth readings of the rooftop box (top-down and two-height parallax, a few meters of error). 175 m has 4.4 m; 170 m would not.
- Spec section 3 (`Sky view · 230 m away`) and section 4 (far clip "the swarm at 230 m") still name 230 m. Both stay true for the device profile; they were not edited, since only section 13 was in scope.
- The LEAF plugin reloaded once during a batch of runs, interrupting two scenarios with no verdict. Run one scenario per call.
- Feel unproven: whether 175 m reads better than 230 m on glasses, and the larger glow-size spread across depth (+12 % / −10 %).

**Next step.** Haval reviews the four `s5-*` frames against `s4-*`, decides whether the clipped right edge of wide words is acceptable or a heading toward −1° is preferred (it trades the 7 and the O for the left side), and commits.

**Learned.** A site mask is valid only while every object it marks is in front of the drones behind it. Moving the show closer turns that from a given into a constraint: here the far rooftop box, not the crowns or the display width, set the nearest usable distance.

## 2026-12-04 · L1: Logos (client SVGs from Snap Cloud as the show's finale)

**Goal.** A designer uploads client logo SVGs to a private Snap Cloud Storage bucket from a laptop; on Specs the user picks one in Compose and it becomes the finale of the current show, checked for safety like any scene. Time-box: done by Saturday night.

**Agents and skills.** No agents. CLAD: `specs-snap-cloud` (Step 0, storage API), `specs-leaf-write-scenarios`, `specs-leaf-run-in-preview`, `editor-api` (`save-project-safe`). Supabase docs search (storage RLS). Tools: Lens Studio MCP (`RecompileTypeScriptTool`, `RunAndCollectLogsTool`, `run_leaf_scenario`, `list_leaf_scenarios`, `leaf_status`, `scene-graphql`, `PreviewPanelTool`, `MovePreviewCamera`, panel screenshots).

**What changed.**
- Step 0 (feasible): SupabaseClient 4.0.0 storage `list("", {sortBy: created_at desc})` and `download(name)` → Blob → `text()` work as the Snapchat-signed-in user; nothing changed before this was confirmed.
- Snap Cloud setup, written for Haval (not applied; Claude handled no keys): `docs/prototype/LOGOS_SETUP.md` and `supabase/migrations/20261204180000_logos_bucket.sql` (private bucket `logos`, `image/svg+xml`, 64 KB; one `SELECT` policy for `authenticated`; no write policy).
- Core: `SvgLogo.ts` (new; allowlist check with 18 short reasons, normalization to the logo frame, registry, name fitting), `LabelWidth.ts` (new; generated by `tools/label-width.py` from Rethink Sans 500), `ShowSpec.ts` (`logoId`, `LOGO_ID_MAX_CHARS`, `validateShowSpec(..., {fromAi})`, `LOGO_FINALE_SCENE`, `applyLogo`), `Shapes.ts`, `Compiler.ts`, `Fixes.ts` (draw a registered `logoId`), `Tokens.ts` (L1 copy), `PresetsBaked.ts` (re-baked: hash only, data identical).
- Lens: `LogoLibrary.ts` (new), `PromptCard.ts` (Logos button, Logos card with 4 tiles and Back, dot previews), `ComposeFlow.ts` (logos, pick, rejected, unavailable), `ConsoleUI.ts` (`chooseMode`, scrub and play recede, wiring), `ShowPlayer.ts` (`authoredSpec`), `ChoreographClient.ts` (`signedInClient`, AI specs validated with `fromAi`).
- Tests: `tools/core-tests.ts` (L1 section, 111 checks), `tools/edge-tests.ts` (5 checks: `logoId` never comes from the AI); LEAF `LogosScenario.ts` and `LogoFixtures.ts` (new), `LeafIndex.ts`, `ConsoleRig.ts`, `TypedPromptScenario.ts` (chooser now has Logos).
- Test logos (original, no brands): `docs/prototype/logos/peaks.svg` (valid) and `badge.svg` (invalid: a transform).
- Spec: status line, sections 3, 5, 8, 9, 10, 12 and new section 14.
- Layout fix found in the list screenshot: tile names hung below the tile border (the Text centers the cap height in its box); the name box now sits 0.63 cm above the tile's bottom edge and the preview is 0.95 cm tall, 0.15 cm under the top edge.
- Scene: unchanged on disk. `LEAF Plugin Bridge` was enabled for the runs and disabled again.

**How it was verified.**
- Core tests 753 passed, 0 failed (was 642). Edge tests 113 passed, 0 failed (was 108). Logo applied to each base show (Fix all → result):
  - Opening + peaks: replaced scene 4, 117 drones; 1 issue → Fixed, closest 1.55 m.
  - Celebration + peaks: appended scene 4, 106 drones; 4 issues, Fix all · 2 → Fixed, 1.56 m.
  - AI prompt 1 / live 3 prompt 2 / prompt 3 + peaks: appended; Fix all · 3 / 4 / 6 → Fixed, 1.57 / 1.58 / 1.51 m.
- LEAF `logos` (mocked library, no network) in Preview 1, Evening Room, start pose, Lens Studio in front: phase `check` PASSED (14.4 s): chooser 6 live targets; list peaks (106 dots) and badge (rejected, 0 dots), 4 live targets; 2 downloads, reopen served from the cache; rejected card "Logo rejected / has a transform"; pick → "Logo · peaks" → "Logo · peaks · 106 drones", logo added as scene 4 before landing; 4 issues in 2 groups → Fix all → "Fixed / Closest 1.56 m / 69 of 300 lit"; unavailable card "Logos unavailable / the show plays on", show plays on; Gemini calls 0. Phases `chooser`, `list`, `finale` passed; `finale-sky` passed in Evening Outdoor at the reset pose (Opening + peaks, 117 drones, 0 issues left, closest 1.55 m).
- Every other scenario, one at a time, PASSED: `sky-view` (Evening Outdoor, reset pose); in Evening Room: `opening-plays`, `opening-logo`, `scrub-pauses`, `console-buttons`, `console-reach-ik`, `system-events`, `celebration-conflict-respace`, `crossfire-slowdown`, `ai-fallback`, `ai-live` (mode fail), `fix-all` prompts 1, 2 and 3, `check-hold`, `partly-fixed`, `typed-prompt`. No Gemini call: the only choreograph calls were the DEV mock and the deliberate missing function (404) of the fail paths.
- Screenshots: `docs/prototype/l1-chooser.png` and `l1-logo-list.png` (gaze −20° to show the card), `l1-logo-finale-table.png` (start pose), `l1-logo-finale-sky.png` (yaw 0.0°, pitch +17.6°, cropped to x 204 to 1857 and resampled to 1200 × 1369). No brand text in the frames.
- Logger after the last recompile: 0 errors, 5 known warnings (network auth, deprecated `capitilizationOverride` in UIKit TextMeasurement, depth format ×5, material batcher).

**Deviations from the brief (disclosed).**
- Files are downloaded when the Logos card opens, not on pick: the tiles need the points for their dot previews. Picking uses the cached result.
- The brief's status copy `Logo · summit · 106 drones` measures 20.1 cm, over the 19 cm row. Names are fitted by measured width (about 5 characters, cut with `…`), never shrunk; the test logos are named `peaks` and `badge`.

**Open issues.**
- Live Snap Cloud proof is pending: Haval creates the bucket and uploads the two test logos (`LOGOS_SETUP.md`); the real list/download path is logic-reviewed against the package source but not yet run against the bucket.
- Pre-existing, not L1: the scrub knob stays at full brightness when the scrub recedes (the knob draws from its own state style; setting the visual's opacity had no effect, so the attempt was reverted).
- The tile preview is small (0.95 cm); legibility on glasses is feel unproven.
- Logic proven: the SVG check, normalization, applying, safety and Fix all, the Logos card flow and its failure paths (tests and preview). Feel unproven: tile and preview legibility, and the logo finale on SPECS hardware.

**Next step.** Haval runs `LOGOS_SETUP.md`, uploads `peaks.svg` and `badge.svg`, opens Logos in Preview 1 signed in, and reviews the four `l1-*` frames; then commits.

**Learned.** A UIKit Text with vertical center alignment centers the cap height, not the line box, so descenders fall below a box sized to the cap; measure in a screenshot before trusting the layout math.

## 2026-12-05 · U1: UI polish (one design system, presentation only)

**Goal.** A refined, premium, consistent UI on branch `ui-polish`: one panel style for the console and every card, an eyebrow / title / meta type hierarchy, the five-row console, a list-card Compose chooser, the Logos gallery tiles and a cleaner safety card. Logic and behavior unchanged.

**Agents and skills.** No agents. CLAD: `editor-api` (`save-project-safe`), `specs-leaf-run-in-preview` (earlier in the session). Tools: Lens Studio MCP (`RecompileTypeScriptTool`, `RunAndCollectLogsTool`, `run_leaf_scenario`, `list_leaf_scenarios`, `scene-graphql`, `QueryRuntimeSceneTool`, `CaptureRuntimeViewTool`, `PreviewPanelTool`, `MovePreviewCamera`, panel screenshots). Python with OpenCV (an earlier session's scratchpad venv) to tile the board, `sips` for the crops. No Gemini call.

**What changed.**
- Core `Tokens.ts`: panel tokens (1.2 cm padding, 1 cm radius, 0.05 cm `cue` hairline at 20 %), console 24 × 15 cm, cards 23 × 15 cm, two-line offsets (+0.9 / −0.76 cm), heading 0.9° cap, eyebrow tracking +12 %, icon button 3 cm with 1.5 cm icons, motion (220 ms fade, 0.96 → 1 scale, 30 ms stagger, 0.3 cm hover lift), U1 copy (eyebrows, titles, pill, chooser rows, Logos meta, Rejected badge). `Evaluate.ts`: `consoleHeadingAt` (eyebrow where + title) and `formatClockEnds`. `LabelWidth.ts`: `trackedWidthCm`, `fitLabel` (cut with `…`, never shrink). `PresetsBaked.ts` re-baked (hash only).
- Lens: `PanelKit.ts` (new: panel chrome through the UIKit Frame's own setters, `StatusPill`, `lineText`, `iconGlyph`), `LogoTileView.ts` (new: tile states), `ConsoleUI.ts` (five rows: eyebrow; title + pill; Play + Sky + Compose; scrub with elapsed / total; segmented Opening / Celebration), `PromptCard.ts` (list-card chooser, Logos gallery, shared card layout), `SafetyView.ts` (eyebrow, headline in state color, muted meta, full-width action), `SkycueTheme.ts`, `UiLayout.ts`, `ShowPlayer.ts` (cached heading and clock ends), `ComposeFlow.ts` (the safe verdict now lives in the pill).
- Icons: `icon_idea.svg`, `icon_logos.svg`, `icon_back.svg` (original, 2 px stroke on the 64 px grid).
- Dev: `ThemePreview.ts` board shows every U1 component and state; LEAF `ConsoleRig`, `OpeningPlays`, `ConsoleButtons`, `CheckHold`, `TypedPrompt`, `Logos` (new phase `loading`) read the new heading, pill and eyebrows.
- Tests: `tools/core-tests.ts` U1 checks (heading copy, geometry, every preset title fits beside the pill, eyebrows fit, tile reason and name fitting, motion constants).
- Spec: status line and section 3.
- Scene: UIKit package untouched. The `.meta` changes are Lens Studio's own (new script inputs). `LEAF Plugin Bridge`, `_DevTest ThemePreview` and `_DevTest FitCheck` were enabled for the runs and disabled again (FitCheck inputs now 24 × 15, shift −11.75). One `AiPreviewAgent Handler` (installed by the runtime capture tool) was removed before saving.

**How it was verified.**
- Core tests 770 passed, 0 failed. Edge tests 113 passed, 0 failed.
- LEAF on the final 15 cm geometry, one scenario per call, Lens Studio in front, 19 of 19 configurations PASSED:
  - Preview 1, Evening Room, start pose: `opening-plays`, `opening-logo`, `scrub-pauses`, `console-buttons`, `console-reach-ik`, `system-events`, `celebration-conflict-respace`, `crossfire-slowdown`, `ai-fallback`, `ai-live` (mode fail), `fix-all` prompts 1, 2 and 3, `check-hold`, `partly-fixed`, `typed-prompt`, `logos` (check).
  - Evening Outdoor, reset pose: `logos` finale-sky; `sky-view` passed on its second run (the first call timed out right after the scene switch, before the scenario started, as in the S-sessions).
- Section 4 fit checks at 24 × 15: FitCheck fits the venue and show in the camera FOV (span 23.7 × 24.2°); the console zone covers no venue feature (clearance below the plaque 2.4°) and is fully visible for gaze −44.9° to −17.1°. Card far corners at gaze −20°: (14.0, −6.6) and (14.2, −15.4) against half-angles 16.0 × 18.5, so 1.8° horizontal and 3.1° vertical margin (≥ 1° required).
- Text sizes from the runtime log: label cap 1.153 cm (0.68° at 97.2 cm), heading cap 1.526 cm (0.9°). 6 live targets on the console; Play 14.6 × 3 cm.
- Screenshots in `docs/prototype/` (cropped x 204 to 1857 of 2062, resampled to 1200 × 1369): `u1-console.png`, `u1-chooser.png`, `u1-logos.png`, `u1-logos-loading.png`, `u1-issue.png`, `u1-fixed.png` (Evening Room, gaze −20°), `u1-sky-console.png` (Evening Outdoor, gaze −20°). `u1-system.png` is the ThemePreview board: four section renders (type, icons, buttons, states) tiled 2 × 2.
- Logger after the last recompile: 0 errors and no warnings from project code; 5 known warnings (network auth, UIKit `capitilizationOverride` ×2, depth format, material batcher).
- Saved with `save-project-safe`. 0 AiPreviewAgent objects. All seven `_DevTest` objects and `LEAF Plugin Bridge` are disabled. Preview 1 is on Evening Room at (0, −104, −184), pitch −12°.

**Deviations from the brief (disclosed).**
- Console and cards are 15 cm tall, not the agreed 14: with labels fixed at 0.68°, two-line rows (chooser, tiles) need a 1.66 cm line pitch and 3.5 cm rows to keep descenders clear.
- Idle shows eyebrow `OPENING` and title `Ready`: `300 drones` (11.8 cm at 0.9°) and the pill do not share the 21.6 cm row.
- A rejected tile's reason is cut with `…` to the tile (reasons measure 11.9 to 13.8 cm against 9.25 cm); the full reason shows on the card after a tap. Alternative offered: drop the badge and give the reason two lines. A rejected tile shows no preview.
- Tile name and count sit beside the 3.8 cm preview, not below it.
- Title at 0.9° (not 1.0°) so the scene name and the pill share row 2; cards are 23 cm wide.
- The safe verdict and `Checking…` moved to the pill; row 1 no longer flashes the verdict.
- The console is shifted 11.75 cm left so the card slot fits on its right; without a card it sits left of center.
- `u1-system.png` is tiled from four runtime renders, not one preview frame: the 3 × 2 board does not fit one view at legible size.

**Open issues.**
- The palette and glyph-sheet panels of the board are not in `u1-system.png` (unchanged since P0; `p0-palette.png`, `p0-glyphs.png`).
- `sky-view` times out once right after a preview scene switch; a rerun passes.
- Pre-existing: the scrub knob stays bright when the scrub recedes.
- Logic proven: layout, copy, fitting, states and every flow (tests and preview). Feel unproven: hairline and 0.68° legibility, the hover lift and the 220 ms motion on SPECS hardware.

**Next step.** Haval reviews the eight `u1-*` frames and the deviations, decides on the rejected-tile reason, and commits the branch.

**Learned.** With text size fixed by visual angle, the line pitch, not the panel design, sets the minimum panel height: decide the type scale first and derive the rows from it.

## 2026-12-05 · U2: polish pass from the u1 review

**Goal.** Six fixes from Haval's review of the u1 frames, then stop: (1) Logos tiles fill the card, preview first; (2) rejected tile; (3) chooser padding and grid; (4) primary buttons read as primary, never disabled; (5) console centered without a card, sliding left (220 ms smoothstep) when one opens; (6) the venue off the record sleeve. Haval's decisions before coding: keep the 2 × 2 grid and 4 logos (so a 60 % preview with the name only, no drone count, and a one-line rejected reason still cut with `…`), and grow the console and every card to 16 cm.

**Agents and skills.** No agents. CLAD: `editor-api` (`save-project-safe`). Tools: Lens Studio MCP (`RecompileTypeScriptTool`, `RunAndCollectLogsTool`, `run_leaf_scenario`, `list_leaf_scenarios`, `leaf_status`, `scene-graphql`, `PreviewPanelTool`, `MovePreviewCamera`, panel screenshots). Python with fontTools (earlier scratchpad venv) for font metrics, `sips` for the crops. No Gemini call.

**What changed.**
- Core `Tokens.ts`: console and card height 16 cm (was 15); two-line offsets +1.02 / −0.64 cm (was +0.9 / −0.76), which center the glyphs from cap top to the lowest descender; `Typography.descenderCaps` (232 / 700, Rethink Sans); chooser rows 3.85 cm, 0.2 cm apart, 0.15 cm under the eyebrow row, 0.5 cm padding; Logos tiles 4.8 cm tall with a 60 % preview; primary fill and border intensities. `PresetsBaked.ts` re-baked (hash only).
- `PanelKit.ts`: `primaryStyle(button, content)`, through UIKit's own APIs only: the RoundedRectangleVisual's per-state `defaultGradient` / `hoveredGradient` / `triggeredGradient` and `border*Gradient` in `cue`, and `ElementContent.useTextColorOverride` / `textColorOverride` in `text`. Applied to Play (`ConsoleUI`) and the fix button (`SafetyView`). The UIKit package is untouched.
- `ConsoleUI.ts`: rows from the content's top edge (eyebrow level with the cards' eyebrows, title 0.5 cm under it, then 1 cm gaps); the slide: built at the shifted place (text sized for the farther place), centered on the first frame, and moved by local x only over 220 ms smoothstep while any card is open (prompt card, or a slot registered with `registerCardSlot`). Getters `slideLevel`, `slideOffsetXCm`, `isSliding`.
- `SafetyView.ts`: registers its card with the console; redraws the leader in LateUpdate while the console slides; the card fit log measures at the shifted place.
- `PromptCard.ts`: equal chooser rows from the top; the 2 × 2 grid fills to the inner bottom edge. `LogoTileView.ts`: preview on top (dots fit 2.3 cm tall and the 9.25 cm inner width), the name centered below, no count row; rejected = badge over a one-line reason as one centered block. Its constructor no longer takes the drone-dot icon (the `iconDroneDot` inputs stay wired but the tiles no longer use them).
- Dev: `ThemePreview.ts` tile calls and spacing. FitCheck inputs now 24 × 16 (shift −11.75; run at 0 and −11.75).
- Tests: `tools/core-tests.ts` U2 checks (16 cm geometry, two-line block centering, chooser fill and ≥ 0.3 cm text clearance, grid fill, 60 % preview and name band, rejected block, console row gaps, primary intensities; tile name width 9.25 cm).
- Venue: the Preview 1 start pose moved to (2, −104, −215) cm, pitch −12° (was (0, −104, −184)), so `StageRoot` lands at (2, −144, −320) on a plain part of the coffee table: the plaque is about 3 cm past the sleeve's far tip, the far edge about 3 cm inside the table edge. No code change (the placement is relative to the eye).
- Spec: status line, section 3 (two-line offsets, console 24 × 16 and its rows, console position and slide, cards 23 × 16, chooser, Logos tiles, primary buttons, Logos copy) and section 4 (the new start pose; the request named section 3 only, section 4 had to follow).

**How it was verified.**
- Core tests 780 passed, 0 failed. Edge tests 113 passed, 0 failed.
- Section 4 fit checks at 24 × 16 (FitCheck, start pose): venue and show fit the camera FOV (span 23.7 × 24.2°, window −6.3 / +6.1° around −12°). Centered (shift 0): zone h[−7.7, 7.7] v[−24.0, −14.6], covers no venue feature, 2.4° below the plaque, fully visible for gaze −44.9° to −17.7°. Shifted (−11.75): zone h[−14.9, 0.2], the same vertical numbers and verdicts. Card far corners at gaze −20°: (14.0, −6.6) and (14.2, −16.0) against half-angles 16.0 × 18.5 (1.8° and 2.5° margin).
- Runtime log: frame 24 × 16, rows 1.5 + 2 (0.5 cm) / 3 / 1.5 / 2, 1 cm apart; chooser rows 20.6 × 3.85 cm; tiles 10.05 × 4.8 cm; label cap 1.154 cm (0.68° at 97.2 cm); "slide: centered at x 0.00 cm; shifted place x −11.75 cm while a card is open"; in `celebration-conflict-respace` "slide left (a card opened)" then "slide to center (the card closed)".
- LEAF, one scenario per call, Lens Studio in front:
  - Preview 1, Evening Room, new start pose: `opening-plays`, `opening-logo`, `scrub-pauses`, `console-buttons`, `system-events`, `celebration-conflict-respace`, `crossfire-slowdown`, `ai-fallback`, `ai-live` (mode fail), `fix-all` prompts 1, 2 and 3, `check-hold`, `partly-fixed`, `typed-prompt`, `logos` (check) all PASSED. `console-reach-ik` failed on its first run ("ray failed to converge on PlayPause", ray hit nothing in 282 frames, as once in U1), then passed 2 of 2 (PlayPause hit 13 times, closest wrist 17.9 cm, far-field ray).
  - Evening Outdoor, reset pose: `sky-view` passed on its third call (the first two calls, right after the scene switch, never started the scenario on the Lens side); `logos` finale-sky PASSED.
- Screenshots in `docs/prototype/` (cropped x 204 to 1857 of 2062, resampled to 1200 × 1369): `u2-console.png` (sky-view shot `table`), `u2-chooser.png` (logos `chooser`), `u2-logos.png` (logos `list`), `u2-issue.png` (fix-all prompt 1 `before`), `u2-fixed.png` (fix-all prompt 1 `after`), all Evening Room at gaze −20°; `u2-sky-console.png` (Evening Outdoor, sky-view shot `sun`, gaze −20°).
- Logger after the last recompile: 0 errors, no warnings from project code; 5 known warnings (network auth ×2, UIKit `capitilizationOverride` ×2, depth format).
- Saved with `save-project-safe`. 0 AiPreviewAgent objects. All seven `_DevTest` objects and `LEAF Plugin Bridge` disabled. Preview 1 on Evening Room at (2, −104, −215), pitch −12°.

**Deviations from the request (disclosed).**
- Items 1 and 2 are only partly met, by Haval's decision (keep 2 × 2, 4 logos): the tile has no "106 drones" meta, and a rejected tile's reason is one line cut with `…` (full on the card after a tap).
- "Nothing empty under the grid" holds only with 4 logos: the mocked bucket (and the real one) hold 2 files, so the grid's second row is empty in `u2-logos.png`.
- Chooser text clears each row border by about 0.32 cm, the most 16 cm allows at the fixed label size; it reads tight in the frame.
- Primary buttons: the label is in `text` at full intensity; the play glyph keeps UIKit's icon tint (ElementContent has a text color override but no icon override). "Done" is the system keyboard's key, not a Lens button, so it is not styled.
- The venue moved by moving the Preview start pose (an editor setting), not the Lens; spec section 4 updated. The record sleeve now lies in front of the venue and shows through the translucent console panel.

**Open issues.**
- `console-reach-ik` stays flaky about 1 in 3 (IK ray never converges); unchanged code path.
- `sky-view` needs reruns after a preview scene switch.
- The Preview 1 camera drifted between calls once (found at z −176, later −152); set the pose before every LEAF run, since the stage is placed from the camera at reset.
- The leader line in the issue frame ends near the card's bottom-left corner, as in `u1-issue.png`; not investigated.
- Logic proven: geometry, slide, styles, every flow (tests, fit checks, LEAF, frames). Feel unproven: the 220 ms slide, the `cue` primary fill and the 0.32 cm row padding on SPECS hardware.

**Next step.** Haval reviews the six `u2-*` frames and the deviations, decides whether to add logos to the bucket (or an adaptive grid) for a full 2 × 2, and commits the branch.

**Learned.** A start pose is part of the layout: the stage is placed from the camera at reset, so every LEAF run and screenshot must begin from the same pose, or the venue lands somewhere else.

## 2026-12-05 · C1: cleanup before the repo goes public (branch `cleanup`)

**Goal.** Remove what should not ship without changing behaviour, scan for secrets, add a README, and fix two small UI items if safe. Haval approved the removal list after a survey (keep the 5 scenarios no done criterion names, both `uber_unlit` copies, `IconTint.mat` and `Base.png`).

**Agents and skills.** No agents. CLAD: `editor-api` (`save-project-safe`). Tools: Lens Studio MCP (`scene-graphql`, `ExecuteEditorCode`, `RecompileTypeScriptTool`, `RunAndCollectLogsTool`, `PreviewPanelTool`, `MovePreviewCamera`, `leaf_status`, `list_leaf_scenarios`, `run_leaf_scenario`).

**What changed.**
- Scene: removed `_DevTest SignIn`, `ThemePreview`, `FitCheck`, `CompileBench`, `ShowDriver`, `KeyboardProbe` and `LEAF Plugin Bridge` (its `MessagingBridge` script comes from the git-ignored LEAF plugin, so a clone would point at a missing script; the plugin re-adds the object when scenarios run). `_DevTest LeafIndex` stays (disabled). The `Scene.scene` diff is deletions only.
- Assets removed through the asset manager: the six dev scripts and their folders, `_Prototype/Audio/show_swell.wav` (replaced by `show_swell_short.wav` in P5), `Packages/AiPreviewAgentInspect.lspkg`.
- Kept: all 16 LEAF scenarios, `ConsoleRig`, `AiFixtures`, `LogoFixtures`, `Leaf.lspkg`, both `uber_unlit` copies, `IconTint.mat`, `Base.png`.
- Comments that named removed files updated (`Tokens.ts`, `SkycueTheme.ts`, `ChoreographClient.ts`, `SystemEvents.ts`, `LogoTileView.ts`, `ConsoleReachIKScenario.ts`). The `Tokens.ts` comment changes the Core inputs hash, so `PresetsBaked.ts` was re-baked (hash lines only).
- New `tools/fixtures/site-mask-objmask.npy` (the S3 object map, from the S3 session scratchpad); `bake-site-mask.py` on it rebuilds `SiteMaskBaked.ts` byte for byte. Its usage line names the fixture.
- Untracked `.virtual-scene.json` and `.claude/settings.local.json.bak-doctor-2026-11-23` (checked first: MCP server names and one permission, no secret). `.gitignore` gained `.virtual-scene.json` and `.claude/settings.local*`, outside the Lens Studio managed blocks.
- New `README.md`.

**How it was verified.**
- Core tests 780 passed, 0 failed (2 failed before the re-bake: stale hash). Edge tests 113 passed, 0 failed.
- Recompile succeeded; runtime log 0 errors, all 16 scenarios register. Project closed and reopened (`setEmptyProject` + `openProject`), recompiled and refreshed: 0 errors. Warnings: known ones (network auth, UIKit `capitilizationOverride` ×2, depth format), the engine `SceneMaterialBatcher` line, and `Failed to download the dependency "3WQp6wrODYRldEAO2qD2r2"`, which the log shows since the project was opened on Dec 2 (72 times), so not caused by this change.
- LEAF, Lens Studio in front: `sky-view` (Evening Outdoor, reset pose) PASSED first call. Evening Room at (2, −104, −215), pitch −12°: `opening-plays`, `celebration-conflict-respace`, `fix-all` prompts 1 and 2, `logos` PASSED. `fix-all` prompt 3 FAILED once on a timing assert (start frame 56.7 ms, limit 50 ms; 55.8 ms in the swell start listener) when sent in a batch with the other runs; rerun alone it PASSED (start frame 8.3 ms).
- Secret scan of the working tree, all 29 commits and the local LFS object: no API key, JWT, service key, Gemini key, private key or password. Hits are only the publishable key in `SupabaseProject skycue.supabaseProject` (allowed), a dummy `gemini-secret-key` in `edge-tests.ts`, and a sentence in `PROTOTYPE_REPORT.md`. `.mcp.json`, `.cursor/`, `.codex/`, `.vscode/` were never tracked and are ignored.
- Saved with `save-project-safe`: 0 AiPreviewAgent objects, no `LEAF Plugin Bridge`, `_DevTest LeafIndex` disabled. Preview 1 on Evening Room at (2, −104, −215), pitch −12°.

**UI items.**
- Rejected-tile reason: skipped. 15 of 19 reasons are wider than the tile's 9.25 cm (8.2 to 13.8 cm at the 0.68° label size), and a second line under the badge needs about 5 cm of the 4.8 cm tile, so it needs a layout or copy decision, not a small fix.
- Leader line: no change. Zoomed into `u1-issue.png` and `u2-issue.png`, it ends at the card's left edge on the headline row, as the code intends; in `u2-issue.png` it is nearly in line with the card's left border, which reads as one line down to the bottom-left corner.

**Open issues.**
- Privacy before going public: commit author emails are a personal address; `.clad/steps/init.json` holds an absolute local path.
- `.gitattributes` puts `Assets/**` and `Packages/**` in LFS, but only `show_swell_short.wav` is an LFS object today; the next commit of `Scene.scene` and other changed assets will go to LFS.
- Logic proven: removals, tests, LEAF runs. Feel unproven: unchanged by this session.

**Next step.** Haval reviews the diff and the README, decides on the rejected-tile copy and the privacy items, and commits the branch.

**Learned.** A LEAF timing assert can fail when scenarios are sent back to back; run them one per call before reading a failure as a regression.
