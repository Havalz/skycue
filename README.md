# SKYCUE

SKYCUE is a SPECS Lens for drone show designers. It plays a 300-drone show over a miniature venue on the table, pauses at any safety problem with a red ring at the exact spot, and fixes it with one pinch. The AI proposes a choreography from a fixed vocabulary; deterministic code compiles the flight paths and checks safety. Sky view then shows the same show at real scale above the skyline, as the audience would see it.

Built for the Devpost "Learn AR with SPECS" challenge. The design, its reasons and the done criteria are in [devpost/design-brief.md](devpost/design-brief.md). The exact numbers are in [docs/PROTOTYPE_SPEC.md](docs/PROTOTYPE_SPEC.md).

SKYCUE runs in the Lens Studio preview. How it feels on SPECS hardware is not proven yet (see "Risks and open questions" in the brief).

## Open the project

1. Install [Git LFS](https://git-lfs.com) before you clone (`git lfs install`). Some files under `Assets/` are stored in LFS.
2. Open `SKYCUE.esproj` in **Lens Studio 5.25** (5.25.0). The target platform is SPECS.
3. The packages are in `Packages/`: UIKit 4.0.1, InteractionKit 4.0.0, Motion, Icons, Utilities, SnapDecorators, SupabaseClient 4.0.0 and Leaf (tests). Do not update them through the Asset Library.

## Preview settings

The start pose and the preview scene are editor settings. They are not stored in the repo, so set them before you watch or test. The stage is placed from the camera when the Lens resets, so set the camera first, then reset the preview.

**Table view (main flow)**

- Preview: device **SPECS 27**, input **Interactive**, scene **Evening Room**.
- Preview camera position **(2, −104, −215)** cm, rotation **(−12°, 0, 0)**, so the gaze is 12° down.
- Reset the preview. The miniature venue lands on the coffee table, with the console below it.

**Sky view**

- Switch the Interactive scene to **Evening Outdoor** and reset the Preview camera to its default pose.
- Reset the preview, then pinch **Sky**. The eyebrow reads `Sky view · 175 m away`. Pinch **Sky** again to return to the table.

## What needs Snap Cloud

Snap Cloud is not needed for the core flow. The Opening and Celebration shows, the safety checks, the fixes (Respace, Slow down, Fix all) and Sky view all run offline.

These features need Snap Cloud:

- **Compose with AI** (Sample or Your idea). The Lens calls the `choreograph` Edge Function (`supabase/functions/choreograph/`), which calls Gemini. The Gemini key lives only in the Edge Function secrets, never in the Lens or this repo. If the function or the network is unavailable, the eyebrow reads `AI unavailable · playing Opening` and the Opening show plays.
- **Logos from the bucket** (Compose → Logos). The Lens reads SVG logos from a private Snap Cloud Storage bucket. This needs Snapchat sign-in in the preview. Without it, the card reads `Logos unavailable · the show plays on`. The bucket is set up by `supabase/migrations/20261204180000_logos_bucket.sql`.

The Lens uses only the Snap Cloud publishable key, set in `SupabaseClient > SnapCloudRequirements`. To use your own Snap Cloud project, see [docs/prototype/P4_DEPLOY.md](docs/prototype/P4_DEPLOY.md) and [docs/prototype/LOGOS_SETUP.md](docs/prototype/LOGOS_SETUP.md).

## Tests

- Logic tests (Node 22): `npx tsx tools/core-tests.ts` and `npx tsx tools/edge-tests.ts`.
- Preview tests: LEAF scenarios in `Assets/_DevTests/Leaf/`, run from the LEAF panel in Lens Studio. The brief's "Done criteria" lists which scenario covers which criterion, and which criteria have no test.
- `tools/bake-presets.ts` and `tools/bake-site-mask.py` rebuild the baked data in `Assets/_Prototype/Scripts/Core/`. The site mask input is `tools/fixtures/site-mask-objmask.npy`.

The build history is in [docs/BUILD_LOG.md](docs/BUILD_LOG.md).
