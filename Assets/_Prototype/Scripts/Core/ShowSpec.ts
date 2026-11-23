// ShowSpec v1: the show intent, from a preset or from AI (spec v1, section 5).
//
// Core module: types and schema limits only. Validation and clamping arrive with
// the compiler in P2. No Lens APIs.

import {ShowColorName} from "./Tokens"

export const SHOW_SPEC_VERSION = "skycue.show.v1"

/** The fixed scene vocabulary. The AI may only choose from these. */
export type ShapeKind =
  | "ring" // circle outline
  | "sun" // a ring with 12 rays
  | "heart"
  | "star" // 5-point outline
  | "starburst" // radial lines
  | "sphere" // Fibonacci sphere, 3D
  | "spiral" // helix, 3D
  | "wave" // sine ribbon
  | "text"

export const SHAPE_KINDS: readonly ShapeKind[] = [
  "ring",
  "sun",
  "heart",
  "star",
  "starburst",
  "sphere",
  "spiral",
  "wave",
  "text",
]

/** One formation in the show. */
export interface SceneSpec {
  shape: ShapeKind
  /** Required when shape is "text": at most 8 characters from TEXT_CHARSET. */
  text?: string
  /** A show palette name. */
  color: ShowColorName
  /** Formation size in real meters, 20 to 90. */
  sizeM: number
  /** Hold time in seconds, 2 to 10. */
  holdS: number
  /** Transition into this scene in seconds, 2 to 12. */
  transitionS: number
  /** At most 80 characters, explaining the choice to a client. */
  note?: string
  /** Optional: forces the active drone count. By default the count comes from the spacing. */
  drones?: number
}

/** A whole show. Takeoff and landing are added automatically by the compiler. */
export interface ShowSpec {
  version: typeof SHOW_SPEC_VERSION
  title: string
  droneCount: number
  scenes: SceneSpec[]
}

/** Characters the stroke font supports, and so the only ones a text scene may use. */
export const TEXT_CHARSET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 !.-"

/** Schema limits. Every field is validated and clamped against these (P2). */
export const ShowSpecLimits = {
  sizeM: {min: 20, max: 90},
  holdS: {min: 2, max: 10},
  transitionS: {min: 2, max: 12},
  noteMaxChars: 80,
  textMaxChars: 8,
  maxScenes: 6,
} as const
