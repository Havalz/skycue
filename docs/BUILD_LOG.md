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
