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
