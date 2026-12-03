// LEAF scenario "console-reach-ik" (P2): an inverse-kinematics arm reaches for
// play/pause the way a user would. The trigger itself is the reachability
// check; the log records whether the reach was direct or a far-field ray.
//
// P6: the run also prints the reach geometry (eye, gaze pitch, the IK shoulder,
// PlayPause, distances and the head angle to it) and, during the reach, what
// the IK ray hit and how close the wrist came, so a failure says whether the
// hand started from the wrong pose (harness) or the console is out of reach
// (product). LEAF's IK shoulder is 37 cm below the eye and 20 cm to the right
// (Leaf.lspkg IKSolver/ArmModel.ts); its wrist reaches 67.5 cm.
//
// P6 fix (harness): the reach starts from the start pose of spec section 4.
// StagePlacement ignores the camera pitch, so a Preview 1 camera left at the
// -20 deg screenshot gaze still places the stage correctly but hands LEAF a head
// at -20 deg, from which its IK arm never leaves rest (P5f failures, reproduced
// in P6: 2 of 2). The scenario checks the eye against StageRoot (105 cm ahead,
// 40 cm below) and sets the simulated head to the -12 deg start gaze, keeping
// its yaw, before it reaches. The editor camera pose is not changed.

import {createIKInteractor} from "Leaf.lspkg/Interactors/interactor/ik/visualizer/BitmojiAvatar"
import {findInteractableByName} from "Leaf.lspkg/Interactors/InteractableUtils"
import {Scenario} from "Leaf.lspkg/Scenarios/scenario/Scenario"
import {expect} from "Leaf.lspkg/Utils/common/Expect"
import {findSceneObjectByName, nextFrame, sleep} from "Leaf.lspkg/Utils/common/Utils"
import {InteractorInputType} from "InteractionKit.lspkg/Core/Interactor/Interactor"
import {IK} from "InteractionKit.lspkg/IK"
import {STAGE_AHEAD_CM, STAGE_BELOW_EYE_CM} from "../../_Prototype/Scripts/Lens/StagePlacement"
import {CONTROL, ready} from "./ConsoleRig"

const TAG = "[LEAF console-reach-ik]"
/** Spec section 4 start gaze, degrees (negative = down). Same as FitCheck's START_GAZE_PITCH_DEG. */
const START_GAZE_PITCH_DEG = -12
/** LEAF ArmModel constants (cm). */
const NECK_BELOW_EYE_CM = 37
const SHOULDER_LATERAL_CM = 20
const WRIST_MAX_REACH_CM = 67.5

function fmt(v: vec3): string {
  return `(${v.x.toFixed(1)}, ${v.y.toFixed(1)}, ${v.z.toFixed(1)})`
}

/** Pitch of a camera's view direction in degrees, negative = looking down. */
function pitchDeg(t: Transform): number {
  const gaze = t.back
  return Math.asin(Math.max(-1, Math.min(1, gaze.y))) * MathUtils.RadToDeg
}

/** Shoulder of LEAF's right IK arm for a head at `eye` with right axis `right`. */
function shoulderFor(eye: vec3, right: vec3): vec3 {
  const flatRight = new vec3(right.x, 0, right.z).normalize()
  return new vec3(eye.x, eye.y - NECK_BELOW_EYE_CM, eye.z).add(flatRight.uniformScale(SHOULDER_LATERAL_CM))
}

export interface ReachGeometry {
  eye: vec3
  pitch: number
  shoulder: vec3
  target: vec3
  eyeToTarget: number
  shoulderToTarget: number
  headAngleToTarget: number
}

export function reachGeometry(camera: Transform, target: vec3): ReachGeometry {
  const eye = camera.getWorldPosition()
  const shoulder = shoulderFor(eye, camera.right)
  const toTarget = target.sub(eye).normalize()
  const headAngle = Math.acos(Math.max(-1, Math.min(1, camera.back.dot(toTarget)))) * MathUtils.RadToDeg
  return {
    eye,
    pitch: pitchDeg(camera),
    shoulder,
    target,
    eyeToTarget: target.distance(eye),
    shoulderToTarget: target.distance(shoulder),
    headAngleToTarget: headAngle,
  }
}

@component
export class ConsoleReachIKScenario extends Scenario {
  async run(): Promise<void> {
    const r = await ready()
    const ik = createIKInteractor()
    const play = findInteractableByName(CONTROL.play, undefined, true)
    if (!play) {
      throw new Error("PlayPause not found")
    }
    const cameraObj = findSceneObjectByName("Camera Object")
    if (!cameraObj) {
      throw new Error("Camera Object not found")
    }
    const camera = cameraObj.getTransform()
    const stage = findSceneObjectByName("StageRoot")
    if (!stage) {
      throw new Error("StageRoot not found")
    }

    // The eye must be where StagePlacement placed the stage from: 105 cm ahead, 40 cm below.
    const eye0 = camera.getWorldPosition()
    const toStage = stage.getTransform().getWorldPosition().sub(eye0)
    const aheadCm = new vec3(toStage.x, 0, toStage.z).length
    expect(Math.abs(aheadCm - STAGE_AHEAD_CM) < 0.5).toBe(true)
    expect(Math.abs(-toStage.y - STAGE_BELOW_EYE_CM) < 0.5).toBe(true)

    // Put the simulated head on the start gaze (the editor camera may hold a screenshot pitch).
    // Device tracking rewrites the camera from the editor pose every frame, so it is paused
    // for this run; LEAF resets the Lens before every scenario, which restores it.
    const tracking = cameraObj.getComponent("Component.DeviceTracking")
    if (tracking) {
      tracking.enabled = false
    }
    const pitchBefore = pitchDeg(camera)
    const flatGaze = new vec3(camera.back.x, 0, camera.back.z).normalize()
    const p = START_GAZE_PITCH_DEG * MathUtils.DegToRad
    const gaze = flatGaze.uniformScale(Math.cos(p)).add(new vec3(0, Math.sin(p), 0))
    camera.setWorldRotation(quat.lookAt(gaze.uniformScale(-1), vec3.up()))
    await nextFrame()
    print(
      `${TAG} start pose: eye ${aheadCm.toFixed(1)} cm behind and ${(-toStage.y).toFixed(1)} cm above StageRoot; ` +
        `head pitch ${pitchBefore.toFixed(1)} -> ${pitchDeg(camera).toFixed(1)} deg (device tracking paused: ${tracking ? "yes" : "no component"})`,
    )
    expect(Math.abs(pitchDeg(camera) - START_GAZE_PITCH_DEG) < 0.5).toBe(true)

    const g = reachGeometry(camera, play.getSceneObject().getTransform().getWorldPosition())
    print(
      `${TAG} start: eye ${fmt(g.eye)} pitch ${g.pitch.toFixed(1)} deg; StageRoot ${fmt(stage.getTransform().getWorldPosition())}; ` +
        `IK shoulder ${fmt(g.shoulder)}; PlayPause ${fmt(g.target)}; eye->PlayPause ${g.eyeToTarget.toFixed(1)} cm; ` +
        `shoulder->PlayPause ${g.shoulderToTarget.toFixed(1)} cm (wrist reach ${WRIST_MAX_REACH_CM}); ` +
        `head angle to PlayPause ${g.headAngleToTarget.toFixed(1)} deg`,
    )

    // Watch the reach: what the IK hand's ray hits, and how close the wrist comes.
    const sik = IK.InteractionManager.getInteractorsByType(InteractorInputType.RightHand)[0] as any
    const hits: {[name: string]: number} = {}
    let closestWristCm = Infinity
    let watching = true
    const watch = (async () => {
      while (watching) {
        const hit = sik ? sik.currentInteractable : null
        const name = hit && !isNull(hit) ? hit.getSceneObject().name : "none"
        hits[name] = (hits[name] || 0) + 1
        const wrist = ik.right.currentWristPose
        if (wrist && wrist.position) {
          closestWristCm = Math.min(closestWristCm, wrist.position.distance(g.target))
        }
        await nextFrame()
      }
    })()

    const wasPlaying = r.player.isPlaying
    const indirect = ik.right.isIndirect(play)
    let failure: unknown = null
    try {
      await ik.trigger(play)
    } catch (e) {
      failure = e
    }
    watching = false
    await watch
    const end = reachGeometry(camera, g.target)
    const hitList = Object.keys(hits)
      .map((k) => `${k} x${hits[k]}`)
      .join(", ")
    print(
      `${TAG} reach: ${failure ? "FAILED" : "done"}; ray hits [${hitList}]; closest wrist to PlayPause ` +
        `${closestWristCm === Infinity ? "n/a" : closestWristCm.toFixed(1) + " cm"}; ` +
        `head after: eye ${fmt(end.eye)} pitch ${end.pitch.toFixed(1)} deg, angle to PlayPause ${end.headAngleToTarget.toFixed(1)} deg`,
    )
    if (failure) {
      throw failure
    }
    await sleep(400)
    expect(r.player.isPlaying).toBe(!wasPlaying)
    print(`${TAG} play/pause reached, routing ${indirect ? "far-field ray (beyond arm reach)" : "direct"}`)
  }
}
