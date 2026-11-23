// SKYCUE stroke font (spec v1, section 5): an original single-stroke geometric
// font on a 4 x 6 grid, covering A to Z, 0 to 9, space, "!", "." and "-".
//
// Designed for SKYCUE from scratch, not derived from any existing font. Strokes
// use straight runs and 45 degree chamfers so dots sampled along them stay evenly
// spaced and corners stay crisp when the text is drawn with drones.
//
// Core module: engine-agnostic, no Lens APIs.
//
// Coordinates are grid units: x from 0 (left) to 4 (right), y from 0 (baseline)
// up to 6 (cap height). A stroke is a polyline; a one-point stroke is a single dot.

export type GridPoint = readonly [number, number]
export type Stroke = readonly GridPoint[]
export interface Point2 {
  x: number
  y: number
}

export const GLYPH_WIDTH = 4
export const GLYPH_HEIGHT = 6
/** Monospaced advance: the glyph width plus a 2-unit gap, so letters stay apart as dots. */
export const GLYPH_ADVANCE = 6

const GLYPHS: Readonly<Record<string, readonly Stroke[]>> = {
  " ": [],
  A: [
    [[0, 0], [0, 4], [2, 6], [4, 4], [4, 0]],
    [[0, 2], [4, 2]],
  ],
  B: [
    [[0, 0], [0, 6], [3, 6], [4, 5], [4, 4], [3, 3], [0, 3]],
    [[3, 3], [4, 2], [4, 1], [3, 0], [0, 0]],
  ],
  C: [[[4, 5], [3, 6], [1, 6], [0, 5], [0, 1], [1, 0], [3, 0], [4, 1]]],
  D: [[[0, 0], [0, 6], [2, 6], [4, 4], [4, 2], [2, 0], [0, 0]]],
  E: [
    [[4, 6], [0, 6], [0, 0], [4, 0]],
    [[0, 3], [3, 3]],
  ],
  F: [
    [[4, 6], [0, 6], [0, 0]],
    [[0, 3], [3, 3]],
  ],
  G: [[[4, 5], [3, 6], [1, 6], [0, 5], [0, 1], [1, 0], [3, 0], [4, 1], [4, 3], [2, 3]]],
  H: [
    [[0, 0], [0, 6]],
    [[4, 0], [4, 6]],
    [[0, 3], [4, 3]],
  ],
  I: [
    [[1, 6], [3, 6]],
    [[2, 6], [2, 0]],
    [[1, 0], [3, 0]],
  ],
  J: [[[4, 6], [4, 1], [3, 0], [1, 0], [0, 1], [0, 2]]],
  K: [
    [[0, 0], [0, 6]],
    [[4, 6], [1, 3], [4, 0]],
    [[0, 3], [1, 3]],
  ],
  L: [[[0, 6], [0, 0], [4, 0]]],
  M: [[[0, 0], [0, 6], [2, 4], [4, 6], [4, 0]]],
  N: [[[0, 0], [0, 6], [4, 0], [4, 6]]],
  O: [[[1, 0], [0, 1], [0, 5], [1, 6], [3, 6], [4, 5], [4, 1], [3, 0], [1, 0]]],
  P: [[[0, 0], [0, 6], [3, 6], [4, 5], [4, 4], [3, 3], [0, 3]]],
  Q: [
    [[1, 0], [0, 1], [0, 5], [1, 6], [3, 6], [4, 5], [4, 1], [3, 0], [1, 0]],
    [[2, 2], [4, 0]],
  ],
  R: [
    [[0, 0], [0, 6], [3, 6], [4, 5], [4, 4], [3, 3], [0, 3]],
    [[1, 3], [4, 0]],
  ],
  S: [[[4, 5], [3, 6], [1, 6], [0, 5], [0, 4], [1, 3], [3, 3], [4, 2], [4, 1], [3, 0], [1, 0], [0, 1]]],
  T: [
    [[0, 6], [4, 6]],
    [[2, 6], [2, 0]],
  ],
  U: [[[0, 6], [0, 1], [1, 0], [3, 0], [4, 1], [4, 6]]],
  V: [[[0, 6], [0, 2], [2, 0], [4, 2], [4, 6]]],
  W: [[[0, 6], [0, 0], [2, 2], [4, 0], [4, 6]]],
  X: [
    [[0, 6], [0, 5], [4, 1], [4, 0]],
    [[4, 6], [4, 5], [0, 1], [0, 0]],
  ],
  Y: [
    [[0, 6], [0, 5], [2, 3], [4, 5], [4, 6]],
    [[2, 3], [2, 0]],
  ],
  Z: [[[0, 6], [4, 6], [4, 5], [0, 1], [0, 0], [4, 0]]],
  "0": [[[1, 0], [0, 2], [0, 4], [1, 6], [3, 6], [4, 4], [4, 2], [3, 0], [1, 0]]],
  "1": [
    [[1, 5], [2, 6], [2, 0]],
    [[1, 0], [3, 0]],
  ],
  "2": [[[0, 5], [1, 6], [3, 6], [4, 5], [4, 4], [0, 0], [4, 0]]],
  "3": [
    [[0, 5], [1, 6], [3, 6], [4, 5], [4, 4], [3, 3], [1, 3]],
    [[3, 3], [4, 2], [4, 1], [3, 0], [1, 0], [0, 1]],
  ],
  "4": [[[3, 0], [3, 6], [0, 2], [4, 2]]],
  "5": [[[4, 6], [0, 6], [0, 3], [3, 3], [4, 2], [4, 1], [3, 0], [1, 0], [0, 1]]],
  "6": [[[4, 5], [3, 6], [1, 6], [0, 5], [0, 1], [1, 0], [3, 0], [4, 1], [4, 2], [3, 3], [0, 3]]],
  "7": [[[0, 6], [4, 6], [4, 5], [1, 2], [1, 0]]],
  "8": [
    [
      [1, 3], [0, 4], [0, 5], [1, 6], [3, 6], [4, 5], [4, 4], [3, 3], [1, 3],
      [0, 2], [0, 1], [1, 0], [3, 0], [4, 1], [4, 2], [3, 3],
    ],
  ],
  "9": [[[0, 1], [1, 0], [3, 0], [4, 1], [4, 5], [3, 6], [1, 6], [0, 5], [0, 4], [1, 3], [4, 3]]],
  "!": [
    [[2, 6], [2, 2]],
    [[2, 0]],
  ],
  ".": [[[2, 0]]],
  "-": [[[1, 3], [3, 3]]],
}

/** Every supported character, in sheet order. */
export const STROKE_FONT_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!.- "

/** Returns the strokes for one character (case-insensitive), or null if unsupported. */
export function getGlyph(ch: string): readonly Stroke[] | null {
  const glyph = GLYPHS[ch.toUpperCase()]
  return glyph === undefined ? null : glyph
}

export interface TextLayout {
  /** Strokes in grid units, origin at the bottom-left of the first glyph. */
  strokes: Stroke[]
  /** Overall width in grid units (no trailing gap). */
  width: number
  height: number
  /** Characters that had no glyph and were skipped, so callers can log the change. */
  skipped: string[]
}

/** Lays out a line of text in grid units with a monospaced advance. */
export function layoutText(text: string): TextLayout {
  const strokes: Stroke[] = []
  const skipped: string[] = []
  let cursor = 0
  for (const ch of text) {
    const glyph = getGlyph(ch)
    if (glyph === null) {
      skipped.push(ch)
      continue
    }
    for (const stroke of glyph) {
      strokes.push(stroke.map(([x, y]) => [x + cursor, y] as GridPoint))
    }
    cursor += GLYPH_ADVANCE
  }
  const width = cursor > 0 ? cursor - (GLYPH_ADVANCE - GLYPH_WIDTH) : 0
  return {strokes, width, height: GLYPH_HEIGHT, skipped}
}

/**
 * Samples dots along strokes, keeping every corner. Each segment is split into
 * floor(length / spacing) equal steps (at least one), so steps along a segment
 * are never shorter than `spacing` unless the segment itself is. Points closer
 * than `mergeRatio * spacing` to an earlier point (shared joints, closed loops)
 * are merged. Separation is still verified later by the safety checker.
 */
export function sampleStrokes(strokes: readonly Stroke[], spacing: number, mergeRatio: number = 0.6): Point2[] {
  if (!(spacing > 0)) {
    throw new Error(`[StrokeFont] spacing must be > 0, got ${spacing}`)
  }
  const out: Point2[] = []
  const mergeSq = (mergeRatio * spacing) * (mergeRatio * spacing)
  const push = (x: number, y: number): void => {
    for (const p of out) {
      const dx = p.x - x
      const dy = p.y - y
      if (dx * dx + dy * dy < mergeSq) {
        return
      }
    }
    out.push({x, y})
  }
  for (const stroke of strokes) {
    if (stroke.length === 0) {
      continue
    }
    if (stroke.length === 1) {
      push(stroke[0][0], stroke[0][1])
      continue
    }
    for (let i = 0; i < stroke.length - 1; i++) {
      const [ax, ay] = stroke[i]
      const [bx, by] = stroke[i + 1]
      const length = Math.hypot(bx - ax, by - ay)
      const steps = Math.max(1, Math.floor(length / spacing))
      for (let s = 0; s < steps; s++) {
        const t = s / steps
        push(ax + (bx - ax) * t, ay + (by - ay) * t)
      }
    }
    const [lx, ly] = stroke[stroke.length - 1]
    push(lx, ly)
  }
  return out
}
