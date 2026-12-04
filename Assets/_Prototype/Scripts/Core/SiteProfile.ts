// Sky view: site profiles and the lift, visual-size and skyline-reveal math
// (spec section 13, after the S0 survey, docs/prototype/SKY_VIEW_PLAN.md).
//
// Core module: engine-agnostic, no Lens APIs. Positions here are plain
// {x, y, z} in whatever unit the caller uses (the Lens passes world cm).
// evaluate(), the safety check and every number of the show are untouched:
// Sky view only moves, scales and lights the swarm that the player draws.
//
// S4: the preview profile carries a site mask (Core/SiteMask) that replaces the
// single reveal angle there; skyVisibility() picks the mask or the angle.
//
// World conventions (the Lens Studio world, as measured in S0): +y up, the
// reset preview camera looks along world -Z. A heading is an azimuth in
// degrees from world -Z, positive to the right (toward +X).

import {type SiteMask, decodeSiteMask, siteMaskLevel} from "./SiteMask"
import {PREVIEW_SITE_MASK_BAKED} from "./SiteMaskBaked"
import {smoothstep} from "./Tokens"

export interface SiteProfile {
  name: string
  /** Show heading, degrees (0 = world -Z, positive right). null: the user's horizontal facing when Sky is pressed. */
  headingDeg: number | null
  /** Horizontal distance from the eye to the image plane, m. */
  audienceDistanceM: number
  /** Drones below this elevation from the eye are hidden by the skyline, degrees. Used only when there is no site mask. */
  skylineRevealDeg: number
  /** Eye height above the show's ground (the street), m. On a device it is an assumption until world placement. */
  eyeHeightM: number
  /**
   * S4: the site mask (sky or modeled object by direction from the eye), which
   * replaces the single reveal angle. Preview only: it hides drones behind the
   * preview's modeled objects. null on a device, where the additive display
   * cannot hide drones behind distant real objects.
   */
  siteMask: SiteMask | null
}

/**
 * The Evening Outdoor preview street (S0 survey: the gap at the end of the street; S4: the site mask
 * baked from the S3 sky map; S5: the audience moved closer, from 230 m at -0.3 deg to 175 m at +0.5 deg,
 * so the 60 m formation center sits at 18.4 deg, above the two far palm crowns in the gap, 16.6 deg).
 * The S0 reveal angle 10.0 deg stays for reference; the mask replaces it.
 */
export const PREVIEW_SITE: SiteProfile = {
  name: "Preview · Evening Outdoor",
  headingDeg: 0.5,
  audienceDistanceM: 175,
  skylineRevealDeg: 10.0,
  /** S0: the reset camera is 173.3 cm above the street. */
  eyeHeightM: 1.733,
  siteMask: decodeSiteMask(PREVIEW_SITE_MASK_BAKED),
}

/** Any real site, until a site can be set up on the device: the user's facing, no skyline, no mask. */
export const OPEN_SITE: SiteProfile = {
  name: "Open site",
  headingDeg: null,
  audienceDistanceM: 230,
  skylineRevealDeg: 0,
  /** A standing adult (S2 decision). */
  eyeHeightM: 1.65,
  siteMask: null,
}

/** The preview profile in Lens Studio, "Open site" on a device. */
export function pickSiteProfile(inPreview: boolean): SiteProfile {
  return inPreview ? PREVIEW_SITE : OPEN_SITE
}

/** Sky view constants (spec section 13). */
export const Sky = {
  /** Table to true scale, and back, seconds: two phases, smoothstep in each (S2). */
  liftS: 2.0,
  /** Phase 1 (rise) share of the lift; phase 2 (push out) is the rest. */
  riseShare: 0.5,
  /** Phase 1 ends with the swarm this far from the eye, m ("a few meters"): closer than any rooftop. */
  nearM: 3,
  /**
   * The skyline reveal runs over this share of phase 2, from its start, so it is complete
   * while the swarm is still near: at half of phase 2 it is sqrt(nearM x distance) away (22.9 m
   * at the preview's 175 m, 26.3 m at 230 m), inside the nearest rooftops of the preview street
   * (about 38 m, S0 parallax).
   */
  revealShareOfPushOut: 0.5,
  /** The miniature venue fades out in the first part of the lift, seconds. */
  venueFadeS: 0.5,
  /** Visual size of a drone's bright core in the sky, degrees. */
  dotAngleDeg: 0.15,
  /** Visual diameter of the conflict ring in the sky, degrees (the table ring is about 1.95 deg). */
  ringAngleDeg: 2,
  /** A drone fades in over this band above the skyline reveal angle, degrees. */
  revealBandDeg: 0.5,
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

/** Unit vector and length of v. */
function unit(v: P3): {n: P3; len: number} {
  const len = Math.hypot(v.x, v.y, v.z)
  return {n: len > 1e-12 ? {x: v.x / len, y: v.y / len, z: v.z / len} : {x: 0, y: 0, z: -1}, len}
}

/** Even turn (slerp) between two unit vectors. */
function slerpDir(a: P3, b: P3, u: number): P3 {
  const cos = Math.max(-1, Math.min(1, a.x * b.x + a.y * b.y + a.z * b.z))
  const omega = Math.acos(cos)
  let w0 = 1 - u
  let w1 = u
  if (omega > 1e-6) {
    const s = Math.sin(omega)
    w0 = Math.sin((1 - u) * omega) / s
    w1 = Math.sin(u * omega) / s
  }
  return unit({x: a.x * w0 + b.x * w1, y: a.y * w0 + b.y * w1, z: a.z * w0 + b.z * w1}).n
}

/** The two phases of the lift at linear parameter p: each eased with smoothstep, and phase 2's linear progress. */
export interface LiftPhases {
  /** Phase 1 (rise), eased 0..1. */
  rise: number
  /** Phase 2 (push out), eased 0..1. */
  out: number
  /** Phase 2, linear 0..1. */
  outLinear: number
}

export function liftPhases(p: number, riseShare: number = Sky.riseShare): LiftPhases {
  const outLinear = Math.max(0, Math.min(1, (p - riseShare) / (1 - riseShare)))
  return {rise: smoothstep(p / riseShare), out: smoothstep(outLinear), outLinear}
}

/** Skyline reveal weight at lift parameter p: 0 through phase 1, smoothstep over the first part of phase 2. */
export function liftRevealWeight(p: number, riseShare: number = Sky.riseShare, share: number = Sky.revealShareOfPushOut): number {
  return smoothstep(liftPhases(p, riseShare).outLinear / share)
}

/** The swarm origin's place and scale at one point of the lift. */
export interface LiftPose {
  position: P3
  /** Uniform scale of the swarm (world units per show unit). */
  scale: number
  /** Distance of the origin from the eye. */
  distance: number
  /** Phase 1 eased progress (for the rotation, which turns to the sky pose in phase 1). */
  rise: number
}

/**
 * The two-phase lift (S2), seen from the eye. The swarm origin is placed by
 * direction, distance and angular scale (scale / distance, which sets the
 * visual size):
 *   phase 1 (rise)      the direction turns evenly from the table's to the sky
 *                       anchor's, the distance moves in log space from the
 *                       table's to `near`, and the angular scale moves in log
 *                       space from the table's to the sky's;
 *   phase 2 (push out)  the direction and the angular scale stay at the sky's
 *                       and the distance moves in log space from `near` to the
 *                       anchor's. Scale is proportional to distance, so every
 *                       point of the show slides out along its own view ray and
 *                       the image does not change: the swarm keeps its final
 *                       elevation and angular size and only its depth grows.
 * The return runs the same path in reverse.
 */
export function liftPose(eye: P3, tableOrigin: P3, tableScale: number, skyOrigin: P3, skyScale: number, near: number, p: number): LiftPose {
  const ph = liftPhases(p)
  const t = unit({x: tableOrigin.x - eye.x, y: tableOrigin.y - eye.y, z: tableOrigin.z - eye.z})
  const s = unit({x: skyOrigin.x - eye.x, y: skyOrigin.y - eye.y, z: skyOrigin.z - eye.z})
  const kTable = tableScale / t.len
  const kSky = skyScale / s.len
  let dir: P3
  let distance: number
  let k: number
  if (ph.out <= 0) {
    dir = slerpDir(t.n, s.n, ph.rise)
    distance = logLerp(t.len, near, ph.rise)
    k = logLerp(kTable, kSky, ph.rise)
  } else {
    dir = s.n
    distance = logLerp(near, s.len, ph.out)
    k = kSky
  }
  return {
    position: {x: eye.x + dir.x * distance, y: eye.y + dir.y * distance, z: eye.z + dir.z * distance},
    scale: k * distance,
    distance,
    rise: ph.rise,
  }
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

/**
 * How much of a drone shows from the eye in a direction (azimuth as a heading,
 * elevation above the horizon, degrees), 0..1. With a site mask (the preview
 * profile, S4): hidden on the mask's object cells, with a soft edge of 0.3 deg
 * on the sky side. Without one (a device): the skyline reveal by elevation.
 */
export function skyVisibility(site: SiteProfile, azDeg: number, elDeg: number): number {
  return site.siteMask ? siteMaskLevel(site.siteMask, azDeg, elDeg) : revealLevel(elDeg, site.skylineRevealDeg)
}

/** A drone's LED with the reveal applied at weight w (0 on the table, 1 in the sky). */
export function revealedLed(led: number, level: number, weight: number): number {
  return led * (1 - weight * (1 - level))
}
