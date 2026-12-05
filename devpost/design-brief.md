---
status: approved
---

# Design brief: SKYCUE

> This brief documents a Lens that is already built and tested in Lens Studio's preview. It records the real design and the reasons for it, in Haval's words. Exact numbers come from docs/PROTOTYPE_SPEC.md, the source of truth for the build.

## The one spatial moment
The show is playing over the designer's table when it suddenly pauses. A pulsing red ring appears at the exact spot of the problem, a low warning sound comes from that direction, and the card beside the console says in plain words what is wrong, for example two drones that get too close. The designer pinches one button, the ring ripples from red to green, the card says honestly what the fix cost, and the show plays on, safe. This is where the AI proposes and the code verifies, and the designer sees the problem in space and fixes it with their own hand.

## Why it belongs on glasses
- Uses: **draws in the world** (the show rises over the designer's own table, and at real scale in the sky) and **leaves your body free** (eyes on the problem, hands free, pinch only).
- Who it is for: drone show designers and their clients, planning weddings, concerts, product launches and city New Year's Eve shows. Today these shows are designed in complex desktop software, the client only sees the result on the night, and a mistake in spacing or speed can mean drones colliding above a crowd. They put on the glasses to decide quickly: is this show beautiful and safe, and if not, what needs fixing?
- Why it's better than the laptop version: on a laptop the show is a picture inside a window, seen from outside. On glasses the show is in the room. The miniature sits over the designer's table at about one metre, so they can lean in, walk around it and look at a problem from different angles. The warning sound comes from the direction of the problem, so they know where to look before they see it. With one pinch, Sky view shows the same show at real scale from where the audience would stand, which a laptop cannot do. The designer holds nothing, so their hands stay free for the table, a notebook or a coffee, and a colleague or client can sit beside them and talk about the show.

## Product or overlay
- Type: **product.** The show is the experience; AI proposes a choreography from a fixed vocabulary of scenes, and deterministic code compiles it into flight paths and checks safety. The AI never decides positions or safety.
- What the real version would sense: a real table surface, the real street and skyline for Sky view, and (later) logo uploads from the glasses.
- Stand-ins for the preview (everything after each stand-in is built and tested for real):
  1. **The table.** A fixed start placement: StageRoot 105 cm ahead along the horizontal gaze and 40 cm below the eye, with a start gaze about 12° down, so the venue lies on the Evening Room coffee table. Chosen so the size, distance and text angles are exactly the ones designed and tested. On glasses the miniature would sit on the real table the wearer looks at (World Query placement, a later build).
  2. **The sky and the street.** Sky view uses a modeled site profile, "Preview · Evening Outdoor" (175 m away, eye height 1.733 m). In the preview a **site mask** hides drones behind the modeled buildings, palms, trees and arch. **The mask exists in the preview only and is disclosed.** On Specs the additive display cannot hide things behind real objects, so the device profile, "Open site" (230 m, eye 1.65 m), uses a skyline reveal instead. Setting the skyline by hand on site is a next step.
  3. **The AI.** Real, not faked: the Lens calls the `choreograph` Edge Function on Snap Cloud, which calls Gemini; the key stays on the server. Only the network is uncertain: if the AI is unavailable, the Lens plays the ready-made Opening show with a clear message.
  4. **The logos.** Logos are uploaded to a private Snap Cloud Storage bucket from a computer; the Lens only reads them (signed in with Snapchat). A strict check accepts only simple SVG paths and rejects anything else with a clear reason. On glasses the same bucket is read; uploading from the glasses is a next step.

## Where things live
- The rule: the show is the centre, the tools stay at its edge, and the designer's eyes never need to leave the show to use them.
- Where the user is looking during the main task: down about 12° at the miniature on the table (layout tolerates ±5°); the console is fully visible a further 8° down.
- **Miniature venue:** on the table, 105 cm ahead and 40 cm below the eye; 40 x 30 cm (a 100 x 75 m site at 1:250); show volume up to 40 cm high. Small enough to take in at a glance, big enough to lean in on one problem. Venue plus show span 23.7 x 24.2° inside the measured 32.3 x 36.6° view.
- **Console:** 24 x 16 cm, below the venue and a little closer (about 97 cm from the eye), its top edge 4 cm in front of the venue's near edge and 3 cm below the venue plane, tilted about 28° toward the eye. It never covers the venue. Centered on the view axis while no card is open.
- **Cards** (safety, compose chooser, Logos gallery, prompt and typing): 23 x 16 cm, opening 0.5 cm to the right of the console in the same row below the venue. When a card opens, the console slides 11.75 cm left (220 ms, smoothstep) so console and card sit centered together under the show; it slides back when the card closes. The card never covers the show. During a safety issue a leader line joins the card to the ring.
- **Sky view:** the show moves from the table to the sky at real scale, above the skyline, as the audience would see it (175 m in the preview, 230 m on a device). Drones keep a constant apparent size (0.15° core), like real distant lights. The ring keeps a 2° visual size at the issue's true depth. The console and cards stay at the table.
- **Off-view chevron:** 2.4 cm at 110 cm, 2.5° inside the edge of the view, pointing toward the show when it is fully out of view.
- **Text:** sized by visual angle, not centimetres: labels and numbers at least 0.68° cap height (about 1.15 cm at the console), weight 500 or more, so it stays readable where it sits.

## Visual language
- Warm light is the show. Cool light is the tool. The designer can always tell what is the design and what is the interface.
- Red is used for safety only, so a red ring always means a real problem.
- All colours and sizes come from tokens, so the panels, text sizes and states stay consistent across every card.
- Text is sized by visual angle (at least 0.68°) so it stays readable on the additive display.

## Hands and input
- **Pinch, plus a pinch-drag on the scrub slider.** No two-hand gestures, no gestures to remember, so a first-time wearer can use it in seconds.
- Main actions, all by pinch: describe a show (Compose), play or pause, fix a safety problem (Respace, Slow down or Fix all · N), switch to Sky view, open the Logos gallery, choose Opening or Celebration. Dragging the scrub knob pauses the show; releasing resumes it.
- At most **6 active targets** at once, so the designer never searches for a control. Primary buttons are at least 3 cm tall (Play 14.6 x 3 cm, the fix button full card width). While a card is open, the controls that do not belong to it recede to 50 % and stop taking input.
- Every pinch answers within 100 ms: a pressed state, a click sound and a state change. No button is silent.
- **Entering the idea:** Compose opens a chooser with three rows: **Sample** (a ready prompt, no typing), **Your idea** (type a prompt) and **Logos** (add a client logo finale). Your idea opens the system keyboard; the designer types one sentence and presses Done. A typed sentence is the fastest way to say exactly what you want in your own words, and it keeps the interaction pinch-only. A counter shows the length; over 280 characters the card says "Trimmed to 280 characters" before sending.
- Voice: none in this version. Typing and Sample do the job.

## When things show
- The rule: the show is the centre, so everything else appears only when it is needed and leaves when it is not.
- **Console:** stays in place below the venue during playback; dims to 50 % after 4 s without hover and comes back when looked at.
- **Safety ring, tone and card:** appear only when a safety problem is found. The show pauses, the ring pulses (1.2 Hz) at the exact spot, a low two-note tone plays from that spot, and the card describes the problem (`Too dense · 0.1 m apart · min 1.5 m`). Red is used for safety only, so a red ring always means a real problem. **There is no dismiss:** the card stays until the problem is fixed, on purpose, because a safety danger should never be hidden. Its only button is the fix.
- **Fixed card:** after a fix the ring ripples green (600 ms), a soft chime plays, and the card reads `Fixed` with the cost (`Closest 1.58 m · 69 of 300 lit`, or `Closest 1.6 m · show +22 s` after Fix all). It says `Fixed` only when the show has zero issues. It stays until the next scene begins, or a scrub or preset change.
- **Partly fixed:** if issues remain, the card reads `Partly fixed · 2 issues left · 0.2 m apart` and never `Fixed`; the ring moves to the worst issue left. It stays until another show loads or Compose is pressed.
- **Status:** the pill always shows the safety state (`Safe · 1.51 m`, the issue count, `Checking…`). Short messages flash in the eyebrow line for 3 s and then go: Sky view, the AI result, a picked logo, and `AI unavailable · playing Opening`. `Logo rejected` with its reason shows on the Logos card for 3 s.
- **Sky view:** pressing Sky lifts the show in two phases over 2 s while it keeps playing: first it rises near the table, then it is pushed out to real scale above the skyline. The miniature venue fades out in the first 0.5 s and back in during the last 0.5 s of the return. A swell plays once from the show when it arrives, and the eyebrow reads `Sky view · 175 m away`. Pressing Sky again reverses the lift from wherever it is, back to the table.
- **If something needs attention out of view:** the conflict tone comes from the problem's direction, and the chevron points to the show when it is fully out of view.

## Done criteria
Each one can be checked in Lens Studio's preview (Preview camera at the start pose in Evening Room; Sky view in Evening Outdoor). Matched to the existing LEAF scenarios.
1. **Compose a show.** Pinch Compose, then Sample (or Your idea, type one sentence, Done). About 300 points of light rise over the miniature venue and form a show. If the AI is unavailable, the eyebrow flashes `AI unavailable · playing Opening` and Opening plays, so a show always plays.
   LEAF: `typed-prompt` (mocked AI), `ai-fallback`, `ai-live` (fail mode), `opening-plays`. **The live Gemini call has no LEAF test** (checked by hand in P4: 3 of 3 valid shows in 4.3 to 7.7 s).
2. **Find a problem.** Pick Celebration. The show pauses at the issue, a pulsing red ring appears at the exact spot, the card reads `Too dense · 0.1 m apart · min 1.5 m`, and the pill shows the issue count instead of Safe.
   LEAF: `celebration-conflict-respace`, `check-hold`.
3. **Fix it with one pinch.** Pinch Respace. The ring ripples green, the card reads `Fixed · Closest 1.58 m · 69 of 300 lit`, and the pill returns to Safe with its closest pass. With several issue groups (for example Opening with the `peaks` logo finale) the one button reads `Fix all · N` and clears them all.
   LEAF: `celebration-conflict-respace`, `fix-all`, `crossfire-slowdown`. `Partly fixed` is covered by `partly-fixed` but needs a dev preset, so a reviewer cannot reach it by clicking.
4. **Switch to Sky view.** Pinch Sky. The miniature fades out, the show rises in two phases and arrives above the skyline at real scale, a swell plays once, and the eyebrow reads `Sky view · 175 m away`. Looking back down at the table, the chevron points up to the show. Pinching Sky again returns to the table.
   LEAF: `sky-view` (Evening Outdoor).
5. **Add a logo.** Compose → Logos. `peaks` is accepted with its dot preview; pinching it makes it the finale of the current show (`Logo · peaks · 106 drones`). `badge` (uses a transform) shows a `Rejected` badge, and pinching it shows `Logo rejected · has a transform` on the card.
   LEAF: `logos` (mocked bucket, no network). Reading the real bucket needs Snapchat sign-in in the preview.

## Out of scope
- Sharing the view with a client or colleague (only the wearer sees the show).
- Voice input.
- Uploading logos from the glasses.
- Setting the skyline by hand on site.
- Finding the real table (World Query placement is a later build).

## Risks and open questions
- **Feel unproven (needs SPECS hardware):** how the sizes, motion and 0.68° text read on the waveguide; console reach by hand; the conflict tone's direction and the swell; typing on the AR keyboard (in the preview, typing comes from the Mac keyboard); how 0.15° drones and a 2° ring read in the sky, and whether 175 m / 230 m feel right; the two-phase lift; whether the chevron is noticed; device CPU and GPU cost.
- The preview site mask is not a device feature; the device skyline reveal (Open site) has not been tried on glasses.
- The start pose and the preview scene are editor settings, not stored in the repo. A reviewer must set the Preview camera to the start pose (Evening Room) and switch to Evening Outdoor for Sky view.
- The live AI depends on the network; the Opening fallback covers it.
- `console-reach-ik` (LEAF) fails about 1 in 3 runs: a harness issue, not the product.

## Build notes for CLAD
- Build for SPECS so it runs and can be demonstrated in Lens Studio's preview. No SPECS device is available.
- Use Spectacles Interaction Kit (SIK) and UI Kit for all interactions, so they work with the mouse in Interactive Preview and with LEAF.
- Build any stand-in exactly as described above, and keep it obvious in the scene.
- Use real-world scale in centimeters. Keep content inside the user's view during the main task.
- The display is additive: black renders as transparent. Don't rely on black or very dark content to be seen; keep text light and readable from where the user stands.
- Get the basic flow working first, then add detail.
- Write LEAF scenarios for each done criterion, run them in preview, and report which pass. Say which criteria have no test.
- Don't record, identify, or follow people.

## After the build: judge it
This part is for you, after CLAD finishes.

1. **Does it work?** Ask your agent which LEAF tests passed and which done criteria have no test.
2. **Walk around it.** Open the preview in Interactive Preview. Use WASD to move, Q and E to go down and up, and right-drag (or hold Shift) to look around. Clicking acts as a pinch. Stand where a user would and look at the task.
3. **Ask the three questions.**
   - Does it use what I'm looking at?
   - Does it put something in my space, where it belongs?
   - Does it free my hands or let me keep my eyes up?
   - Would it be just as good on a phone? If so, what would make it need the glasses?
4. **Check comfort.**
   - Everything I need is in view while I do the task. Nothing sits at the edges, behind me, or stuck to my face.
   - Every control is within reach of someone standing there.
   - Text reads easily from where I stand. No dark UI disappearing.
   - Things show when needed and get out of the way.
5. **Label what you know.** Write "logic proven" next to anything the tests and preview show working, and "feel unproven" next to anything only real glasses could tell you (comfort over time, real hand tracking, real recognition).
6. **Fix with design notes, not code.** Tell your agent what to change in design terms, for example: "Move the step card 15 cm lower and next to the pan. Make the Next button twice as big. Re-run the tests." If a fix takes under a minute, like nudging a panel, do it yourself in the scene.
7. **Submit.** Record a video under 3 minutes of your Lens in the preview, public on YouTube. Make your repo public with your Lens Studio project and this `devpost/` folder. Details are on the hackathon site: https://learn-specs.devpost.com/resources
