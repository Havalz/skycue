// Preset shows (spec v1, section 7).
//
// Core module: engine-agnostic, no Lens APIs. The console shows Opening and
// Celebration as chips. Crossfire (dev only, a speed issue) arrives with the
// safety work in P3.

import {SHOW_SPEC_VERSION, type ShowSpec} from "./ShowSpec"

/** 44 s: takeoff 8 s, sun, heart, "HELLO", landing 10 s. Safe; also the AI fallback. */
export const OPENING: ShowSpec = {
  version: SHOW_SPEC_VERSION,
  title: "Opening",
  droneCount: 300,
  scenes: [
    {shape: "sun", color: "gold", sizeM: 50, holdS: 5, transitionS: 8, note: "A warm rise to open the night"},
    {shape: "heart", color: "coral", sizeM: 45, holdS: 5, transitionS: 5, note: "A heart for the people here"},
    {shape: "text", text: "HELLO", color: "sky", sizeM: 70, holdS: 6, transitionS: 5, note: "A clear greeting"},
  ],
}

/**
 * 42 s: takeoff 8 s, sphere, starburst, "2027" with all 300 drones
 * forced, landing 10 s. "2027" is too dense on purpose: the P3 safety check
 * must flag it and Respace must fix it.
 */
export const CELEBRATION: ShowSpec = {
  version: SHOW_SPEC_VERSION,
  title: "Celebration",
  droneCount: 300,
  scenes: [
    {shape: "sphere", color: "white", sizeM: 40, holdS: 4, transitionS: 8, note: "A glowing globe rises"},
    {shape: "starburst", color: "gold", sizeM: 60, holdS: 4, transitionS: 5, note: "It bursts open"},
    {shape: "text", text: "2027", color: "warm", sizeM: 24, holdS: 6, transitionS: 5, drones: 300, note: "The new year"},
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
