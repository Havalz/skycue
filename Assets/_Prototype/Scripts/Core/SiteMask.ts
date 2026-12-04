// Site mask (spec section 13, S4): which directions from one eye position are
// sky and which are modeled objects (buildings, palms, trees, the arch), as an
// angular grid. Only the "Preview · Evening Outdoor" profile has one, baked
// from the S3 sky map (Core/SiteMaskBaked.ts, tools/bake-site-mask.py). In the
// preview it hides drones behind the modeled objects, as real objects would
// hide a real show from that audience position. It is a preview disclosure,
// not a device feature: on Specs the additive display cannot hide drones
// behind distant real objects, so a device uses the skyline reveal angle.
//
// Core module: engine-agnostic, no Lens APIs. Angles in degrees: azimuth 0 =
// world -Z, positive right (as headings); elevation above the eye's horizon.

import {smoothstep} from "./Tokens"

/** The baked form: run-length encoded rows (see SiteMaskBaked.ts). */
export interface BakedSiteMask {
  name: string
  pxPerDeg: number
  /** Azimuth of the left edge of column 0, degrees. */
  azMinDeg: number
  /** Elevation of the top edge of row 0, degrees. */
  elMaxDeg: number
  cols: number
  rows: number
  /** Object cell count, a checksum for the decoder. */
  objectCells: number
  runs: string
}

export interface SiteMask {
  name: string
  pxPerDeg: number
  azMinDeg: number
  elMaxDeg: number
  cols: number
  rows: number
  /** 1 = object, 0 = sky; row-major, row 0 at the top. */
  cells: Uint8Array
}

/** Width of the soft edge on the sky side of every object, degrees (S4). */
export const MASK_SOFT_EDGE_DEG = 0.3

const DEG = Math.PI / 180

/** Decodes the baked run-length rows. Throws if the data does not match its header. */
export function decodeSiteMask(b: BakedSiteMask): SiteMask {
  const cells = new Uint8Array(b.cols * b.rows)
  const rows = b.runs.split(",")
  if (rows.length !== b.rows) {
    throw new Error(`site mask ${b.name}: ${rows.length} rows, expected ${b.rows}`)
  }
  let objects = 0
  for (let r = 0; r < b.rows; r++) {
    const runs = rows[r].split(".")
    let c = 0
    let value = 0
    for (const run of runs) {
      const n = parseInt(run, 36)
      for (let i = 0; i < n; i++) {
        cells[r * b.cols + c + i] = value
      }
      if (value === 1) {
        objects += n
      }
      c += n
      value = 1 - value
    }
    if (c !== b.cols) {
      throw new Error(`site mask ${b.name}: row ${r} has ${c} cells, expected ${b.cols}`)
    }
  }
  if (objects !== b.objectCells) {
    throw new Error(`site mask ${b.name}: ${objects} object cells, expected ${b.objectCells}`)
  }
  return {name: b.name, pxPerDeg: b.pxPerDeg, azMinDeg: b.azMinDeg, elMaxDeg: b.elMaxDeg, cols: b.cols, rows: b.rows, cells}
}

/** Wraps an azimuth to -180..180 degrees. */
export function wrapAzimuth(az: number): number {
  return ((((az + 180) % 360) + 360) % 360) - 180
}

/**
 * Cell (row, col) is an object. Outside the map: rows above the top are sky
 * (the survey's coverage ceiling is 46.8 deg); everything else (below the
 * bottom, or left or right of the surveyed azimuths) counts as an object.
 */
export function isObjectCell(m: SiteMask, row: number, col: number): boolean {
  if (row < 0) {
    return false
  }
  if (row >= m.rows || col < 0 || col >= m.cols) {
    return true
  }
  return m.cells[row * m.cols + col] === 1
}

/** The cell a direction falls in (fractional grid coordinates: x along azimuth, y down from the top). */
function gridOf(m: SiteMask, azDeg: number, elDeg: number): {x: number; y: number} {
  return {x: (wrapAzimuth(azDeg) - m.azMinDeg) * m.pxPerDeg, y: (m.elMaxDeg - elDeg) * m.pxPerDeg}
}

/** The direction falls on an object cell. */
export function isObjectAt(m: SiteMask, azDeg: number, elDeg: number): boolean {
  const g = gridOf(m, azDeg, elDeg)
  return isObjectCell(m, Math.floor(g.y), Math.floor(g.x))
}

/**
 * Angular distance from a direction to the nearest object cell, degrees, up to
 * `maxDeg` (returns maxDeg when nothing is that close). 0 on an object cell.
 * Cells are squares in azimuth and elevation; an azimuth difference counts
 * cos(elevation) as much as an elevation difference, as on the sphere.
 */
export function distanceToObjectDeg(m: SiteMask, azDeg: number, elDeg: number, maxDeg: number): number {
  const g = gridOf(m, azDeg, elDeg)
  const row = Math.floor(g.y)
  const col = Math.floor(g.x)
  if (isObjectCell(m, row, col)) {
    return 0
  }
  const azScale = Math.max(1e-3, Math.cos(elDeg * DEG))
  const reachY = Math.ceil(maxDeg * m.pxPerDeg)
  const reachX = Math.ceil((maxDeg * m.pxPerDeg) / azScale)
  let best = maxDeg * maxDeg
  for (let r = row - reachY; r <= row + reachY; r++) {
    // Distance from the point to the cell's square, per axis, in degrees.
    const dy = (r < row ? g.y - (r + 1) : r > row ? r - g.y : 0) / m.pxPerDeg
    if (dy * dy >= best) {
      continue
    }
    for (let c = col - reachX; c <= col + reachX; c++) {
      if (!isObjectCell(m, r, c)) {
        continue
      }
      const dx = ((c < col ? g.x - (c + 1) : c > col ? c - g.x : 0) / m.pxPerDeg) * azScale
      const d2 = dx * dx + dy * dy
      if (d2 < best) {
        best = d2
      }
    }
  }
  return Math.sqrt(best)
}

/**
 * How much of a drone shows in this direction, 0..1: 0 on an object cell,
 * rising with smoothstep over `softDeg` of sky away from the nearest object,
 * 1 beyond. The soft edge lies wholly on the sky side, so a drone over an
 * object is fully hidden and one passing behind an edge fades instead of
 * popping.
 */
export function siteMaskLevel(m: SiteMask, azDeg: number, elDeg: number, softDeg: number = MASK_SOFT_EDGE_DEG): number {
  if (softDeg <= 0) {
    return isObjectAt(m, azDeg, elDeg) ? 0 : 1
  }
  return smoothstep(distanceToObjectDeg(m, azDeg, elDeg, softDeg) / softDeg)
}
