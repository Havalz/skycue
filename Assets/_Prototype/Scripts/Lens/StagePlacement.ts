// StagePlacement (spec v1, section 4; distance updated after the P1 fit check).
//
// Places StageRoot once at start: 105 cm ahead along the user's horizontal gaze
// and 40 cm below eye height, facing the user. The start view is a gaze about
// 12 degrees down onto the venue, like looking at a tabletop model. This fixed pose is for the
// Lens Studio preview, whose interactive scene has no queryable depth; a later
// on-device build places the stage on a real table with World Query.
//
// StageRoot local axes match show space (Core/Venue.ts): +x to the user's
// right, +y up, +z toward the user.

/** Start pose offsets, cm. Exported so venue line art can face the start viewpoint. */
export const STAGE_AHEAD_CM = 105
export const STAGE_BELOW_EYE_CM = 40

/** The start viewpoint (eye) in StageRoot local space, cm. */
export const START_VIEWPOINT_LOCAL = {x: 0, y: STAGE_BELOW_EYE_CM, z: STAGE_AHEAD_CM}

const TAG = "[StagePlacement]"

@component
export class StagePlacement extends BaseScriptComponent {
  /** The camera whose start pose defines the user's eye and gaze. */
  @input camera: SceneObject

  private placed = false
  private readonly placedCallbacks: Array<() => void> = []

  onAwake(): void {
    // The camera pose is first valid on the first update, not at awake.
    const update = this.createEvent("UpdateEvent")
    update.bind(() => {
      if (this.placed) {
        return
      }
      this.place()
      update.enabled = false
    })
  }

  /** True once StageRoot has its start pose. */
  get isPlaced(): boolean {
    return this.placed
  }

  /** Runs `cb` once StageRoot is placed (immediately if it already is). */
  onPlaced(cb: () => void): void {
    if (this.placed) {
      cb()
    } else {
      this.placedCallbacks.push(cb)
    }
  }

  private place(): void {
    const cam = this.camera.getTransform()
    const eye = cam.getWorldPosition()
    // The camera looks along its local -z, which is Transform.back.
    const gaze = cam.back
    let flat = new vec3(gaze.x, 0, gaze.z)
    if (flat.length < 1e-4) {
      // Looking straight up or down: fall back to the camera's up vector projected flat.
      const up = cam.up
      flat = new vec3(-up.x, 0, -up.z)
    }
    flat = flat.normalize()

    const position = eye.add(flat.uniformScale(STAGE_AHEAD_CM)).add(new vec3(0, -STAGE_BELOW_EYE_CM, 0))
    // +z of StageRoot points back at the user.
    const rotation = quat.lookAt(flat.uniformScale(-1), vec3.up())

    const t = this.getSceneObject().getTransform()
    t.setWorldPosition(position)
    t.setWorldRotation(rotation)
    this.placed = true
    print(
      `${TAG} placed at (${position.x.toFixed(1)}, ${position.y.toFixed(1)}, ${position.z.toFixed(1)}) cm; ` +
        `eye (${eye.x.toFixed(1)}, ${eye.y.toFixed(1)}, ${eye.z.toFixed(1)})`,
    )
    for (const cb of this.placedCallbacks.splice(0)) {
      cb()
    }
  }
}
