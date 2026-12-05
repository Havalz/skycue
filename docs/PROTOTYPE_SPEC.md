# SKYCUE prototype spec (v1)

Status: approved by Haval for prototyping, Nov 23, 2026. Last updated after the P4 review decisions, Dec 3, 2026 (sections 3, 5, 6, 10: "Fixed" only with zero issues and the Partly fixed card, Respace for a move turning drones off, play while checking; then sections 5, 6, 8, 10: the frame rule for our chunks and engine pauses, a single fix keeps fixing what it causes, the fallback thinking level; then before P5, Dec 3, 2026, sections 3, 4, 5, 9 and 10: the two-frame show load, Evening Room in Preview 1, card numbers that never round to the limit, the third AI fixture; then after P5, Dec 3, 2026, sections 3, 4, 5 and 9: a shorter mono swell, a moving-average chunk planner, the card number rule for every number in the UI, the venue on the Evening Room coffee table; then after the P5 review, Dec 3, 2026, sections 3, 5, 8, 9, 10 and 12: takeoff and landing play at 4x, and a typed prompt, "Your idea", through the system keyboard; then after P5t, Dec 3, 2026, sections 3, 5, 8 and 10: the frame rule recorded as final, and the typing counter with the "Trimmed to 280 characters" notice; then P6, Dec 3, 2026, sections 3, 5, 7, 8, 9 and 10: the `logo` shape from a swappable SVG, Opening ending with the SKYCUE mark, and the console-reach-ik start pose; then S1, Dec 4, 2026, sections 3, 4, 9, 10 and the new section 13: Sky view, with the Sky button in place of Restart; then L1, Dec 4, 2026, sections 3, 5, 8, 9, 10, 12 and the new section 14: client logos from a private Snap Cloud Storage bucket as the show's finale; then U1 UI polish, Dec 5, 2026, section 3: one panel style, the eyebrow / title / meta type hierarchy, the five-row console, the list-card chooser, the Logos gallery tiles and the safety card layout; presentation only; then U2 polish, Dec 5, 2026, sections 3 and 4: console and cards 16 cm tall, the console centered until a card opens, the padded chooser, preview-first Logos tiles, the `cue` primary buttons, and the venue moved off the record sleeve with a new Preview camera start pose).
Scope: a feasibility prototype. This spec authorizes work in `Assets/_Prototype/`, `Assets/_DevTests/`, `tools/`, `supabase/functions/` and `docs/`. The product brief comes later from plan-lens (`devpost/design-brief.md`) and this spec does not replace it. All project rules in `docs/PROJECT_RULES.md` apply.

---

## 1. What SKYCUE is

A spatial studio for designing drone light shows on SPECS. You describe a show, AI proposes a choreography, deterministic code compiles it into flight paths and checks safety, and the show rises as points of light over a miniature venue on your table. You fix any safety issue with one pinch.

AI proposes, code verifies. The AI never decides positions or safety. It only chooses from a fixed vocabulary of scenes.

### The moment this prototype must prove

> I press Compose. Three hundred points of light lift off a tiny launch pad on my table and become a rising sun, a heart, then the word HELLO. In the next show one formation is too dense: a red ring pulses exactly there and a low tone comes from that spot. I pinch Respace, the ring ripples green, and the show plays on.

---

## 2. Gates (what the prototype must answer)

| Gate | Question | Pass when |
|---|---|---|
| G1 Look | Do 300 glowing drones over a light-only venue look magical in the preview? | Haval approves the screenshots. Nothing relies on dark content. |
| G2 Performance | Can the preview run 300 drones smoothly? | p50 and p95 frame time and script time are reported for N = 150, 300 and 500. N = 300 runs with headroom. If not, fall back to 150 and say so. |
| G3 Motion | Do transitions read as intentional morphs, not chaos? | Haval approves a short capture. Compile time is measured. |
| G4 Safety | Does the checker find real issues, and does the fix clear them? | Celebration shows at least one issue before the fix and zero after it. The Crossfire speed issue is fixed. The numbers are reported. |
| G5 AI | Does the Edge Function return a valid show, with a clean fallback? | Both paths are observed: a valid AI show in under 20 s, and a forced failure that plays Opening. No secret is in the Lens or the repo. |
| G6 Comfort | Does it fit and read well? | From the start pose, the venue, the show volume and the console all fit inside the view. Text is readable. The console is reachable. |

---

## 3. Design language

Principle: **warm light is the show, cool light is the tool.** Drones default to warm white. Interface chrome is cool and quiet. Red appears only for a safety issue.

Presets use warm show colors only (`white`, `warm`, `gold`, `coral`, `rose`), so the showcase itself shows the principle. `sky`, `violet` and `mint` stay available to AI shows. (Changed after P3: a `sky` HELLO read almost like the `cue` leader line.)

The display is additive, so black is transparent. Things recede by lowering intensity or opacity, never by darkening toward black. Never use a dark color to mean "background".

### Color tokens

Define them once in Core (plain hex) and convert them in the Lens theme. Never use an inline color.

| Group | Token | Hex | Use |
|---|---|---|---|
| Chrome | `cue` | #5FE6FF | Primary actions, focus, AI glyph, leader lines. This is the only accent. |
| Chrome | `blueprint` | #9FB4FF | Venue lines, drawn at 35 to 45 % intensity |
| Chrome | `text` | #F5F7FF | Primary text |
| Chrome | `textMuted` | #B7C2E6 | Secondary text. Never dimmer than this. |
| Safety | `safe` | #6BFFB3 | Safe status, resolve ripple |
| Safety | `warn` | #FFC94D | Composing and attention states |
| Safety | `conflict` | #FF6464 | Safety issues only |
| Show | `white` `warm` `gold` `coral` `rose` `violet` `sky` `mint` | #F4F7FF #FFE3B0 #FFC24D #FF7A6B #FF8FD1 #B89BFF #7FD8FF #7DFFC4 | Drone colors that shows can choose. The default is `warm`. |

### Typography
- Font: Rethink Sans (OFL), chosen in P0 because its digits are tabular by default and Lens Text has no `tnum` switch. The license is in `docs/licenses/`.
- Weights: Medium (500) for body and SemiBold (600) for titles. Never use anything below 500, because thin strokes disappear on waveguides.
- Size text by visual angle, not by a fixed distance: labels and numbers at least 0.68 degrees cap height, body 0.74, title 1.15, measured from the start pose. At the console's real distance (about 97 cm) that is about 1.15 cm for labels. Start large. Kiln & Wheel needed a 1.45x size increase after the fact.
- Hierarchy (U1), the same on the console and every card:
  - **Eyebrow**: caps, +12 % tracking, `textMuted`, Medium 500, label size (0.68°). `OPENING · 2 OF 4`, `COMPOSE`, `LOGOS`, `SAFETY`.
  - **Title**: SemiBold 600 at 0.9° cap (heading role, 1.53 cm at 97 cm). The console's scene name in `text`; a card's headline in its state color (`Too dense` in `conflict`, `Fixed` in `safe`, `Partly fixed` in `warn`).
  - **Meta**: `textMuted`, label size, tabular numerals (times, distances, counts).
- Two label lines in one block (a title over a muted line, a badge over a reason) sit 1.02 cm above and 0.64 cm below the block's middle (U2; U1 had 0.9 / 0.76). Lens Text centers the cap height, so these offsets center the glyphs from cap top to the lowest descender (3.21 cm at 0.68°) in the block, and the 1.66 cm pitch keeps descenders clear of the next line. Text is never shrunk to fit: it is cut by measured width with `…`.
- Times and distances use tabular numerals.
- Wordmark "SKYCUE": a Text component with a Custom Material (5.25) giving a soft inner glow, letter spacing +8 %.

### Layout and targets
- **One panel style (U1)** for the console and every card (safety, prompt, chooser, Logos): a fixed UIKit Frame with UIKit's own surface, one corner radius (1 cm, the Frame's setter), 1.2 cm padding, and a 0.05 cm `cue` hairline at 20 % intensity. Set through UIKit's own style and theme APIs; the package is never forked or edited. No dark fills as backgrounds. Spacing on a 0.5 cm grid.
- **Console (U1, U2)**: 24 x 16 cm (content 21.6 x 13.6 cm; 15 cm until U2). The eyebrow row starts at the content's top edge, level with every card's eyebrow; the title follows 0.5 cm under it, and the other rows are 1 cm apart:
  1. Eyebrow: the show in caps with where playback is (`OPENING · 2 OF 4`, `OPENING · 4×` on takeoff and landing, `OPENING` alone before and after). Transient status messages (Sky view, AI result, logo picked) flash here for 3 s in their token, then the eyebrow returns.
  2. Title (the scene name, `Takeoff`, `Landing`, or `Ready` when idle) with the status pill on the right: `Safe · 1.51 m` (`safe`), `3 issues` (`conflict`, issue groups as on Fix all) or `Checking…` (`warn`). The title gets the width the pill leaves and is cut with `…`.
  3. Transport: Play (Capsule, 14.6 x 3 cm, the largest), then Sky and Compose as equal 3 cm round icon buttons.
  4. Scrub: elapsed time left, total right (tabular), the slider between with a 1.5 cm knob and the issue ticks.
  5. Opening / Celebration as a segmented control: two Ghost toggles in a hairline track.
- **Console position (U2)**: centered on the view axis while no card is open. When a card opens (the safety card, the chooser, the Logos card, the prompt or typing card, a message) the console slides 11.75 cm left over 220 ms with smoothstep, so the console and the card are centered as one group, and slides back when the card closes. Only the console's position moves (a transform); the cards are its children and the safety leader line follows. Text is sized for the shifted place, the farther one from the eye, so it keeps at least its visual angle in both. Section 4 fit checks pass at 24 x 16 in both places (FitCheck at the start pose: no venue feature covered, 2.4° below the plaque, fully visible for gaze −44.9° to −17.7°; card far corners at gaze −20° (14.2°, −16.0°) against half-angles 16.0 x 18.5).
- Every card in the slot right of the console is 23 x 16 cm, 0.5 cm from it. Its top and bottom edges align with the console's.
- **Safety card (U1)**: `SAFETY` eyebrow, the headline in the state color, a `textMuted` meta line with the value and limit, and one full-width primary action (Respace, Slow down, Fix all · N) at the bottom. Fixed and Partly fixed have no button.
- **Compose chooser (U1, U2)**: a list card. `COMPOSE` eyebrow, then three equal 20.6 x 3.85 cm rows 0.2 cm apart, filling the card from 0.15 cm under the eyebrow row to its inner bottom edge. Inside a row: 0.5 cm padding, the 1.5 cm icon, 0.5 cm, then the title over the muted line on one text column (17.6 cm), the two lines centered as a block so about 0.32 cm stays between the text and the row border above and below. Rows: **Sample** (the next sample's prompt, cut with `…`), **Your idea** (`Type a prompt`), **Logos** (`Add a client logo finale`). Rows enter 30 ms apart and lift 0.3 cm on hover.
- **Logos gallery (U1, U2)**: `LOGOS` eyebrow, `From Snap Cloud` meta, a Back icon button top left, then a 2 x 2 grid of 10.05 x 4.8 cm tiles that fills the card from the 3 cm header (and 0.5 cm gap) to its inner bottom edge. A tile shows its dot preview as the hero, the top 60 % of the tile (2.88 cm; the dots fit 2.3 cm tall and the tile's 9.25 cm inner width), and the name below it, centered (fitted with `…` to 9.25 cm). The drone count is not on the tile (Haval's U2 decision: keep 2 x 2 and 4 logos; at the fixed label size a count does not fit under a 60 % preview); the status row still shows it on pick. States: loading (dot placeholders in the preview area, pulsing at 0.6 Hz), selected (`cue` border), rejected (a `Rejected` badge in `warn` over a one-line reason in `textMuted`, centered as one block, cut with `…` to 9.25 cm, the full reason on the card after a tap; no preview), empty (`No logos yet` over `Upload SVG files to the logos bucket`) and unavailable. With fewer than 4 logos in the bucket the grid's empty places stay empty.
- Pill labels keep their 0.5 cm inner padding so no glyph touches the border.
- Primary buttons are at least 3 cm tall.
- **Primary buttons (U2)**: Play and the safety card's fix (Respace, Slow down, Fix all · N) are the most prominent controls and never read as disabled. They keep UIKit's Primary variant and set, through UIKit's own APIs only, the button visual's per-state fill and border gradients in `cue` (fill 34 % intensity, 46 % on hover, 22 % pressed; border 90 %, 100 % on hover, 60 % pressed) and the label's text color override in `text` at full intensity (`ElementContent.textColorOverride`). UIKit's own System 3 Primary is a grey #5B615F fill with #CCCCCC text, which read as disabled next to the Secondary buttons. The leading play glyph keeps UIKit's icon tint. The keyboard's Done key is the system keyboard's, not the Lens's, so it is not styled. The fix button is the only button on the card.
- At most 6 interactive targets are visible at once, and each view has one accent.
- Compose opens a small chooser in the prompt card's slot, to the right of the console (decision after the P5 review). Its top line names the next sample (`Next: Wedding`), and under it two 14 x 3 cm buttons in UIKit's System 3.0 Capsule Secondary style: **Use sample** and **Your idea**. While the chooser is open the show pauses and the preset chips recede to 50 % with `inputPaused`, so exactly 6 targets stay live: play, Sky, scrub, Compose (which now closes the chooser) and the two choices. Pressing Compose again closes it and the show plays on if it was playing. A sample therefore takes two presses. While typing, the two choices are gone and 4 targets stay live.
- While an issue card is open, the preset chips and the Compose button recede to 50 % opacity with `inputPaused`, so only play, Sky, scrub and the fix stay live. This keeps the key moment focused and keeps the 6-target rule once Compose arrives in P4.
- Controls use UIKit 4's System 3.0 theme as-is, so they feel native. Brand color appears only in custom elements: icons, status pill, leader lines and the AI glyph.
- UIKit's native hover and pressed gradient (violet to mint) is accepted as part of the native look. It is the only exception to the single-accent rule.

### Motion
- Drone transitions use smoothstep, `3t^2 - 2t^3`. The speed check must use the exact same function. Its peak speed factor is 1.5.
- UI fade 220 ms (U1, was 180) with scale 0.96 to 1.0 and smoothstep, and a 30 ms stagger between list items. A hovered list row or tile lifts 0.3 cm toward the eye over the same fade. Only transform and opacity animate.
- Drone power-on: 300 ms fade.
- Twinkle: plus or minus 8 % brightness at 0.6 to 1.2 Hz, with a random phase per drone. It must stay subtle.
- Conflict ring pulse: 1.2 Hz. Resolve: one green ripple, 600 ms.
- During playback the console dims to 50 % opacity after 4 s without hover, and comes back on hover.

### Sound
All sounds are original and made with the CLAD build-sfx skill. No copyrighted audio, and no music in the prototype.
- Soft UI tick on every press, in low-latency playback mode.
- A gentle swell when a show starts: `show_swell_short.wav`, 1.5 s mono (decision after P5; the 4.2 s stereo swell made the start step 38.8 to 46.0 ms, the short one measures 8.9 to 14.6 ms, so it still plays in the same frame as the playback start).
- Conflict: a low two-note tone, spatialized at the conflict location.
- Resolve: a soft chime.
- At most 6 sources play at once. The device limit is 16.

### Icons
- Media controls (play, pause) use the filled glyphs from Icons.lspkg, because filled media icons are the universal convention. (Restart was a media control until S1; Sky replaced it, and Play at the end of a show restarts it.)
- Informational icons (drone dot, shield, sparkle for AI, and since S1 the dome on Sky, `Icons/icon_sky.svg`, the dome and horizon of the SKYCUE mark without the spark) are original SVGs drawn as 2 px outlines on a 64 px grid, with rounded caps, tinted from tokens. U1 adds `icon_idea.svg` (pencil), `icon_logos.svg` (tile grid) and `icon_back.svg` (chevron) in the same style.
- One size for every icon button (U1): 3 cm round buttons (Sky, Compose, Back) with 1.5 cm icons. Media icons stay filled.

### Copy
English, calm and short.

| State | Text |
|---|---|
| Idle | Eyebrow `OPENING`, title `Ready` (U1: `300 drones` does not fit beside the pill on the 21.6 cm row) |
| Playing | Eyebrow `OPENING · 2 OF 4`, title `Heart` (U1; was `Scene 2 of 4 · Heart` on one row) |
| Takeoff / landing | Eyebrow `OPENING · 4×`, title `Takeoff` / `Landing`, while they play at 4x speed (section 5) |
| Sky view (S1) | On pressing Sky: `Sky view · 230 m away` (the site profile's distance), or `Table view` on the way back, for 3 s; then the scene label returns (section 13) |
| Compose chooser | U1 list card: `COMPOSE`, then rows **Sample** (the next sample's prompt, muted), **Your idea** (`Type a prompt`) and **Logos** (`Add a client logo finale`) |
| Logos card (L1, U1) | `LOGOS` eyebrow and `From Snap Cloud` meta beside **Back**, then up to 4 tiles, newest first, each a dot preview with the file name without `.svg` below it (U2; U1 had `● 106` beside it; a rejected file: the `Rejected` badge over its reason, no dots). While listing the tiles pulse as placeholders; an empty bucket reads `No logos yet`. Names that do not fit the tile's 9.25 cm name line are cut with `…`, never shrunk (section 14). |
| Logo picked (L1) | Status row: `Logo · peaks` (in `warn`) while it compiles, then `Logo · peaks · 106 drones` (in `cue`, the logo scene's lit drones) for 3 s, then the safety verdict. The name is fitted by width to the 19 cm row, about 5 characters (section 14). |
| Logo rejected (L1) | Card: `Logo rejected` then the short reason (`has a transform`, `uses arcs`, `over 64 KB`, ...), for 3 s, then the tiles again. |
| Logos unavailable (L1) | Card: `Logos unavailable` then `the show plays on`; the card closes and the show plays on. |
| Typing | Prompt card: `Your idea` (in `cue`), then `Type your show, then Done` (in `textMuted`) until the first key, then the typed words in quotes, then a counter `214 / 280` (in `textMuted`) on the bottom row, from the moment the keyboard opens. When the text goes over 280 characters, the counter becomes `Trimmed to 280 characters` (in `warn`, two lines) before Done sends it, so nothing is cut silently; back under 280 it counts again. The counter counts the text as cleaned (section 8), the characters that are sent. The card keeps the last 28 characters in view (2 lines), or the last 14 (1 line) above the notice, starting at a word with `…`; over the limit these are the end of the 280 characters that will be sent. |
| Composing | `Composing…`; the prompt card shows the prompt in quotes, at most 74 characters (every sample fits whole). A longer typed prompt shows its start, cut at a word, with `…`; the full text is sent. |
| Checking | Pill `Checking…` (in `warn`, U1: moved from row 1 to the pill), while playback waits for the safety check of the part it reached (section 5) |
| AI success | `Composed by AI · 6.2 s` |
| AI fallback | `AI unavailable · playing Opening` |
| Safe | Pill `Safe · 1.51 m` (U1: the verdict lives in the pill, no row-1 flash); before U1 `Safe · closest pass 2.1 m`; near the limit `Safe · closest pass 1.51 m` (Opening with the logo, 1.5111 m; 1.52 m before P6; see Card numbers below) |
| Density issue | Card: `Too dense` (in `conflict`), then `0.1 m apart · min 1.5 m`, with the button **Respace**. Near the limit: `1.45 m apart · min 1.50 m` (see Card numbers below). |
| Speed issue | Card: `Too fast` (in `conflict`), then `60 m/s · max 5 m/s`, with the button **Slow down** |
| Several issues | When the show has more than one issue group, the card shows the issue that stopped playback and its single button reads **Fix all · N**, where N counts issue groups (issues with one cause and one fix count once, so Celebration's three density issues stay one **Respace**). Still one button. |
| Resolved | The same card turns to `Fixed` (in `safe`), then the result and its cost: `Closest 1.6 m · 69 of 300 lit` after Respace, `Peak 4.8 m/s · show +23 s` after Slow down. After Fix all it states the total cost: `Closest 1.6 m · show +22 s`, or `Show +22 s · 69 of 300 lit` when drones were also turned off. No button. It stays until the next scene begins, or until a scrub or preset change. "Fixed" appears only when the show has zero issues. |
| Partly fixed | When a fix leaves issues, the same card turns to `Partly fixed` (in `warn`), then `N issues left · <worst value>` (for example `2 issues left · 0.2 m apart`; the value follows the card number rule below). No button, no ripple and no chime. The ring moves to the worst issue left (furthest over its limit) and keeps pulsing, with its tone from there. The issues left no longer stop playback, and the ticks stay for them. The card stays until another show loads or Compose is pressed. |

**Card numbers** (decision before P5): a number on a card never rounds to its limit or past it. Distances round down and speeds round up, so a card never reads safer than the show is; this applies to issue values and to the results on the Fixed card (closest pass, peak speed). Within 0.1 of the limit, the value and the limit both show two decimals (`1.45 m apart · min 1.50 m`, `5.04 m/s · max 5.00 m/s`, `Closest 1.58 m`); otherwise one decimal without a trailing `.0` (`60 m/s · max 5 m/s`). A distance below 0.1 m keeps two decimals, at least 0.01. An issue value always stays at least one shown unit on the wrong side of its limit. Rounding ignores float32 noise below a thousandth of a shown unit (Crossfire's 60.0000014 m/s reads `60 m/s`). The safety card is 13.5 cm wide (was 12.5) so `Closest 1.58 m` fits at the label size without shrinking. Decision after P5: the rule applies to every number in the UI, not only to cards. The status row uses it for the closest pass (Opening's 1.5251 m reads `Safe · closest pass 1.52 m`, where it read `1.5 m`), and a bounds excess rounds up like a speed (`2.1 m out` for 2.01 m). Numbers with no safety limit (show time added, AI latency) show one decimal without a trailing `.0` (`Composed by AI · 6 s` for 6.04 s). A core test checks that the console, the safety view, the prompt card and the compose flow write no number into text except through these helpers.

### Interaction rules
- Every press gives a pressed state, a tick sound and a status change within 100 ms. No silent no-ops: in Kiln & Wheel, a control that looked dead was usually a no-op handler.
- While AI is composing, the controls use `Element.inputPaused`, so they stop taking input without looking disabled.
- The scrub slider must show a distinct knob, and the time shows elapsed and total (`0:31 / 1:12`).
- The scrub track shows a thin `conflict` tick at the time of each issue, so issues are visible before playback reaches them. A safe show has no ticks. Ticks are not targets.
- The scrub slider uses `Slider.isDragging`. Dragging pauses playback, and on release playback resumes if it was playing before.
- Handle `onTriggerEndOutside` and `onTriggerCanceled` so every drag ends cleanly.
- Pinch only. No custom or two-hand gestures.
- For automated pinches, use LEAF interactors rather than PreviewInteractTool.

---

## 4. Space and scale

- Lens Studio works in centimeters. Show math works in real meters. Scale is 1:250, so 1 m real is 0.4 cm.
- Preview scene: Evening Room (the tabletop story), in Preview 1 and the hidden headless preview (an editor setting, not stored in the repo; set back to Evening Room before P5 after Preview 1 had drifted to Evening Outdoor). Evening Outdoor stays a candidate for a later "site check" shot only. Exception (S1, section 13): Sky view is tested and recorded in Evening Outdoor, where the miniature floats at the fixed start placement (105 cm ahead, 40 cm below the eye) instead of lying on a table; all table work stays in Evening Room.
- Start gaze: the intended start pose looks down about 12 degrees, the natural way people look at a tabletop model. The layout must tolerate at least plus or minus 5 degrees around that gaze.
- Stage placement in the preview: at start, place `StageRoot` 105 cm ahead along the user's horizontal gaze and 40 cm below eye height, facing the user. In the preview the start pose puts the eye 40 cm above the Evening Room coffee table and 105 cm from its center, so the venue lies on the tabletop (decision after P5; it used to float in front of the sideboard, about 1.8 m from the table). Use this fixed pose because the Evening Room has no queryable depth. On a device, a later build will use World Query to place it on a real table. (Changed after P1: 90 cm gave only a 3.8 degree fit window; 105 cm after P1b gives -6.3 / +6.1 degrees.)
- Venue: 100 x 75 m real, which is 40 x 30 cm.
- Launch pad: a 20 x 15 grid at 3 m spacing, which is 300 drones.
- Image plane: vertical, through the venue center, facing the start viewpoint. Formations are centered at 60 m altitude (changed after P1b so formations stay under the 100 m cap).
- Flight envelope: formations stay at 20 to 100 m altitude in the prototype (capped from 120 m after P1, so the show fits the view). Only takeoff and landing touch the ground. Drones stay within the venue bounds plus 10 m.
- Reserve layer: drones not used by a formation park on a grid 10 m behind the image plane at 40 m altitude, with LEDs off. They still count in every safety check, just like real shows.
- Console: it must never cover the venue, the pad, the stage or the audience arc from the start view. Place the console (about 21 x 10.5 cm after P3) with its top edge 4 cm in front of the venue's near edge and 3 cm below the venue plane, tilted about 28 degrees to face the eye (verified in P1b). It may sit at the bottom of the start view, and it must be fully in view when the user looks a further 8 degrees down. During playback it dims, as in section 3. Pinch at a distance is fine; direct touch is not required. (Changed after P1: the first placement covered 55 % of the venue.)
- Preview camera: before saving at the end of a phase, return the Preview camera to the start pose: from the reset pose, position (2, -104, -215) cm, pitched 12 degrees down (U2; it was (0, -104, -184) from P5 to U1; an editor setting, not stored in the repo). `StageRoot` then sits at (2, -144, -320) cm, on a plain part of the coffee table top (about 105 x 90 cm, top at y about -144 cm), off the colorful record sleeve, which now lies in front of the venue under the console. Set the pose before a LEAF run: the stage is placed from the camera when the Lens resets. The fit numbers do not change, since the placement is relative to the eye. The console, 3 cm below the venue plane, is drawn over the table edge (AR content is not occluded by the room).
- Camera far clip: 50000 cm (500 m) always (S1), so the swarm at 230 m in Sky view is never clipped. Near stays 1 cm; drones are additive with no depth write, so depth precision does not matter for them (S0 survey).
- Fit check: from the start gaze (about 12 degrees down, plus or minus 5), the venue and the show volume (40 cm wide, up to 40 cm high) sit inside the measured view of 32.3 x 36.6 degrees, and the console follows the rule above.

---

## 5. Show model

### ShowSpec v1 (intent, from a preset or from AI)
```json
{
  "version": "skycue.show.v1",
  "title": "Opening",
  "droneCount": 300,
  "scenes": [
    { "shape": "sun", "color": "gold", "sizeM": 50, "holdS": 5, "transitionS": 8, "note": "A warm rise to open the night" },
    { "shape": "text", "text": "HELLO", "color": "warm", "sizeM": 70, "holdS": 6, "transitionS": 5 }
  ]
}
```
- `shape`: `ring`, `sun` (a ring with 12 rays), `heart`, `star` (5-point outline), `starburst` (radial lines), `sphere` (Fibonacci sphere, 3D), `spiral` (helix, 3D), `wave` (sine ribbon), `text` or `logo` (the SKYCUE mark, P6; see SVG shapes below).
- `text`: at most 8 characters from A to Z, 0 to 9, space, `!`, `.` and `-`.
- `color`: a show palette name.
- `sizeM`: 20 to 80. `holdS`: 2 to 10. `transitionS`: 2 to 12. `note`: at most 80 characters.
- `drones`: optional. It forces the active count. By default the count comes from the spacing.
- At most 6 scenes. Takeoff from the pad and landing back on it are added automatically. Their durations are computed by the compiler from the speed limit, `ceil(1.5 * maxDistance / maxSpeed + 0.5)`, so they are always safe; they are not part of the spec. Scene transitions keep their authored duration and are checked.
- Validate and clamp every field. Out-of-vocabulary values map to the closest supported value, and every change is logged.
- `logoId` (L1): optional, on a `logo` scene only. The file name of a client logo from the Logos card (section 14); ignored on other shapes, dropped when empty or over 100 characters (`LOGO_ID_MAX_CHARS`), control characters stripped. Only the Lens sets it: a spec from the AI never carries it (`validateShowSpec(spec, {fromAi: true})` drops it with a log line). A `logoId` that is not loaded draws the SKYCUE mark, with one log line.

### SVG shapes (P6)
- `logo` draws the SKYCUE mark from `Assets/_Prototype/Logo/skycue-mark.svg`, an original single-stroke design (a sky dome over a horizon, with a four-point spark breaking through the horizon gap: the cue). No third-party marks, no font outlines, no copied letters.
- The file is swappable: Haval can replace the design without code changes. It may hold only `<path d="...">` elements with the commands M, L, H, V, C, S, Q, T and Z, absolute or relative; no arcs, no transforms, no other elements. Then run `npx tsx tools/bake-presets.ts` (it regenerates `Core/LogoMark.ts` from the SVG and re-bakes the presets) and `npx tsx tools/core-tests.ts` (it fails if `LogoMark.ts` is stale). No Edge Function redeploy is needed for a new design.
- `Core/SvgPath.ts` (pure TS, no Lens APIs) parses the path data. Any other command is rejected with one clear log line (`[SvgPath] rejected: unsupported command "A" at character 5; supported: M L H V C S Q T Z (absolute and relative). Convert arcs to curves.`), and the bake stops on it. Curves are flattened into 32 steps each, then every subpath is sampled evenly by arc length with the same rule as the other shapes: per subpath `max(1, floor(length / spacing))` steps, open subpaths get both ends, closed ones do not repeat the start, and points closer than `minSeparation` are merged. All subpaths share one scale and one center, so the mark keeps its proportions; the width is `sizeM`.
- Readability (core tests, 300 drones): at 60, 70 and 80 m the mark uses 89, 103 and 118 drones at 2 m spacing, closest pair 1.65 m or more; the dome top and the spark tip sit on the center line, the spark reaches more than 5 m below the horizon, and the horizon has at least 20 dots.

### Compiler (pure TypeScript, deterministic and seeded)
1. **Formation points:** in real meters, sampled evenly by arc length along outlines. The spacing is at least `minSeparation`, unless the scene forces a drone count.
2. **Envelope clamp:** if a formation would leave the 20 to 100 m altitude band or the geofence, scale it down to fit and log the change.
3. **Active and reserve split:** drones a formation does not use go to the reserve layer.
4. **Assignment:** for every transition, assign drones to points by minimizing the sum of squared distances, using Jonker–Volgenant (LAPJV) or Hungarian. With synchronized straight-line trajectories, this CAPT-style assignment (Turpin, Michael & Kumar) keeps drones apart when start and goal positions are well spaced. The safety check still verifies this. The LAPJV solver is resumable (P4 review): it yields between chunks of the cost matrix (12 rows), the column and row reductions, and the augmenting paths (64 scanned columns), and gives exactly the one-go result.
5. **Trajectories:** straight lines, every drone on the same smoothstep timing.
6. **Output:** a `CompiledShow` with keyframe positions per drone in assignment order, colors, LED mask, timings and a safety report.

### Player
`evaluate(compiled, t) -> positions, colors, ledOn` is a pure function of time. The renderer, the safety sampler, LEAF and the later web viewer all use it, which is why scrubbing is exact.

**Takeoff and landing play at 4x** (decision after the P5 review). Show time `t` stays real show time everywhere: `evaluate()`, the safety check and its report, every number in the UI, the clock (`0:10 / 1:36`) and the scrub track. Only playback advances faster: each frame, `advanceShowTime(show, t, dt)` (Core `Evaluate.ts`) moves `t` by `dt` times the rate of the segment it is in (`Motion.padPlaybackRate` = 4 in takeoff and landing, 1 elsewhere), crossing segment ends exactly within one frame. So a show plays in its scene time plus a quarter of its takeoff and landing time, and the clock runs 4 times as fast while the status row reads `Takeoff · 4×`. No new target. Scrubbing is unchanged. The check-hold gate below is measured in playback time: playback plays on once the check is 0.5 s of playback ahead (2 s of show time during takeoff and landing), so a fast takeoff does not stutter against the check.

### Baked presets (added after P3)
Presets do not compile at runtime. `tools/bake-presets.ts` runs the same Core code at build time and writes `Scripts/Core/PresetsBaked.ts`: each preset's CompiledShow, its safety report and its prepared fixes, with positions rounded to 1 mm. The file is generated, starts with a do-not-edit header and stores a hash of its inputs (the Core source and the preset specs). A core test recompiles every preset and requires an exact match after the same rounding and the same hash, so the baked data can never drift from the code. Keep the file under about 300 KB.

The runtime compiler runs only for AI shows. Playback starts as soon as the compile is done and the check covers the first 0.5 s of playback, which is 2 s of takeoff at 4x (a few ms later, so playback never opens with a hold); the safety check and the fix preparation (Fix all when the show has more than one issue group) continue in the same frame-budgeted chunks during takeoff (P4 review decision). The check runs in show order and reports its progress sample by sample, and playback never passes the part it has checked, nor a broken limit it has found, before the report is ready: it holds there with the status `Checking…` and plays on once the check is at least 0.5 s ahead or done. Ticks and the card appear when the report is ready; an issue raised before its fix is prepared shows its card at once, and pressing the button applies the fix when ready. Every stage is a chunk of a resumable computation. Frame rule (decision after the P4 review, final after P5t): our own chunks (and the load and start steps) stay under 50 ms per frame while composing or checking. An occasional single-chunk engine pause is accepted when its frame stays under 100 ms, and it is reported in the evidence, not as an open issue; a pause between chunks is accepted under 100 ms the same way. A chunk is an engine pause when it runs at least 30 ms (the 50 ms rule minus the 20 ms budget) over its prediction, the moving average of its class before it ran: no prediction can see it coming, and its excess alone could take a frame planned at the budget past 50 ms. Only its excess is the pause; its predicted part still counts as ours. Two such chunks in one frame are not a single-chunk pause and count fully as ours (`Core/ChunkPlanner.ts`: `enginePauseExcessMs`, `ownChunkMs`). Each job reports its most chunk time in a frame, our own part of it, the number of single-chunk pause frames and the longest of them, and its most time outside the chunks. Playback and the check allocate nothing per frame or per sample in their hot loops (reused arrays and vectors, no closures or temporary objects). Loading a show takes two frames (decision before P5), for presets and runtime shows alike, so no frame of ours exceeds 50 ms: frame 1 ("load") sets the show up at 0:00 on the pad and runs the load listeners (ticks, status, cards); a later frame ("start") turns playback on, plays the show-start swell (a LowLatency voice warmed at start) and runs the change listeners and the compose callback. Each is a step of its own at the start of its frame, with no compose chunks in the same frame, and both are timed by part. Each frame runs chunks for a budget of 20 ms and stops early when the next chunk, predicted by a moving average of the chunks of its stage so far, would not fit (`Core/ChunkPlanner.ts`, weight 0.3 on the newest chunk; decision after P5: the earlier prediction, the slowest chunk so far, let one 22.2 ms check chunk stall the rest of Crossfire's check at one chunk per frame for 764 frames). A single chunk can still exceed the budget on its own; the planner cannot split it. A fix that was not prepared (only after an earlier fix) is computed the same way while its card is up; pressing it early applies it once ready, never in one blocking frame. Report the longest frame.

### Text font
Design an original single-stroke geometric font on a 4 x 6 grid, covering A to Z, 0 to 9, space, `!`, `.` and `-`, and tune it so it reads well as drone dots. Do not copy glyph data from existing fonts.

---

## 6. Safety model

These defaults are configurable design defaults, not certification values: minimum separation 1.5 m, maximum speed 5 m/s, altitude 20 to 100 m outside takeoff and landing, and a geofence of the venue plus 10 m.

### Checks
- **Holds:** the minimum distance between any two drones, reserve included. Use a spatial hash with cells of 2 x `minSeparation` and the 27 neighbour cells (changed in the P4 review: same pairs found as 1 x cells with a reach of 2, at about a fifth of the cost in the Lens).
- **Transitions:** the peak speed is computed exactly as `1.5 * distance / transitionS` per drone. Separation is sampled at 24 steps per transition. Bounds are checked too.
- **Bounds by construction:** formations are clamped into the flight box, and every path is a straight line between two points inside it, so no drone can leave the box. The bounds check stays as an assertion. A core property test over random valid ShowSpecs must find zero bounds issues. Only takeoff and landing are exempt from the minimum altitude. Takeoff and landing durations are computed from the speed limit, so they never have a speed issue either.
- **Report:** a list of issues `{type, scene or transition index, time, location (midpoint of the worst pair), value, limit}`, plus the closest pass overall.

### View
This appears only when an issue exists.
- A conflict ring at the worst location, pulsing, in `conflict` color. It uses the line material; the SafetyRing shader is dropped (changed after P3).
- A low tone from that same spot.
- A thin `cue` leader line from the ring to a card on the console.
- One fix button on the card, matching the issue type, or **Fix all · N** when the show has more than one issue group.
- No issue ever appears without a fix button. If a fix cannot clear an issue, the log reports it (see Fixes).

### Fixes (deterministic)
- **Respace:** scale the formation about its center by the needed factor plus 5 %, within bounds. If bounds stop it, turn off active drones evenly until the spacing passes.
- **Respace (move)** (P4 review): when both ends of a transition are well spaced but the paths pass too close, scale both formations at the ends of the transition by the needed factor plus 5 %, within bounds (80 m and the envelope), then check again; repeat while it helps. The scaled formation is an exact scaled copy with the same drone count (outline spacing scales with the size). When the bounds stop the scale and the paths still pass too close, turn drones off evenly on both end formations (each keeps the same share lit: count / (needed factor + 5 %) per round, spread evenly along the outline) until the move passes, as the hold Respace does. If turning drones off does not clear the move, undo it and keep the scaled result, so the show never pays a lit cost for nothing. The button reads **Respace**.
- **Slow down:** set `transitionS = ceil(1.5 * maxDistance / maxSpeed + 0.5)`.
- **Fix all** (P4 review): when the show has more than one issue group, the one button applies the matching fix to every issue group (Respace first, then Slow down), checks the whole show again, and repeats until the show is safe or a round makes no progress (at most 4 rounds). It keeps the best result. If issues remain, the log reports each one it could not fix and the card shows the Partly fixed state (section 3), never "Fixed".
- **A single fix keeps fixing what it causes** (decision after the P4 review): when the show has one issue group, its own fix is round 1, and if that leaves issues (for example a larger formation makes a move too fast), the same loop as Fix all runs on the result, up to 4 rounds in total, keeping the best result. The group's own fix is always kept. So every fix button ends either safe ("Fixed") or in "Partly fixed". When follow-up fixes ran, the Fixed card states the total cost as after Fix all.

After a fix, recompile only the affected parts, check again, then play the green ripple and the chime.

---

## 7. Presets

| Preset | Length | Content | Purpose |
|---|---|---|---|
| **Opening** | 96 s (computed; 78 s before P6) | Takeoff (computed), sun `gold` 50 m hold 5, heart `coral` 45 m hold 5, "HELLO" `warm` 70 m hold 6, the SKYCUE mark (`logo`) `gold` 77 m hold 6 (P6), landing (computed). Transition durations are chosen so every move stays within the speed limit. The logo is 77 m because HELLO to logo stays above 1.5 m only at some sizes: in 60 to 80 m, 65, 66, 71, 72 and 77 m pass and the others cross the limit early in that move; 77 m passes at 1.511 m, the widest margin, and the status row reads `Safe · closest pass 1.51 m`. | Must pass every check with zero issues. This is also the AI fallback. |
| **Celebration** | about 84 s (computed) | Takeoff (computed), sphere `white` 40 m hold 4, starburst `gold` 60 m hold 4, "2027" `warm` 24 m with 300 drones forced, hold 6, landing (computed). Transitions safe for speed. | Exactly one kind of issue: density on "2027", fixed by Respace |
| **Crossfire** | dev only, behind a DEV flag | A ring on the left moves to a ring on the right, 80 m in 2 s. A toggle can also disable the optimal assignment. | Speed issue fixed by Slow down. Exercises the separation sampler. |

The console shows Opening and Celebration as chips. Crossfire never appears in the normal UI.

Lengths are whatever the compiler computes from the speed limit. Do not shorten holds or transitions to reach a target length: the video uses scrubbing, and the issue ticks let users jump to the moment.

---

## 8. AI choreography (Snap Cloud Edge Function)

### Function `choreograph`
- File: `supabase/functions/choreograph/index.ts` (Deno TypeScript), kept in the repo.
- Auth: JWT verification on, so only signed-in Snap users can call it.
- Input: `{ prompt: string (max 280 chars, control characters stripped), droneCount: number }`.
- Gemini `generateContent` with:
  - a system instruction,
  - `responseMimeType: application/json`,
  - a `responseSchema` that matches ShowSpec v1,
  - the model from env `GEMINI_MODEL`. The default is the current recommended Flash model that has a free tier, checked on ai.google.dev when the function is written. In Nov 2026 Google recommends 3.8 Flash for new projects, and 2.5 models are limited to users who used them before, so never default to 2.5. Use the lowest thinking setting that still returns valid shows,
  - the key from env `GEMINI_API_KEY`, set by Haval in the dashboard,
  - a 15 s upstream budget that covers every attempt and wait below.
- Retry and fallback (added after live test 1, where every call got Gemini 503 "model overloaded"): on Gemini HTTP 503 or 429 only, wait about 1 s (750 to 1250 ms, jittered) and try the same model once more. If that also ends in 503 or 429, try one fallback model once, from env `GEMINI_FALLBACK_MODEL` (default `gemini-3.5-flash-lite`, checked on the Gemini docs on Dec 3, 2026; `off` disables it). The fallback's thinking level comes from the optional env `GEMINI_FALLBACK_THINKING_LEVEL` (fallback only; unset or `off` sends no thinking config, so the model uses its own default). `GEMINI_THINKING_LEVEL` applies to the primary only. Deployed secrets since Dec 3, 2026 (roles swapped after live test 2, where 3.5 Flash-Lite answered every AI show): `GEMINI_MODEL=gemini-3.5-flash-lite`, `GEMINI_THINKING_LEVEL=minimal`, `GEMINI_FALLBACK_MODEL=gemini-3.8-flash`, `GEMINI_FALLBACK_THINKING_LEVEL=low` (3.5 Flash-Lite does not accept `low`; 3.8 Flash does not accept `minimal`). The code defaults are unchanged; `docs/prototype/P4_DEPLOY.md` lists the exact secrets and redeploy steps. An attempt starts only if at least 3 s of the budget is left; if the wait does not fit, the fallback runs at once. Every attempt is aborted at the shared 15 s deadline. Any other failure ends the call without a retry. One Compose can use up to 3 Gemini requests.
- It validates and clamps on the server, then returns `{ spec, source: "ai", model, latencyMs }`, where `model` is the model that answered, or `{ error }` with the right status code.
- It writes one log line per call with only these fields: status, latency, prompt length, a fixed reason code (`ok`, `model_http_NNN`, `model_timeout`, `model_unreachable`, `no_answer`, `invalid_json`, `no_usable_show`, `unauthorized`, `method_not_allowed`, `body_not_json`, `empty_prompt`, `not_configured`), Gemini's `finishReason` (only names from Gemini's fixed list, otherwise `UNRECOGNIZED`), the attempt count, the fixed code of each attempt (`trail`) and the model id (only `gemini-*` ids, otherwise `unrecognized`). As a last guard, a line that still contains the key, the prompt or the Authorization header is replaced by `{status, reason: "log_redacted"}`. It never logs prompt text, tokens, keys or any raw Gemini response text.
- System instruction: the model acts as a drone show designer. It must use only the vocabulary above, with at most 6 scenes and 25 to 90 s in total. Text stays short and readable (8 characters at most). Colors come from the palette names and sizes from 20 to 80 m. Each scene gets a note of 80 characters at most that explains the choice to a client. It must map unsupported ideas to the closest supported shape and never invent new shapes. `"logo"` draws the SKYCUE mark, the studio's own sign; it cannot draw any other brand's logo, so a client's name goes in `text` (P6). After the P6 vocabulary change the function must be redeployed (`P4_DEPLOY.md`, "Redeploy for the logo shape"); until then it never returns `logo`, which the Lens accepts.
- L1: the AI may only use the built-in mark. The response schema and the system instruction have no `logoId`, the server's validation drops it, and the Lens drops it again from every AI spec (`tools/edge-tests.ts` checks all four). No redeploy is needed for L1.

### Client `ChoreographClient`
- Reuse the signed-in Supabase client. The sign-in pattern is in `Assets/_DevTests/SnapCloudSignInTest.ts`, and that test stays disabled.
- Call `functions.invoke('choreograph')` with a 20 s overall timeout, and validate the response again on the client.
- On any failure, play Opening and show the fallback copy.
- Compose opens the chooser (section 3). **Use sample** sends the next of three sample prompts in turn, and the prompt card shows it:
  1. `A calm wedding opening: two rings that become a heart, then the word LOVE.`
  2. `A product launch: a rising spiral, a starburst, then the word LAUNCH.`
  3. `New Year: a countdown 3, 2, 1, then a starburst and 2027.`
- **Your idea** (decision after the P5 review) opens the Specs system keyboard (`global.textInputSystem.requestKeyboard`: Text keyboard, Done key, its own text preview on). Each key updates the prompt card. Done sends the typed text as the prompt, through the same call, checks and fallback as a sample. The text is cleaned on the Lens exactly as the Edge Function cleans it (Core `cleanPrompt`: control characters become spaces, whitespace collapses, at most 280 characters, `PROMPT_MAX_CHARS`); the keyboard cannot be capped itself (`updateText` is SnapOS-only), so a longer text is cut to its first 280 characters, and the card says so before Done (`Trimmed to 280 characters`, section 3; decision after P5t: nothing is cut silently). `PromptKeyboard` hands the card the cleaned text and its length before the cut (Core `collapsePrompt`; `cleanPrompt` is `collapsePrompt` cut to 280). Done with nothing typed, or a keyboard closed without Done, goes back to the chooser; Compose while typing closes the keyboard and the chooser. An issue card closes all of it. Verified in Preview 1 (LS 5.25, SPECS 27 simulation, Dec 3, 2026): the keyboard opens from the Lens, and text typed on the Mac keyboard returns key by key; the hidden headless preview never opens it, and injected key events do not reach it.
- Test seam (dev only): `ChoreographClient.devMock` answers a call with a given response, passed through the client's own validation, with no network; `PromptKeyboard.devType` / `devDone` call the same handlers the system keyboard calls. LEAF `typed-prompt` uses both, so the typed prompt is proven without calling Gemini.

### Deploy
- Haval deploys the function through the Snap Cloud dashboard: Edge Functions, then Deploy a new function, then Via Editor. He pastes the file and sets the secrets listed in `docs/prototype/P4_DEPLOY.md`.
- Claude writes exact step-by-step instructions and never handles keys.

---

## 9. Architecture and files

```
Assets/_Prototype/
  Scripts/Core/      engine-agnostic TS, no Lens APIs:
                     Tokens.ts, ShowSpec.ts, StrokeFont.ts, Shapes.ts, Assignment.ts,
                     Compiler.ts, Evaluate.ts, Safety.ts, Fixes.ts, Presets.ts, ChunkPlanner.ts,
                     SvgPath.ts (P6: SVG path parser and arc-length sampler),
                     SiteProfile.ts (S1: site profiles, lift, visual-size and reveal math),
                     SvgLogo.ts (L1: the allowlist SVG check, normalization and the logo registry),
                     LabelWidth.ts (L1: Rethink Sans 500 advances, generated by tools/label-width.py),
                     LogoMark.ts and PresetsBaked.ts (both generated by tools/bake-presets.ts)
  Logo/skycue-mark.svg  the swappable SKYCUE mark (P6; Lens Studio imports it as a plain asset)
  Scripts/Lens/      SkycueTheme.ts, StagePlacement.ts, VenueBlueprint.ts, SwarmRenderer.ts,
                     ShowPlayer.ts, ConsoleUI.ts, UiLayout.ts, SafetyView.ts, PromptCard.ts,
                     ComposeFlow.ts, PromptKeyboard.ts (the system keyboard, after the P5 review),
                     ChoreographClient.ts, AudioCues.ts, SystemEvents.ts,
                     SkyView.ts (S1: the lift and the sky pose),
                     LogoLibrary.ts (L1: lists and downloads the private `logos` bucket)
  Materials/  Shaders/ (DroneGlow, BlueprintLine)  Audio/  Icons/  Fonts/
Assets/_DevTests/ThemePreview      (disabled after Haval approves P0)
Assets/_DevTests/KeyboardProbe     (disabled; logs every system keyboard callback, the feasibility check
                                    for the typed prompt)
tools/core-tests.ts                (run with npx tsx; no other dependencies)
tools/bake-presets.ts              (run with npx tsx; writes LogoMark.ts from the SVG, then PresetsBaked.ts)
tools/logo-common.ts               (P6: reads and checks the SVG, renders LogoMark.ts; shared with core-tests)
tools/label-width.py               (L1: writes Core/LabelWidth.ts from the font file; needs fontTools)
tools/fixtures/                    (three AI shows as JSON test fixtures: live test 2 prompts 1 and 3, and live test 3
                                    prompt 2, added before P5 and rebuilt from its log line)
Assets/_DevTests/Leaf/             (LEAF scenarios; AiFixtures.ts mirrors tools/fixtures/ for the Lens,
                                    a core test keeps them equal; FixAllScenario.ts uses them without network)
supabase/functions/choreograph/index.ts
supabase/migrations/               (L1: the `logos` bucket and its read policy, a documented migration)
docs/prototype/LOGOS_SETUP.md      (L1: Haval's dashboard steps for the bucket)
docs/prototype/logos/              (L1: two original test logos, peaks.svg valid, badge.svg invalid)
docs/BUILD_LOG.md
docs/prototype/                    (screenshots, perf numbers, PROTOTYPE_REPORT.md)
```

Scene: `SKYCUE_Prototype` > `StageRoot` > `Venue`, `Swarm`, `SafetyView`, `Console`, plus `AudioCues` and (S1) `SkyView`, a sibling of `StageRoot`.

Core stays free of Lens APIs so it runs in Node tests and, later, in the web viewer.

---

## 10. Phases

Do one phase per session. Each phase ends with the report in section 11, and then you **stop**.

### P0: Foundations and visual language
No show logic in this phase.
- Create the folders. Add `Tokens.ts`, `ShowSpec.ts` (types only), `SkycueTheme.ts` and the font through font-selector.
- Set up the icon pipeline: Icons.lspkg plus SVG as Vector Texture.
- Add the `StrokeFont` glyphs.
- Build `_DevTests/ThemePreview`, showing:
  - palette swatches as glowing dots with their names,
  - the type scale,
  - UIKit button states (default, hover, pressed, disabled),
  - the status pill variants,
  - the icons,
  - the stroke-font glyph sheet drawn as dots.
- Create `docs/BUILD_LOG.md` with its first entry.
- Acceptance: screenshots saved in `docs/prototype/p0-*.png` and the Design QA passes. **Stop for Haval's visual approval.** Look comes before behavior.

### P1: Stage and swarm (gates G1, G2, G6)
- `StagePlacement`.
- `VenueBlueprint` as procedural line art, a placeholder until Haval models the final venue: outline, faint 10 m grid, launch pad, dashed audience arc at the near edge, a simple stage block, a "10 m" scale bar and the label `Sample venue · 100 × 75 m`.
- 300 drones on the pad, with power-on and twinkle.
- Renderer benchmark:
  - A: one dynamic mesh of camera-facing quads, billboarded in the vertex shader.
  - B: one object per drone with a shared material.
  - Test N = 150, 300 and 500, and keep the faster one.
- Test VRS (5.25) on the glow material.
- Run the fit check and save screenshots. **Stop.**

### P2: Show engine and console (gate G3)
- Core: `Shapes`, `Assignment`, `Compiler`, `Evaluate`, `Presets` (Opening and Celebration).
- `ShowPlayer`, with pause when the System Menu opens and lower VFX when the device throttles power. Use the official Lens APIs. If none is exposed to scripts, report it.
- Console:
  - play or pause, restart,
  - the scrub slider with `isDragging`, and the time,
  - the preset chips,
  - the scene label,
  - auto-dim.
- `tools/core-tests.ts` passes: determinism, counts and bounds.
- Benchmark the compile. If a 5-scene show at 300 drones takes more than 1.5 s, propose moving compilation into the Edge Function and baking the presets.
- Make the soft UI tick with build-sfx and wire it to every console button (deferred from P0).
- Save a short capture for Haval. **Stop.**

### P3: Safety (gate G4)
- `Safety`, `Fixes`, `SafetyView` (ring, leader line, card), the audio cues and the Crossfire dev preset.
- Core tests cover detection and both fixes. **Stop.**

### P4: AI choreography (gate G5)
- The Edge Function code, the deploy instructions for Haval, `ChoreographClient`, the Compose button and the fallback.
- The live test runs only after Haval has deployed the function and set the secrets.
- Force a failure, for example a wrong function name behind the DEV flag, to prove the fallback. **Stop.**

### P5: Verification and report
- LEAF scenarios:
  - `opening-plays`
  - `scrub-pauses`
  - `celebration-conflict-respace`
  - `crossfire-slowdown`
  - `ai-fallback`
  - `fix-all` (the three AI fixtures: Fix all · N, zero issues, the Fixed card; our own chunks under 50 ms in any compose frame, the load and the start each under 50 ms on different frames, and any frame with a single-chunk engine pause or a pause between chunks under 100 ms, the pause frames reported)
  - `check-hold` (play while checking: `Checking…` hold ahead of the check, then the card exactly at the first issue)
  - `partly-fixed` (a fix that leaves issues: the Partly fixed card, the ring on the worst issue left, no stop again)
  - `typed-prompt` (after the P5 review: the chooser with exactly 6 live targets, Compose closes it, the system keyboard requested and opened, a system close and an empty Done go back to the chooser, a typed idea sent exactly and shown on the card, the mocked AI show playing, 320 characters sent as 280; no Gemini call; after P5t also the counter on open and on every keystroke in `textMuted`, `280 / 280` at the limit, `Trimmed to 280 characters` in `warn` at 281 and on screen when Done is pressed, and the counter back under the limit). `opening-plays` also checks the 4x takeoff rate and the real-time clock, and `ai-fallback` and `ai-live` press Compose, then Use sample.
- A perf trace and a final Design QA.
- `docs/prototype/PROTOTYPE_REPORT.md`, with:
  - the gate table and its numbers,
  - "logic proven" and "feel unproven" labels,
  - open issues,
  - a recommendation for the full build: what to promote, and what to redo.
- **Stop.**

### P6: The logo shape, and G6 reach in LEAF
- `console-reach-ik` starts from the real start pose: since the venue moved to the coffee table, the editor camera could be left at a −20° gaze by earlier screenshots, and LEAF's IK arm never left rest from that head pitch (the console was the same distance away: shoulder to PlayPause 89.0 cm, eye to PlayPause 96.2 cm, before and after the move). The scenario now checks the eye against StageRoot (105 cm ahead, 40 cm above), pauses the camera's DeviceTracking for the run and sets the head to the −12° start gaze, then logs the ray hits and the closest wrist. Must pass 3 of 3.
- The `logo` shape (section 5, SVG shapes), in Core, the Edge Function vocabulary and its system instruction, with `tools/edge-tests.ts` in sync and the redeploy step in `P4_DEPLOY.md`.
- Opening ends with the logo before landing (section 7), zero issues, presets re-baked.
- LEAF `opening-logo`: four scenes, the logo hold is the last before landing, zero issues, playback flies from HELLO into the mark with `Scene 4 of 4 · Logo` and exactly the mark's drones lit; it then pauses in the logo hold for `docs/prototype/p6-logo.png`. `docs/prototype/p6-logo-svg.png` shows the source SVG for comparison.
- **Stop.**

### S0: Sky view survey
- Read-only survey of Evening Outdoor for a true-scale view: `docs/prototype/SKY_VIEW_PLAN.md`, with the `s0-*.png` frames. Haval decided its eight questions before S1 (section 13).

### S1: Sky view (section 13)
- Core `SiteProfile.ts`, `SkyView.ts`, the sky inputs of `SwarmRenderer`, `SafetyView` and `AudioCues`, and the Sky button in place of Restart.
- Core tests for the site profiles, the visual-size math and the reveal math.
- LEAF `sky-view` in Evening Outdoor; every other scenario in Evening Room (`console-buttons` now checks that Play at the end of a show restarts it).
- Frame rule during the lift; CPU p95 in Sky view (`docs/prototype/s1-traces.json`).
- Screenshots, cropped to the 32.3° display area: `s1-sky-opening-sun.png`, `s1-sky-logo.png`, `s1-sky-celebration-issue.png`, `s1-sky-celebration-fixed.png`, `s1-lift-mid.png`, `s1-table-outdoor.png`.
- **Stop.**

### L1: Logos (section 14)
- Step 0: the Lens can list a private bucket and download a file as text as the Snapchat-signed-in user (checked in the SupabaseClient 4.0.0 source).
- Snap Cloud setup written for Haval: `docs/prototype/LOGOS_SETUP.md` and `supabase/migrations/20261204180000_logos_bucket.sql`.
- Core `SvgLogo.ts`, `logoId` in ShowSpec, `applyLogo`; the Edge Function and edge tests stay in sync (the AI may only use the built-in mark).
- Lens `LogoLibrary.ts`, the Logos card in `PromptCard`, the logo flow in `ComposeFlow`.
- Core tests: valid paths, every rejection reason, the size limit, normalization, and the logo applied to each preset and AI fixture.
- LEAF `logos` with a mocked library (phases `check`, `chooser`, `list`, `finale`, `finale-sky`); every other scenario again.
- Screenshots: `l1-chooser.png`, `l1-logo-list.png`, `l1-logo-finale-table.png`, `l1-logo-finale-sky.png` (cropped to the display area).
- **Stop.**

---

## 11. Reporting and stop rules

End every phase with:
1. What was built: files and scene objects.
2. Evidence: logger error and warning counts, test and LEAF results, perf numbers, screenshot paths.
3. Gate results, pass or fail, with numbers.
4. The Design QA checklist, item by item.
5. Open issues and the proposed next step.
6. Confirmation that the `docs/BUILD_LOG.md` entry was appended and the project was saved, with the Preview camera back at the start pose and no AiPreviewAgent objects in the scene.

Then stop and wait for Haval, who commits. If a gate fails, stop and propose at most two options with their trade-offs. Ask before adding anything this spec does not cover.

### Design QA checklist (every phase)
- All colors come from tokens. No inline colors and no dark colors.
- Things recede by intensity or opacity, never by darkening.
- Text meets the sizes in section 3, at weight 500 or more, with tabular numerals for numbers.
- No more than 6 targets are visible, and primary targets are at least 3 cm.
- One accent per view, and red appears only for safety issues.
- Every press gives a pressed state, a sound and a status change within 100 ms.
- From the start pose, everything needed sits inside the view. Review boards in `_DevTests` are exempt; product UI from P1 on is not.
- Motion uses the theme durations and smoothstep.

---

## 12. Out of scope (full build, after the plan-lens brief)

- Audience-view pins and "watch from the crowd" guidance.
- Share link and the client web viewer.
- Voice prompts. (Typed prompts came into the prototype after the P5 review.)
- A Timeline-authored intro.
- The final venue model, made by Haval in Blender and Substance.
- Music.
- Snap Cloud tables and persistence. (L1 reads one private Storage bucket; there are still no tables and the Lens writes nothing.)
- On-device world placement.
- Multi-user.
- Export to real drone formats.

---

## 13. Sky view (S1, S2, S4, S5)

Sky view lifts the show off the table and puts it in the sky at true scale, as the audience will see it. It answers the question the table cannot: does the show read from the street? Haval decided the S0 survey questions on Dec 4, 2026; the survey is `docs/prototype/SKY_VIEW_PLAN.md`. S2 (Dec 4, 2026) changed the lift to two phases, added the off-view cue and the sky swell, and moved the eye height into the site profile. S4 (Dec 4, 2026, Haval's decision after S3) gave the preview profile a site mask, so in the preview drones are hidden behind the modeled palms, trees, arch and buildings; it replaces "do not mask" and is disclosed, never implied to be a device feature. S5 (Dec 4, 2026) moved the preview audience closer, from 230 m at −0.3° to 175 m at +0.5°, so the show sits higher, above the two far palm crowns in the gap, and looks bigger; the show's altitudes, sizes and safety data are unchanged.

### Site profile (Core, pure TypeScript)
- `SiteProfile { name, headingDeg, audienceDistanceM, skylineRevealDeg, eyeHeightM, siteMask }`. `headingDeg` null means the user's horizontal facing at the moment Sky is pressed. Heading 0 is world −Z, positive to the right. `eyeHeightM` is the eye's height above the show's ground (the street).
- `Preview · Evening Outdoor`: heading **+0.5°, 175 m** (S5; S0 to S4 used −0.3° and 230 m), eye 1.733 m (S0), and the S4 site mask, which replaces its single reveal angle (the S0 value 10.0° stays in the profile for reference only).
  - S5 search (`docs/BUILD_LOG.md`, S5): 140 to 200 m in 5 m steps and −3° to +3° in 0.5° steps, with the mask. Constraints: the 80 m box (20 to 100 m) fits the 32.3° display width at the recording gaze with at least 1° per side; the 60 m center sits above the far palm crowns (mask top 16.6°); look-up at most 25°; and the mask stays valid (every object a drone is hidden behind is nearer than that drone). Objective: the share of hold drones shown across Opening, Celebration before and after Respace, and the three AI fixtures.
  - At 175 m, +0.5°: hold drones shown 95.9 % (230 m: 92.5 %), Opening 88.5 %, Celebration 98.6 %, after Respace 94.7 %, AI 96.9 to 98.5 %. The 60 m center is at 18.4°, 1.8° above the crowns. 170 m scored 0.1 point higher but failed the validity check: its nearest drones (155.7 m) reach the depth of the farthest occluder, a rooftop box at the end of the plaza (about 152 to 156 m).
- `Open site`: the user's facing, 230 m, reveal 0° (everything above the horizon shows), eye 1.65 m (an assumption until world placement), no site mask.
- The Lens picks the preview profile in Lens Studio (`deviceInfoSystem.isEditor()`) and Open site on a device.
- No "Set skyline" UI for now.

### The toggle
- A round 3 cm Secondary toggle, **Sky**, replaces Restart in the control row, with the original dome glyph (`Icons/icon_sky.svg`, 2 px outline, tinted `text`). It is on while the swarm is in the sky. Play at the end of a show restarts it. Still at most 6 live targets; Sky stays live with an issue card open.
- The status row reads `Sky view · 175 m away` in the preview (the profile's distance; `230 m` on a device) on the way up and `Table view` on the way back, for 3 s.

### The lift (S2: two phases)
- 2.0 s in real time while the show keeps playing in show time: phase 1 (rise) 1.0 s, then phase 2 (push out) 1.0 s, smoothstep in each phase. Pressing again reverses from where it is, and the return runs the same path in reverse.
- The swarm is placed from the eye by direction, distance and angular scale (scale ÷ distance, which sets its visual size), all about the show origin (`Core/SiteProfile.liftPose`):
  - Phase 1 (rise): the swarm stays near. Its direction turns evenly from the table's to the sky anchor's, so its elevation goes from the table to the final sky elevation; its distance moves in log space from the table's (about 1.1 m) to 3 m; its angular scale moves in log space to the sky's, so its visual size grows to the final one. Its rotation turns to the sky pose in this phase.
  - Phase 2 (push out): direction, rotation and angular scale stay fixed; the distance moves in log space from 3 m to the anchor. The scale grows in proportion to distance, so every point slides out along its own view ray and the image does not change; only its depth (stereo) grows.
- The reveal during the lift (the site mask in the preview, the reveal angle on a device): off in phase 1. In phase 2 it is weighted by phase 2 progress and completes at half of phase 2 (smoothstep over 0 to 0.5), when the swarm is √(3 m × 175 m) = 22.9 m away in the preview (26.3 m at 230 m). A reveal weight equal to the full phase 2 progress would still draw the hidden drones at part brightness while the swarm is 38 to 175 m away, behind the rooftops; finishing it at half of phase 2 is what keeps the done criterion below.
- The glow size blends from the table's 0.18° to 0.15° across the whole lift (smoothstep of the whole 2.0 s); the conflict ring blends the same way.
- The miniature venue fades out in the first 0.5 s (and back in during the last 0.5 s of the return).
- Done (S2, S4): in no lift frame is a drone drawn over an object cell of the preview's site mask (rooftops, palms, trees, the arch) while it is farther than the nearest of them (about 38 m, S0 parallax). Until S4 the test was the reveal angle and the S0 gap at azimuth −10.7° to +10.1°.

### Sky rendering
- The image plane faces the viewer at the profile's distance and heading. The show's ground is the street: the profile's `eyeHeightM` below the eye at the press (1.733 m in the preview, the S0 eye height; 1.65 m on a device, where it is an assumption until world placement).
- Drone glow: the bright core keeps a constant 0.15° visual size at the formation center's distance (0.48 m at 184 m in the preview, 0.62 m at 237 m for the 230 m device profile), blended from its table size (0.18°) during the lift. The DroneGlow shader takes the quad half size in world cm and ignores object scale, so the size is set from script and the shader is unchanged. Across the hold formations' depth (165 to 204 m in the preview) the visual size varies by about +12 % / −10 % (+9 % / −8 % at 230 m).
- Reveal: in the preview, the site mask below. On a device (no mask), each drone fades in over 0.5° above the reveal angle, by its elevation from the eye, so drones rise from behind the rooftops instead of popping. The weight follows the lift as above, so the table is never dimmed.
- `evaluate()`, the safety check and every number are unchanged; only the Swarm transform, the glow size and the LED level drawn change.

### Site mask (S4, preview only)
- **Disclosure.** In the preview, the site mask hides drones behind modeled objects: the Evening Outdoor palms, trees, arch and buildings hide the show as real objects would hide a real show from this audience position. On Specs, the additive display cannot hide drones behind distant real objects, so the device uses the skyline reveal angle (`Open site`). The mask is a property of the preview profile, never presented as a device feature.
- Data: the S3 sky map (`docs/prototype/s3-skymap.png`, without its 0.2° margin) baked into Core as `Core/SiteMaskBaked.ts` by `tools/bake-site-mask.py`: 600 × 340 cells at 5 px per degree, azimuth −60° to +60° (0 = world −Z, positive right), elevation +63° down to −5°, 1 = object. A cell is an object when any of its four 10 px/° source pixels is one, so no surveyed object pixel is lost. Run-length encoded, 6.4 KB; decoded once at start with a checksum. Valid only for the preview's eye position (the reset camera, 1.733 m above the street), and only while every modeled object in the show's directions is nearer than the drones behind it. S5 checked this at 175 m: the farthest occluder there, a rooftop box at the end of the plaza, is about 152 to 156 m away (top-down capture and vertical parallax), and the nearest drone the mask hides is 160.7 m away. The dark ring about 190 m down the street is at ground level and hidden from the eye.
- Known over-cover (S5 finding, not changed): in the gap center (azimuth −4° to +5°) the mask has an object band at 7.0° to 8.4°, above the real rooftops there (about 6.2°); the preview shows only sky and a thin wire at that height. It hides drones between about 23 and 27 m altitude in the gap center at 175 m.
- Outside the map: above +63° is sky; below −5° or beyond ±60° counts as object.
- Lookup (`Core/SiteMask.siteMaskLevel`): each drone's direction from the eye (azimuth = profile heading + its azimuth in the show frame; elevation as before). Level 0 on an object cell; otherwise smoothstep of the angular distance to the nearest object cell over **0.3°** (azimuth counts cos(elevation) as much as elevation). The soft edge lies wholly on the sky side, so a drone over an object is fully hidden and one passing behind an edge fades instead of popping.
- In phase 2 and at rest, each drone's glow alpha (its LED level drawn) is multiplied by the mask level at the lift's reveal weight (`Core/SiteProfile.skyVisibility`, `SwarmRenderer.setReveal`). The mask replaces the single reveal angle in the preview profile.
- The conflict ring, its leader and the card are never masked.
- Cost: about 0.4 µs per lit drone in Node (direction and lookup).
- Camera far clip 50000 cm always (section 4).

### Off-view cue and sky swell (S2)
- When the box of the drones drawn this frame (LED level after the skyline reveal above 0) is fully outside the view, a small chevron sits 2.5° inside the matching edge of the view, slid along that edge toward the box: up when the show is in the sky above the view, down when the table is below it (left and right the same way). The box is projected in the camera frame every LateUpdate, after SkyView.
- 2.4 cm wide (about 1.25°), 0.25 cm stroke, 110 cm deep from the eye, line art in `cue` (additive). It fades in over 180 ms with smoothstep and starts fading out (180 ms) in the first frame any part of the box enters the view. With no drone drawn (for example takeoff hidden behind the skyline) it stays hidden: there is nothing to point at.
- It is not a target: no collider, no interaction.
- When the lift to Sky view ends, the show-start swell plays once from the formation center in the sky: a sixth voice, mono, spatial (direction only, distance effect off), LowPower like the conflict tone, warmed at start. Six voices is the section 3 limit. It does not play on the return.
- Code: `Lens/OffViewCue.ts` (object `OffViewCue`, below `SkyView` under `SKYCUE_Prototype`), `AudioCues.playSwellFrom`, `SkyView.onLiftEnd`, `SwarmRenderer.drawnCount` and `drawnBoxMin/Max`.

### Safety in the sky
- The ring sits at the real issue location, at its true depth, with a constant visual diameter of 2°. The conflict tone plays from it: direction only, with the distance effect off.
- Stereo lock: the ring and the leader are world-space geometry at true depth, not a screen-space overlay, so both eyes see them at the same disparity as the drones. The leader runs from the ring at 230 m to the card on the table in 48 segments spaced geometrically and tapered, so its visual width stays the same as on the table. SkyView sets the swarm pose in LateUpdate, and the ring, the leader and the tone follow in the same pass, so they never lag the drones by a frame.
- The card, its numbers and Fix all work as on the table.
- Takeoff and landing still play at 4x in the sky.

### Testing and recording
- Table work stays in Evening Room. Sky view is tested and recorded in Evening Outdoor, with the camera at the reset pose (eye 173.3 cm above the street); the miniature floats at the fixed start placement there (section 4 exception).
- Recordings are cropped to the 32.3° display area (x 204 to 1857 of the 2062 px panel), at the recording gaze **yaw 0.0°, pitch +17.6°** (S5: the 80 × 80 m box centered vertically at 175 m; 3.6° / 2.6° left / right margin, 6.6° top and bottom). Yaw 0.0° is the right end of the S0 window (−5.0° to 0.0°) that keeps both neon signs out of the display area; the balanced yaw +0.5° is outside it. S0 to S4 used yaw −2.5°, pitch +16.8°. Palm crowns in front of the show are accepted.
- LEAF `sky-view` (S4) checks every drone's drawn LED against the site mask by its world direction from the eye (within one 6-bit step), and that no drone over an object cell is drawn above 0.05. (S2) It also checks every lift frame against the done criterion above, the swell (one play, from the formation center), and the cue: up at the start gaze, fading out within two frames of looking at the show and gone after 180 ms, down when looking up at the table. Its shots `lift25`, `lift50`, `lift75` and `cueup` set up the S2 frames; the frame rule (50 ms) holds through both lifts.
- S2 frames, cropped the same way, with the gaze on the formation center: `s2-lift-25.png` (yaw −0.16°, pitch +3.0°; the swarm 1.8 m away), `s2-lift-50.png` and `s2-lift-75.png` (yaw −0.30°, pitch +14.2°; 3.1 m and 27.1 m away, the same image); `s2-cue-up.png` at the start gaze (pitch −12°) after Sky is pressed.
- S4 frames, cropped the same way, at the S4 recording gaze (yaw −2.5°, pitch +16.8°, 230 m): `s4-sky-hello.png`, `s4-sky-sun.png`, `s4-sky-logo.png`, `s4-sky-celebration-issue.png`, `s4-sky-celebration-fixed.png` (shots `hello`, `sun`, `logo`, `issue`, `fixed`).
- S5 frames at 175 m, cropped the same way, at the recording gaze (yaw 0.0°, pitch +17.6°): `s5-sky-sun.png`, `s5-sky-hello.png`, `s5-sky-logo.png`, `s5-sky-celebration-fixed.png`. Drawn: sun 85 of 91, HELLO 75 of 85, logo 89 of 112, 2027 after Respace 56 of 69. The formations are wider than the gap at this distance: the right edge of HELLO (its O, 10 of 18 drones), the right end of the logo's dome and most of the 7 of 2027 (5 of 13) go behind the brick building on the right.
- Labels: the site mask lookup, its soft edge and the hidden drones are logic proven in the preview; the mask is not a device behavior. The lift, the sizes, the reveal, the ring position, the cue's geometry and fade and the swell direction are logic proven. How 0.15° drones and a 2° ring read on real glasses, whether 175 m (preview) and 230 m (device) feel right, whether the two-phase lift reads as rising and then flying out (phase 2 changes only stereo depth), and whether the chevron and the spatial swell are noticed, are feel unproven.

---

## 14. Logos (L1)

A designer uploads client logo SVGs to Snap Cloud Storage from a laptop. On Specs the user picks one in Compose and it becomes the finale of the current show, checked for safety like any scene.

### Storage
- A private bucket `logos`: `image/svg+xml` only, at most 64 KB per file. One RLS policy on `storage.objects`: `SELECT` for `authenticated` where `bucket_id = 'logos'`. No write policy, so the Lens cannot upload, change or delete. Designers upload in the dashboard. Anonymous sign-in stays off. Setup: `docs/prototype/LOGOS_SETUP.md`; SQL: `supabase/migrations/20261204180000_logos_bucket.sql`.

### The SVG check (Core `SvgLogo.ts`)
- An allowlist, not a sanitizer. A logo may hold only an optional XML declaration and comments, then one root `<svg>` (with an optional `viewBox`) holding only `<path d>` elements with the SvgPath commands (M L H V C S Q T Z). Other attributes, such as `fill` and `stroke`, are allowed and ignored, unless they are an event handler, a transform, an `href`/`src`, or a value with `url(`, `javascript:`, `data:` or `&`. No `<g>`, `<title>` or other elements: designers flatten groups before export (`LOGOS_SETUP.md`).
- Rejected, each with a short reason that fits the card: over 64 KB in UTF-8 bytes (`over 64 KB`), not an SVG, bad markup, a DOCTYPE, a script or an event handler, an image, text, a transform, an external reference (`href`, `url(...)`), any other element (`has <circle>`), no path, a path without data, arcs (`uses arcs`), bad path data, a bad viewBox, more than 8000 points after flattening (`too much detail`), nothing to draw, and a shape that cannot be flown.
- Normalization to the logo frame, as for the built-in mark: y flipped to point up, centered on the bounding box, the largest side 1, z 0. The built-in mark loaded as a client logo gives the same points as the mark, point for point.
- Accepted logos are registered under their file name, the scene's `logoId`. The compiler, the envelope and Respace draw a registered `logoId`; any other draws the SKYCUE mark.

### Applying a logo (Core `applyLogo`)
- On the show that is loaded (presets from their authored spec): replace the show's last `logo` scene, keeping its color, size and timing; otherwise append a logo scene before landing (`gold`, 70 m, hold 6 s, transition 8 s) when the show has fewer than 6 scenes; otherwise replace the last scene. Then compile, check and prepare fixes as for an AI show; the show plays from the start, so issues raise the usual card and Fix all.

### The Lens (`LogoLibrary`, Logos card)
- Opening the Logos card lists the bucket root as the signed-in Snapchat user, newest first, at most 4 `.svg` files, and downloads each one not yet seen this session (cached by name and upload time). Deviation from the brief, disclosed: files are downloaded when the card opens, not on pick, because the tiles need the points for their dot previews; picking uses the cached result.
- A 10 s budget for listing and downloads. Any failure (no sign-in, no network, no bucket, no policy, timeout) gives `Logos unavailable`, and the show plays on; the built-in mark is always there.
- At most 6 live targets: Sky, up to 4 tiles and Back. Play, the scrub, the chips and Compose recede (opacity 50 % and `inputPaused`).
- Status row names are fitted by measured width (`LabelWidth.ts`, Rethink Sans 500): the brief's `Logo · summit · 106 drones` measures 20.1 cm, over the 19 cm row, so a name gets the room left (about 5 characters) and is cut with `…`; text is never shrunk. Deviation from the brief's example, disclosed.
- Test seam (dev only): `LogoLibrary.devMock` serves files (or `"fail"`) through the same parse and cache, with no network.

