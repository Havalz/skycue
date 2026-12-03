// Preset shows (spec v1, section 7).
//
// Core module: engine-agnostic, no Lens APIs. The console shows Opening and
// Celebration as chips. Crossfire is dev only and never appears in the UI.
//
// Takeoff and landing are computed by the compiler from the speed limit, so
// scene 1's transitionS is not used (it stays in the spec only because the
// schema requires it). Transition durations below are chosen so every move
// stays within 5 m/s, measured with tools/core-tests.ts:
//   Opening      Sun -> Heart 15.2 m in 5 s (4.6 m/s), Heart -> HELLO 22.3 m in 8 s (4.2 m/s),
//                HELLO -> logo in 8 s (P6; the logo at 77 m keeps the closest pass at 1.51 m: the
//                65, 66, 71, 72 and 77 m sizes pass, the others in 60 to 80 m cross 1.5 m in that move)
//   Celebration  Sphere -> Starburst 29.5 m in 10 s (4.4 m/s), Starburst -> 2027 36.1 m in 12 s
//                (4.5 m/s; 34.1 m and 4.3 m/s after Respace)

import type {CompileOptions} from "./Compiler"
import {SHOW_SPEC_VERSION, type ShowSpec} from "./ShowSpec"

/**
 * About 96 s: takeoff (computed), sun, heart, "HELLO", the SKYCUE mark (P6), landing
 * (computed). Passes every check; also the AI fallback.
 */
export const OPENING: ShowSpec = {
  version: SHOW_SPEC_VERSION,
  title: "Opening",
  droneCount: 300,
  scenes: [
    {shape: "sun", color: "gold", sizeM: 50, holdS: 5, transitionS: 8, note: "A warm rise to open the night"},
    {shape: "heart", color: "coral", sizeM: 45, holdS: 5, transitionS: 5, note: "A heart for the people here"},
    {shape: "text", text: "HELLO", color: "warm", sizeM: 70, holdS: 6, transitionS: 8, note: "A clear greeting"},
    {shape: "logo", color: "gold", sizeM: 77, holdS: 6, transitionS: 8, note: "The SKYCUE mark to close the night"},
  ],
}

/**
 * About 84 s: takeoff (computed), sphere, starburst, "2027" with all 300
 * drones forced, landing (computed). "2027" is too dense on purpose: the
 * safety check must flag it (density only) and Respace must fix it.
 */
export const CELEBRATION: ShowSpec = {
  version: SHOW_SPEC_VERSION,
  title: "Celebration",
  droneCount: 300,
  scenes: [
    {shape: "sphere", color: "white", sizeM: 40, holdS: 4, transitionS: 8, note: "A glowing globe rises"},
    {shape: "starburst", color: "gold", sizeM: 60, holdS: 4, transitionS: 10, note: "It bursts open"},
    {shape: "text", text: "2027", color: "warm", sizeM: 24, holdS: 6, transitionS: 12, drones: 300, note: "The new year"},
  ],
}

export const PRESETS = {
  opening: OPENING,
  celebration: CELEBRATION,
} as const

export type PresetId = keyof typeof PRESETS

/** Console order. */
export const PRESET_IDS: readonly PresetId[] = ["opening", "celebration"]

/**
 * Dev only (behind the DEV flag): a ring on the left moves to a ring on the
 * right, 80 m in 2 s, so the transition is far too fast and Slow down must fix
 * it. 40 drones, all in the rings: with spare drones the optimal assignment
 * would relay through the reserve layer instead of flying the full 80 m.
 */
export const CROSSFIRE: ShowSpec = {
  version: SHOW_SPEC_VERSION,
  title: "Crossfire",
  droneCount: 40,
  scenes: [
    {shape: "ring", color: "white", sizeM: 30, holdS: 3, transitionS: 8, drones: 40, note: "Left"},
    {shape: "ring", color: "white", sizeM: 30, holdS: 3, transitionS: 2, drones: 40, note: "Right, 80 m in 2 s"},
  ],
}

/** Crossfire's ring centers: 40 m left and right of the venue center. */
export const CROSSFIRE_OPTIONS: CompileOptions = {
  sceneOffsetsM: [
    {x: -40, y: 0, z: 0},
    {x: 40, y: 0, z: 0},
  ],
}

/**
 * Crossfire with the optimal assignment turned off (the spec's toggle): paths
 * cross, so the separation sampler must find density issues in the moves.
 */
export const CROSSFIRE_NAIVE_OPTIONS: CompileOptions = {...CROSSFIRE_OPTIONS, assignment: "reversed"}

/**
 * Dev only: a 5-scene, 300-drone show for the compile benchmark (spec P2:
 * propose moving compilation to the Edge Function if this takes over 1.5 s).
 * It mixes outline, 3D and text shapes. Never shown in the console.
 */
export const BENCHMARK_FIVE_SCENES: ShowSpec = {
  version: SHOW_SPEC_VERSION,
  title: "Benchmark",
  droneCount: 300,
  scenes: [
    {shape: "ring", color: "sky", sizeM: 60, holdS: 3, transitionS: 8},
    {shape: "star", color: "gold", sizeM: 60, holdS: 3, transitionS: 6},
    {shape: "spiral", color: "violet", sizeM: 70, holdS: 3, transitionS: 6},
    {shape: "wave", color: "mint", sizeM: 80, holdS: 3, transitionS: 6},
    {shape: "text", text: "SKYCUE", color: "warm", sizeM: 76, holdS: 3, transitionS: 6},
  ],
}
