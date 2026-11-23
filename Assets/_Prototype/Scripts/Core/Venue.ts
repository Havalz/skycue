// Sample venue and show space (spec v1, section 4).
//
// Core module: engine-agnostic, no Lens APIs. Show math works in real meters;
// the Lens scene works in centimeters at 1:250 (1 m real = 0.4 cm).
//
// Show space axes (meters), origin at the venue center on the ground:
//   x  to the right as seen from the audience
//   y  altitude
//   z  toward the audience (the near edge is +z, the far edge is -z)
// The image plane is vertical through the venue center (z = 0) and faces +z.

export interface Vec3M {
  x: number
  y: number
  z: number
}

/** Scene scale: centimeters in the Lens per real meter. 1:250. */
export const CM_PER_M = 0.4

export const Venue = {
  /** Venue footprint, real meters (40 x 30 cm in the Lens). */
  widthM: 100,
  depthM: 75,
  /** Faint reference grid spacing. */
  gridM: 10,

  /** Launch pad: 20 x 15 drones at 3 m spacing = 300 drones. */
  pad: {
    cols: 20,
    rows: 15,
    spacingM: 3,
    /** Pad center along z. Slightly behind the image plane, away from the audience. */
    centerZM: -8,
    /** Outline margin around the outer drones. */
    marginM: 1.5,
  },

  /** Simple stage block between the pad and the audience. */
  stage: {
    widthM: 24,
    depthM: 6,
    heightM: 3,
    centerZM: 20,
  },

  /** Dashed audience arc near the near edge, concave toward the show. */
  audience: {
    centerZM: -8,
    radiusM: 42,
    /** Half angle of the arc, degrees from straight ahead (+z). */
    halfAngleDeg: 42,
    dashM: 2.4,
    gapM: 1.6,
  },

  /** Image plane and flight envelope (spec section 4). Altitude cap 100 m since P1b; formations are centered at 60 m so an 80 m formation spans 20 to 100 m. */
  imagePlaneZM: 0,
  formationCenterAltM: 60,
  altitudeMinM: 20,
  altitudeMaxM: 100,
  geofenceMarginM: 10,

  /** Reserve layer: unused drones park 10 m behind the image plane at 40 m, LEDs off. */
  reserve: {
    behindM: 10,
    altitudeM: 40,
  },

  /** Show volume for the fit check: 100 m wide (40 cm) and up to the altitude cap, 100 m (40 cm). */
  showVolume: {
    widthM: 100,
    heightM: 100,
  },
} as const

/** Default drone count: one per pad slot. */
export const PAD_DRONE_COUNT = Venue.pad.cols * Venue.pad.rows

/**
 * Launch pad slots in show space (meters, on the ground), row by row from the far
 * row to the near row. Counts above the pad size extend the grid with extra rows
 * at the same spacing.
 */
export function padPositions(count: number = PAD_DRONE_COUNT): Vec3M[] {
  const {cols, spacingM, centerZM} = Venue.pad
  const rows = Math.max(1, Math.ceil(count / cols))
  const out: Vec3M[] = []
  const x0 = -((cols - 1) * spacingM) / 2
  const z0 = centerZM - ((rows - 1) * spacingM) / 2
  for (let i = 0; i < count; i++) {
    const c = i % cols
    const r = Math.floor(i / cols)
    out.push({x: x0 + c * spacingM, y: 0, z: z0 + r * spacingM})
  }
  return out
}

/** Pad outline corners (meters), including the margin. */
export function padOutline(): {minX: number; maxX: number; minZ: number; maxZ: number} {
  const {cols, rows, spacingM, centerZM, marginM} = Venue.pad
  const halfW = ((cols - 1) * spacingM) / 2 + marginM
  const halfD = ((rows - 1) * spacingM) / 2 + marginM
  return {minX: -halfW, maxX: halfW, minZ: centerZM - halfD, maxZ: centerZM + halfD}
}

/** Meters to Lens centimeters. */
export function toCm(m: number): number {
  return m * CM_PER_M
}
