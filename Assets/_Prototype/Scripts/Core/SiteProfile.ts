// Sky view: site profiles and the lift, visual-size and skyline-reveal math
// (spec section 13, after the S0 survey, docs/prototype/SKY_VIEW_PLAN.md).
//
// Core module: engine-agnostic, no Lens APIs. Positions here are plain
// {x, y, z} in whatever unit the caller uses (the Lens passes world cm).
// evaluate(), the safety check and every number of the show are untouched:
// Sky view only moves, scales and lights the swarm that the player draws.
//
// World conventions (the Lens Studio world, as measured in S0): +y up, the
// reset preview camera looks along world -Z. A heading is an azimuth in
// degrees from world -Z, positive to the right (toward +X).

import {smoothstep} from "./Tokens"

export interface SiteProfile {
  name: string
  /** Show heading, degrees (0 = world -Z, positive right). null: the user's horizontal facing when Sky is pressed. */
  headingDeg: number | null
  /** Horizontal distance from the eye to the image plane, m. */
  audienceDistanceM: number
  /** Drones below this elevation from the eye are hidden by the skyline, degrees. */
  skylineRevealDeg: number
}

/** The Evening Outdoor preview street (S0 survey: the gap at the end of the street, 230 m, reveal 10.0 deg). */
export const PREVIEW_SITE: SiteProfile = {
  name: "Preview · Evening Outdoor",
  headingDeg: -0.3,
  audienceDistanceM: 230,
  skylineRevealDeg: 10.0,
}

/** Any real site, until a site can be set up on the device: the user's facing, no skyline. */
export const OPEN_SITE: SiteProfile = {
  name: "Open site",
  headingDeg: null,
  audienceDistanceM: 230,
  skylineRevealDeg: 0,
}

/** The preview profile in Lens Studio, "Open site" on a device. */
export function pickSiteProfile(inPreview: boolean): SiteProfile {
  return inPreview ? PREVIEW_SITE : OPEN_SITE
}

/** Sky view constants (spec section 13). */
export const Sky = {
  /** Table to true scale, and back, seconds (smoothstep). */
  liftS: 1.5,
  /** The miniature venue fades out in the first part of the lift, seconds. */
  venueFadeS: 0.5,
  /** Visual size of a drone's bright core in the sky, degrees. */
  dotAngleDeg: 0.15,
  /** Visual diameter of the conflict ring in the sky, degrees (the table ring is about 1.95 deg). */
  ringAngleDeg: 2,
  /** A drone fades in over this band above the skyline reveal angle, degrees. */
  revealBandDeg: 0.5,
  /**
   * Eye height above the ground, m. Measured in the Evening Outdoor preview
   * (S0: 173.3 cm above the street); the profile has no eye height, so every
   * profile uses it. On a device it is an assumption (feel unproven).
   */
  eyeHeightM: 1.733,
} as const

export interface P3 {
  x: number
  y: number
  z: number
}

const DEG = Math.PI / 180

/** Unit horizontal direction of a heading: 0 -> (0, -1) on (x, z), +90 -> (1, 0). */
export function headingDirection(headingDeg: number): {x: number; z: number} {
  const a = headingDeg * DEG
  return {x: Math.sin(a), z: -Math.cos(a)}
}

/** Heading of a horizontal direction (x, z), degrees. */
export function headingOf(x: number, z: number): number {
  return Math.atan2(x, -z) / DEG
}

/**
 * The show origin in the sky (the venue center, on the ground), in the eye's
 * units: `distance` ahead of the eye along the heading, `eyeHeight` below it.
 * The image plane (show z = 0) passes through it and faces the eye.
 */
export function skyAnchor(eye: P3, headingDeg: number, distance: number, eyeHeight: number): P3 {
  const d = headingDirection(headingDeg)
  return {x: eye.x + d.x * distance, y: eye.y - eyeHeight, z: eye.z + d.z * distance}
}

/** Moves the linear lift parameter p toward its target (0 table, 1 sky) by dt / liftS. */
export function stepLift(p: number, target: number, dt: number, liftS: number = Sky.liftS): number {
  const step = Math.max(0, dt) / liftS
  return target >= p ? Math.min(target, p + step) : Math.max(target, p - step)
}

/** The eased lift progress u for a linear parameter p (smoothstep, the theme's motion curve). */
export function liftEase(p: number): number {
  return smoothstep(p)
}

/** Venue opacity at lift parameter p: it fades out over the first venueFadeS seconds (and back in on the way down). */
export function venueOpacity(p: number, liftS: number = Sky.liftS, fadeS: number = Sky.venueFadeS): number {
  return 1 - smoothstep((p * liftS) / fadeS)
}

/** Interpolates two positive values in log space: a at u = 0, b at u = 1, the geometric mean at 0.5. */
export function logLerp(a: number, b: number, u: number): number {
  return Math.exp(Math.log(a) + (Math.log(b) - Math.log(a)) * u)
}

/**
 * A point along the lift, seen from the eye: its direction turns evenly from
 * `from` to `to` (slerp) and its distance moves in log space, like the scale.
 * With scale and distance both in log space the swarm keeps about the same
 * visual size while it flies out (the table venue and the sky show both span
 * about 20 deg), instead of shrinking to a speck halfway.
 */
export function liftPosition(eye: P3, from: P3, to: P3, u: number): P3 {
  const ax = from.x - eye.x
  const ay = from.y - eye.y
  const az = from.z - eye.z
  const bx = to.x - eye.x
  const by = to.y - eye.y
  const bz = to.z - eye.z
  const da = Math.hypot(ax, ay, az)
  const db = Math.hypot(bx, by, bz)
  if (da < 1e-9 || db < 1e-9) {
    return {x: from.x + (to.x - from.x) * u, y: from.y + (to.y - from.y) * u, z: from.z + (to.z - from.z) * u}
  }
  const n0 = {x: ax / da, y: ay / da, z: az / da}
  const n1 = {x: bx / db, y: by / db, z: bz / db}
  const cos = Math.max(-1, Math.min(1, n0.x * n1.x + n0.y * n1.y + n0.z * n1.z))
  const omega = Math.acos(cos)
  let w0 = 1 - u
  let w1 = u
  if (omega > 1e-6) {
    const s = Math.sin(omega)
    w0 = Math.sin((1 - u) * omega) / s
    w1 = Math.sin(u * omega) / s
  }
  let nx = n0.x * w0 + n1.x * w1
  let ny = n0.y * w0 + n1.y * w1
  let nz = n0.z * w0 + n1.z * w1
  const nl = Math.hypot(nx, ny, nz)
  nx /= nl
  ny /= nl
  nz /= nl
  const d = logLerp(da, db, u)
  return {x: eye.x + nx * d, y: eye.y + ny * d, z: eye.z + nz * d}
}

/** World size that subtends `angleDeg` at `distance` (full size, e.g. a diameter). */
export function sizeForAngle(angleDeg: number, distance: number): number {
  return 2 * distance * Math.tan((angleDeg * DEG) / 2)
}

/** Visual angle of a size seen at a distance, degrees. */
export function angleOfSize(size: number, distance: number): number {
  return (2 * Math.atan(size / (2 * distance))) / DEG
}

/**
 * The size to draw at `nowDistance` so the visual angle blends from the
 * table's (tableSize seen at tableDistance) to `skyAngleDeg` as u goes 0 -> 1.
 * At u = 0 and the table distance it is exactly tableSize; at u = 1 it
 * subtends exactly skyAngleDeg at nowDistance.
 */
export function blendedSize(tableSize: number, tableDistance: number, skyAngleDeg: number, nowDistance: number, u: number): number {
  const a0 = angleOfSize(tableSize, tableDistance)
  return sizeForAngle(a0 + (skyAngleDeg - a0) * u, nowDistance)
}

/** Elevation of p above the eye's horizon, degrees. */
export function elevationDeg(eye: P3, p: P3): number {
  return Math.atan2(p.y - eye.y, Math.hypot(p.x - eye.x, p.z - eye.z)) / DEG
}

/**
 * Skyline reveal level of a drone at an elevation: 0 at or below the reveal
 * angle, 1 from `bandDeg` above it, smoothstep between, so drones rise from
 * behind the rooftops instead of popping.
 */
export function revealLevel(elevDeg: number, revealDeg: number, bandDeg: number = Sky.revealBandDeg): number {
  return smoothstep((elevDeg - revealDeg) / bandDeg)
}

/** A drone's LED with the reveal applied at weight w (0 on the table, 1 in the sky). */
export function revealedLed(led: number, level: number, weight: number): number {
  return led * (1 - weight * (1 - level))
}
