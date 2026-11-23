# SKYCUE project rules

Maintained by Haval. Imported into CLAUDE.md. Edit only when Haval asks.

## Context
- SKYCUE is an entry for Devpost "Learn AR with SPECS" Round 2 (deadline Dec 7, 2026, 5:00 PM EST). It must be built through CLAD and the Lens Studio MCP and must run consistently in the Lens Studio preview. Reviewers judge from the preview recording, the repo and the description only.
- Design source of truth: devpost/design-brief.md, written by Haval through the plan-lens skill. Never edit anything in devpost/ unless Haval explicitly asks. Until the brief exists, only throwaway prototypes are allowed, under Assets/_Prototype/.

## Verified environment
- Lens Studio 5.25.0, target platform SPECS, ls-clad 1.1.0.
- Packages, one copy each: UIKit 4.0.1, InteractionKit 4.0.0, Motion, Icons, Utilities, SnapDecorators, SupabaseClient 4.0.0.
- Snap Cloud project "skycue" is wired into SupabaseClient > SnapCloudRequirements. Snapchat sign-in (signInWithIdToken, provider 'snapchat') works in the preview.

## Session workflow
- Start: confirm the lens-studio MCP is connected and SKYCUE is the open project. If it is not, stop and tell Haval. Never hand-edit .scene, .meta or .lspkg files on disk.
- Read docs/BUILD_LOG.md first to resume from the last session.
- Use the CLAD skill that owns each area (for example specs-prototype-builder, specs-build-experience, specs-snap-cloud, vfx-graph, shader-graph, specs-audio, specs-leaf-*). Check the skill or the docs before using an unfamiliar API instead of guessing.
- Work in small, reviewable steps: basic flow first, detail later. Ask before adding scope that is not in the brief.
- After every change: recompile, read the logger, report the error and warning counts, and save the project.
- End: append a short entry to docs/BUILD_LOG.md: date, goal, agents and skills used, what changed, how it was verified, open issues, next step, and one line on what we learned.

## Verification and honesty
- Never claim something works without evidence: logger output, LEAF results or runtime state you actually read.
- Write and run LEAF scenarios for every done criterion in the brief and report pass/fail honestly, including criteria with no test.
- Label results "logic proven" (shown by tests or preview) or "feel unproven" (needs real SPECS hardware).

## Design for glasses
- Main content 0.6 to 1.6 m away, slightly below eye level, inside the narrow view (about 32 deg wide by 37 deg tall).
- Standard interactions only: pinch, grab, drag, throw, buttons and sliders, with big targets that highlight on hover. No two-hand or custom gestures. Any voice action must also have a button.
- Show information when it is needed, on the thing it is about, then let it recede. Use a sound or a small arrow for anything out of view.
- Additive display: never rely on black or dark content to be seen.
- Pause playback when the System Menu opens and reduce heavy VFX when the device throttles power. Measure with the CLAD perf skills before optimizing.

## Security and Snap Cloud
- No secrets in the Lens or the repo. Third-party API keys live only in Snap Cloud Edge Function secrets, which Haval sets himself in the dashboard. Never ask him to paste a key into chat or a file. Never print tokens.
- Only the publishable key may appear in assets.
- Every table gets RLS and explicit grants (automatic exposure is off, automatic RLS is on). Keep every schema change as a documented migration.
- Do not enable Anonymous sign-in.
- Every AI or network call needs a hard-coded fallback so the demo never depends on it.

## Hard rules
- Never use the Asset Library Update or Import buttons for InteractionKit, UIKit or SyncKit. Use /update-lens-packages or /ensure-package-installed. An Asset Library update once renamed UIKit.lspkg to SpectaclesUIKit.lspkg and broke 148 imports.
- No paywalls and no Commerce Kit: the hackathon requires free, unrestricted access during judging.
- No third-party trademarks and no copyrighted music in any asset or demo content.
- Dev-only objects live under Assets/_DevTests/ and stay disabled.
- Do not use PreviewInteractTool: it installs packages and scene objects on its own. Automate pinches with LEAF interactors.
- AiPreviewAgentInspect.lspkg may stay for screenshots and scene checks during prototyping. Before saving at the end of every phase, remove any AiPreviewAgent handler objects from the scene. Remove the package before the final build.
- Do not edit Lens Studio managed blocks in .gitignore, AGENTS.md or CLAUDE.md.
- Do not delete files or remove packages without asking.
- All code, comments, logs and docs in English.
- Do not run git commit or git push unless asked.
