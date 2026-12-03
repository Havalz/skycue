# Sky view: survey and plan (S0)

Survey only, 2026-12-04, branch `sky-view`. No product code, scene or asset was changed. All measurements were taken in Preview 1 on the **Evening Outdoor** interactive scene (SPECS 27 stereo preview), then Preview 1 went back to Evening Room and the start pose.

Labels: **logic proven** = measured in the preview or computed from those measurements. **feel unproven** = needs real SPECS hardware.

## Summary of recommended values

| Value | Recommendation | Status |
|---|---|---|
| Show direction | Yaw **−0.3°** (straight down the street, centered on the gap at the end of it). In world terms this is the reset camera's −Z, turned 0.3° left. | logic proven |
| Audience distance | **230 m** horizontal distance from the eye to the image plane. The request said about 185 m; at 185 m the 80 m width hits buildings. See section 4. | logic proven |
| Skyline reveal | **10.0°** above the eye horizon for this site and direction. | logic proven |
| Formation elevation | Keep the 60 m center: **14.2°**, which is 0.8° under the target. Optional sky-view-only lift to a 71 m center: **16.8°** (open question 2). | logic proven |
| Recording gaze | Yaw −2.5°, pitch +16.8°. The recording must be cropped to the 32.3° display area (section 7). | logic proven |
| Camera far clip | Raise from 10000 cm to **50000 cm** (500 m). | logic proven (math); feel unproven |
| Drone dot | 0.15° = **0.60 m** at 230 m (0.48 m at 185 m). | logic proven |

## 1. Camera

| Measure | Value | How |
|---|---|---|
| Default preview camera (reset) | Position (0, 0, 0) cm, rotation (0, 0, 0), looking along world −Z down the pedestrian street toward the arch | `MovePreviewCamera` reset + getPose |
| Eye height above the street | **173.3 cm** (ground at world y ≈ −173.3 cm) | Least-squares fit of 7 paving-line observations across 3 camera poses (start; +100 cm in X; −50 cm in Y), all looking yaw 90° pitch −30°; rms 1.0 px. Line distances 236, 335 and 543 cm. |
| Street axis | World **Z**, within 0.1° (paving-line slopes 0.000 and 0.0014; offsets 0.0° and 0.08°). The arch is centered at yaw **−0.06°**. | Paving lines in the calibrated frames |
| Lateral position | About 6.7 m left of the right-hand curb, on the pedestrian street | Same fit |

Conventions used in this document: yaw is positive to the right (the preview reports it as rotation.y = −yaw). Elevation and pitch are positive up. Azimuth 0 = world −Z.

**Panel calibration:**
- Panel 2062 × 1888 px, focal length **2854.5 px** on both axes, principal point (1030, 943). The fit used rotation pairs, ORB features and homographies.
- The panel shows **39.7° × 36.6°**. The vertical matches the device's 36.6°. The device's **32.3°** horizontal view is the central ±826.6 px (x ≈ 204 to 1857). The panel draws the outside bands lighter.

## 2. Panorama

24 frames, every 45° of yaw at pitch 0°, +15° and +30°. They are downscaled to 1024 px wide; the originals (2062 × 1888) are in the session scratchpad.

- `docs/prototype/s0-pano-y{000,045,090,135,180,225,270,315}-p{00,15,30}.png` (y045 = 45° to the right)
- Contact sheet (brightened ×1.6): `docs/prototype/s0-pano-contact.png`
- Full 360° equirectangular stitch, elevation −18° to 48°: `docs/prototype/s0-equirect.png`

Method:
- Yaw 0 to 90 were taken with reset + rotate; yaw 135 and up with reset + `lookAt`. The rotate method flips the camera to straight up after an euler x of 180, so the first yaw-135 pitch frames were invalid and were redone.
- `lookAt` was checked against `rotate` at yaw 45 / pitch 15: 0.0° difference. Yaw 135 from pitch 0 to 15 measured +15.15° with 0.08° yaw drift.

What surrounds the camera:
- Forward (yaw −10° to +10°): an open street end with a low lit facade, distant buildings at about 8° elevation, and the arch top at about 5°.
- Sides (±60° to ±150°): tall buildings close by.
- Behind (±165° to 180°): trees at 10° to 15°, palms and a long street.

## 3. Open sky: skyline elevation, forward 120°

Method:
- An in-display-only stitch at 10 px per degree, for yaw −65° to +65° and elevation −5° to 63°, built from 13 calibrated frames.
- Sky and non-sky were classified per row. The reference is the median sky color; a pixel is non-sky at a distance of 9 or more.
- A 5 × 5 opening removes wires. A 2° horizontal opening separates palm trunks from solid masses.
- **Solid** = buildings, the arch, tree canopies. **Incl. palms** also counts thin palm crowns.
- Overlay: `docs/prototype/s0-skyline-overlay.png` (red = solid, green = palms, yellow line = solid skyline).

| Yaw (°) | Solid skyline at yaw (°) | Max solid within ±2.5° (°) | Max incl. palms within ±2.5° (°) | What it is |
|---:|---:|---:|---:|---|
| −60 | 26.5 | 26.9 | 27.0 | left buildings |
| −55 | 25.2 | 25.9 | 25.9 | left buildings |
| −50 | 23.8 | 24.5 | 24.5 | left buildings |
| −45 | 22.1 | 23.0 | 23.0 | left buildings |
| −40 | 20.3 | 21.2 | 52.8 | big near palm (left) |
| −35 | 18.7 | 19.3 | 55.5 | big near palm (left) |
| −30 | 17.9 | 18.2 | 55.2 | big near palm (left) |
| −25 | 18.6 | 19.0 | 54.4 | left building, near palm |
| −20 | 19.3 | 19.3 | 19.3 | left building (fluted facade) |
| −15 | 17.5 | 17.8 | 23.1 | left building, small palm |
| −10 | 8.0 | 17.2 | 25.8 | gap edge; small palm at −12 |
| −5 | 8.1 | 8.4 | 16.0 | end of street; small palm at −7 |
| 0 | 8.3 | 8.3 | 8.3 | end of street (arch top about 5°) |
| +5 | 8.3 | 9.0 | 16.1 | end of street; small palm at +7 |
| +10 | 9.3 | 22.9 | 23.5 | gap edge; brick tower starts at +10.3 |
| +15 | 22.9 | 22.9 | 25.0 | brick tower, palm crown on top |
| +20 | 18.2 | 21.2 | 21.2 | brick building |
| +25 | 17.5 | 17.9 | 17.9 | brick building |
| +30 | 13.6 | 14.5 | 47.4 | big near palm (right) |
| +35 | 15.5 | 16.3 | 49.7 | big near palm (right) |
| +40 | 17.2 | 18.0 | 50.5 | big near palm (right) |
| +45 | 19.1 | 19.8 | 49.4 | right buildings |
| +50 | 20.6 | 21.2 | 21.2 | right buildings |
| +55 | 21.9 | 22.5 | 22.5 | right buildings |
| +60 | 28.4 | 28.9 | 29.0 | right buildings |

Key finding:
- The only open-sky window in the forward 120° is the **gap at the end of the street, azimuth −10.7° to +10.1°**. The solid skyline there is 8.0° to 9.4°.
- Everywhere else the solid skyline is at least 13.6°, and the big near palms reach 47° to 55°.
- Inside the gap, three small distant palms rise to 14° to 16° (azimuth −7, +7) and 23° to 26° (azimuth −12, just outside the gap).
- The coverage ceiling (above which no building appears in the display) is 46.8° at ±60°.

Measurement uncertainty: about ±0.2° (stitch resolution 0.1°, calibration rms about 1 px = 0.02°, classification edges).

Rough distances from parallax (camera moved 3 m right, SIFT matches, few features in the dark frames, order of magnitude only):
- buildings at the end of the street: median 38 to 64 m (p90 about 100 m);
- arch region: 38 to 70 m;
- brick tower: about 60 m;
- left buildings: about 50 m.

So every skyline object is far closer than the image plane: the formation is always "behind" the buildings.

## 4. Recommended direction, distance and elevation (with the math)

Inputs:
- Eye height h = 1.733 m.
- Formation box 80 m wide and 20 to 100 m altitude, centered at 60 m (spec section 4).
- Device view 32.3° × 36.6°. Target look-up 15° to 22°.

For a box on a vertical image plane at horizontal distance D, facing the eye:
- half-width angle α = atan(40 / D)
- elevation of altitude z: e(z) = atan((z − h) / D), measured at the center column; edge columns use √(D² + 40²) and come out slightly lower.

**Constraints:**

1. **Fits the view horizontally:** 2α ≤ 32.3° → D ≥ 40 / tan 16.15° = **138 m**.
2. **Fits the view vertically:** e(100) − e(20) ≤ 36.6° holds for every D ≥ 138 m (at 138 m: 35.5° − 7.5° = 28.0°).
3. **Comfortable look-up at the 60 m center:** 15° ≤ atan(58.27 / D) ≤ 22° → 58.27 / tan 22° = **144 m** ≤ D ≤ 58.27 / tan 15° = **217 m**.
4. **Whole width inside open sky:** the only gap is azimuth −10.7° to +10.1°, centered at −0.3°.
   - With the direction at −0.3°, the gap allows α ≤ 10.2° → D ≥ 40 / tan 10.2° = **223 m**.
   - With 0.5° margin on both sides, α ≤ 9.9° → D ≥ **230 m**.

Constraints 3 and 4 conflict: no distance satisfies both. Outside the gap, the skyline under the box edges is 17° to 23°. Without occlusion, a single reveal angle must then be at least that high, which hides most of the show.

**Candidate distances**, direction −0.3°, solid skyline + 0.5° margin. "Lowest clear altitude" is the lowest altitude above the skyline across the whole 80 m width. "Reveal" is the single angle that hides everything below it.

| D (m) | Box azimuth (°) | e(20) | e(60) | e(100) | Lowest clear altitude | Reveal | Visible share of 20 to 100 m |
|---:|---|---:|---:|---:|---:|---:|---:|
| 185 | −12.5 to +11.9 | 5.6° | 17.5° | 28.0° | 83.8 m | 23.9° | 20 % (84 to 100 m only) |
| 200 | −11.6 to +11.0 | 5.2° | 16.2° | 26.2° | 81.0 m | 21.6° | 24 % |
| 215 | −10.8 to +10.2 | 4.9° | 15.2° | 24.6° | 81.1 m | 20.3° | 24 % |
| 223 | −10.5 to +9.9 | 4.7° | 14.6° | 23.8° | 41.1 m | 10.0° | 74 % |
| **230** | **−10.2 to +9.6** | **4.5°** | **14.2°** | **23.1°** | **42.3 m** | **10.0°** | **72 % (42 to 100 m)** |
| 240 | −9.8 to +9.2 | 4.4° | 13.7° | 22.3° | 44.0 m | 10.0° | 70 % |

(With a per-column reveal instead of a single angle, about 79 % of the box is above the skyline at every distance from 185 to 230 m. A single angle is what the feature asks for.)

**Recommendation: direction yaw −0.3°, D = 230 m, reveal 10.0°.**
- The full 80 m width sits inside the gap with 0.5° to spare on each side: box −10.17° to +9.57°, gap −10.7° to +10.1°.
- The box is 19.7° × 18.6°, well inside the 32.3° × 36.6° view.
- Drones are visible above 42.3 m at the center and 42.9 m at the edges, from 10.0° to 23.1° elevation. The visible band is centered at **16.6°**, inside the 15° to 22° target.
- The 60 m formation center sits at **14.2°**, 0.8° under the target.
  - A formation of height H centered at 60 m is fully visible if H ≤ 2 × (60 − 42.3) = **35.4 m** (for example HELLO text).
  - Taller shapes lose their base below 42 m (for example a 50 m sun loses its bottom 7.7 m).
- Optional (open question 2): a sky-view-only lift of the formation center to **71 m** (the middle of 42.3 to 100 m) puts it at e = atan(69.27 / 230) = **16.8°**, in the target, and keeps shapes up to 57.7 m tall fully visible.
  - Shapes taller than 58 m would need the 100 m cap to bind, so the lift would be min(11 m, 100 m − top).
- Overlay with both options and the measured skyline: `docs/prototype/s0-sky-framing-overlay.png`.
  - Cyan = 230 m; the fill is the visible band.
  - Orange = 185 m, whose edges overlap the brick tower and the fluted left building.

**Alternatives if 185 m must stay:**
- (a) Cap the sky-view width at 2 × 185 × tan 9.9° = **64.6 m**.
- (b) Accept a 23.9° reveal (only 84 to 100 m visible).
- (c) Use a per-azimuth reveal profile instead of one angle.

**Drone dot and spacing at 230 m:**
- 0.15° = 0.60 m.
- The 1.5 m minimum separation subtends 0.374°, and 2 m spacing subtends 0.498°. Neighbors keep a visible gap of at least 0.22° between dots.
- At 185 m: 0.48 m dot, 0.465° separation.
- In the panel, 0.15° ≈ 7.5 px.

## 5. Rendering limits

- **Current camera** ("Camera Object"): perspective, fov 63.54 (device overrides FOV and aspect; deviceProperty All), near **1 cm**, far **10000 cm (100 m)**, depth mode **Regular** (Logarithmic is available).
- **Must the far clip grow? Yes.**
  - The farthest content at D = 230 m: the image-plane edge at √(230² + 40²) = 233 m, plus the reserve layer 10 m behind, ≈ **243 m**, plus the geofence margin.
  - A 100 m far plane would clip the whole sky show.
  - Recommend **50000 cm (500 m)**, about 2× margin. Change it only when sky view is built, not in this survey.
- **Depth precision:**
  - The preview log says "Depth format Depth24UnormStencil8 is not renderable; using Depth32FloatStencil8."
  - For a 24-bit Regular buffer with near 1 cm: Δz ≈ z² / (near × 2²⁴) ≈ **20 cm at 185 m**, **32 cm at 230 m**, 65 cm at 330 m. Near content is unaffected (≈ 0.0006 cm at 1 m).
  - The DroneGlow material is additive with no depth write, so drones cannot z-fight each other.
  - If any depth-tested far content is added later, switch the camera to Logarithmic depth or raise near (for example to 5 cm). The docs list Logarithmic mode as the higher-precision option for far objects.
- **Spectacles documentation** (Lens Studio knowledge base, queried this session):
  - No explicit render-distance or far-plane limit for Spectacles was found.
  - The docs state a focus plane at 1 m, full stereo overlap from 1.1 m, a far-field comfort band of 60 to 160 cm for UI, and "Consistent depth cues: avoid high render order for far virtual objects".
  - At 230 m the stereo disparity is about 0.016° (63 mm IPD), so drones read as at infinity, like real sky objects.
  - Feel unproven: whether 0.6 m dots at 230 m read well against a real sky needs hardware.

## 6. Occlusion

**Confirmed: the preview environment does not hide lens content behind its buildings** (logic proven).

- Test 1, `docs/prototype/s0-occlusion-test.png`:
  - Camera at (1800, 0, −7900) cm, about 80 m down the street behind the end-of-street buildings, looking back at StageRoot (27.2, −40.0, −101.4) cm.
  - The building face (rendered magenta from behind) fills the image center, yet the venue draws on top of it as a small pale mark exactly at the image center: observed about 9 × 3 px; predicted width 14.3 px for a 40 cm venue at 80 m.
- Test 2: camera 30 m to the left, inside the left-hand building mass, looking at StageRoot. The venue mark again draws over the building at the image center.
- P5 already noted the same for Evening Room.

Consequence: drones below the skyline would draw **in front of** the buildings in the preview, and on device too, unless depth occlusion is built. The skyline reveal is the only thing that keeps the show "in the sky", which is why the whole formation width must sit inside the gap (section 4).

## 7. Brand risk

Signs, logos and readable or lettering-like text seen in the survey (azimuth / elevation approximate):

| Azimuth | Elevation | Item | Evidence |
|---:|---:|---|---|
| ≈ −70° | low | Dark lettering sign on a building | `s0-equirect.png`; edge of `s0-pano-y270-p00.png` |
| ≈ −26° | ≈ 5° | Sign with a triangle "A" logo above a door | `s0-equirect.png`; right edge of `s0-pano-y315-p00.png` |
| −23.4° to −21.7° | 12° to 14° | Orange neon lettering on the kiosk roof | `s0-brand-neon-left.png` |
| ≈ −5° | 3° to 8° | Colorful lit facade at the end of the street: gradient only, no text found at full resolution | `s0-sky-framing-display-crop.png` |
| +16.3° to +18.2° | 3° to 4.5° | Orange neon lettering above an awning (right) | `s0-brand-neon-right.png` |
| ≈ +25° to +31° | low | Lettering sign on the white building | `s0-pano-y045-p00.png`, `-p15.png` |
| ≈ +65° | low | Circle logo on a dark panel | `s0-equirect.png` (between the y045 and y090 frames) |
| ≈ +88° | low | Blue lettering sign | `s0-pano-y090-p00.png`, `-p15.png` |

**Recommended framing** (gaze yaw −2.5°, pitch +16.8°): `docs/prototype/s0-sky-framing.png` (full panel, brightened ×1.8) and `docs/prototype/s0-sky-framing-display-crop.png` (the 32.3° display area only).

- **The display area contains no sign, logo or readable text** (checked with 2× crops: end of street, under the arch, both lower corners).
- **The full panel is not clean.** The right outside band shows part of the right neon lettering, and the left band shows a 1 to 2 px stroke of the left neon.
  - At gaze yaw −0.3° the right neon is in the band; at −3.5° the left neon letters are in the band. Both frames were captured and checked.
  - The two neon signs are only 38.0° apart and the panel is 39.7° wide, so **no gaze yaw at this pitch removes both from the full panel**.
  - Any gaze yaw from −5.0° to 0.0° keeps both out of the 32.3° display area. −2.5° gives the largest margin (2.6° right, 3.1° left).
- So the recording must be **cropped to the display area** (x 204 to 1857 of a 2062 px panel), or framed some other way (open question 4).

## 8. Device note: setting the skyline reveal on a real site (not built)

Recommended: a **manual "Set skyline" step**, stored per site.
1. When Sky view starts, the console shows a thin horizontal cue line at the center of the view and the text "Look at the rooftops and pinch Set".
2. The reveal angle = the head pitch above the gravity horizon at the pinch, plus 0.5° margin. DeviceTracking World is gravity-aligned.
3. A slider (±3° in 0.1° steps) fine-tunes it while a faint line shows where drones start. This also covers the "every voice action needs a button" rule.
4. Store {site name, show heading, reveal angle} locally, optionally in a Snap Cloud table with RLS and a migration.
   - The show heading is the user's facing when they press Sky.
   - Optionally use the north-aligned heading from the Location API (`onNorthAlignedOrientationUpdate`; heading calibration can take a moment), so a stored site restores its direction.

Why not automatic:
- World Query hit tests run on depth at about 5 Hz, and the docs give no long range; rooftops at 40 to 100 m are unlikely to be in range.
- The Depth module is experimental and needs camera access, which disables open internet. That would break Snap Cloud and AI.
- Sky segmentation is documented for phone segmentation textures; Spectacles support was not confirmed.

A per-azimuth profile (3 pinches: left, center, right) would handle streets like this one, where the skyline jumps from 9° to 23° at the gap edges. It is out of scope unless Haval wants it.

## Risks

1. **The request's 185 m does not work here** with an 80 m width and a single reveal angle. The recommended 230 m moves the 60 m center 0.8° under the comfort target.
2. **Tight gap margins:** 0.5° per side at 230 m. A wider formation, a different eye position, or a yaw error over 0.5° puts drones over the brick tower (+10.3°) or the fluted building (−10.7°).
3. **Small palms inside the gap** reach 14° to 16° at azimuth ±7. Drones above 10° will draw over those crowns, since there is no occlusion (visible in the overlay). They are thin and dark, so on an additive display this is likely minor; feel unproven.
4. **Tall formations lose their base** below 42 m (anything over 35 m tall at the 60 m center).
5. **Scene conflict:** sky view in the preview needs Evening Outdoor. Spec section 4 says Preview 1 and the headless preview run Evening Room with the start pose (0, −104, −184). In Evening Outdoor the eye is at (0, 0, 0), 173 cm above the street, and the table is not there: the stage would float about 1.33 m above the street.
6. **Brand text in the panel's outside bands** unless the recording is cropped.
7. **The far clip must grow** (100 m to 500 m). This is a camera change that the console and venue must be rechecked against (logic only, low risk).
8. **Measurements are preview-specific** (eye height 173 cm, this street). A real site needs its own reveal and direction (section 8).
9. **Parallax distances are rough** (3 m baseline, dark frames). They are used only to show that buildings are closer than the image plane.

## Open questions for Haval

1. **Distance:** accept 230 m instead of about 185 m? If 185 m must stay, choose: cap the sky-view width at 64.6 m, accept a 23.9° reveal (only 84 to 100 m visible), or use a per-azimuth reveal profile.
2. **Formation elevation:** keep the 60 m center (14.2°; shapes over 35 m tall lose their base), or add a sky-view-only lift to a 71 m center (16.8°; shapes up to 58 m tall fully visible)?
3. **Scene for the sky part of the video:** record the whole demo in Evening Outdoor (table floating about 1.33 m above the street), or switch from Evening Room to Evening Outdoor for the sky part? This needs an exception to spec section 4 either way.
4. **Recording crop:** crop the preview recording to the 32.3° display area (removes both neon signs), or something else?
5. **Palm crowns in the gap:** accept drones drawn over two small palm crowns, or use a per-azimuth reveal?
6. **Reveal on device:** single angle with "Set skyline" pinch + slider (recommended), or a 3-point profile? Store it locally or in Snap Cloud?
7. **Far clip:** 50000 cm always, or only while Sky view is on?
8. **Direction on device:** the user's facing when Sky is pressed (recommended), or a stored north-aligned heading per site?

## Files

- In `docs/prototype/`:
  - panorama frames `s0-pano-*.png` and contact sheet `s0-pano-contact.png`;
  - `s0-equirect.png`, `s0-skyline-overlay.png`;
  - framing images `s0-sky-framing.png`, `s0-sky-framing-display-crop.png` and `s0-sky-framing-overlay.png`;
  - occlusion test `s0-occlusion-test.png`;
  - sign crops `s0-brand-neon-left.png` and `s0-brand-neon-right.png`.
- Analysis scripts (Python, numpy and OpenCV; not part of the repo) were in the session scratchpad: `calib.py`, `stitch.py`, `skyline2.py`, `geom.py`, `parallax.py`, `overlay.py`.
