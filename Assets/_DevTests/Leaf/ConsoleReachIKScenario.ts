// LEAF scenario "console-reach-ik" (P2): an inverse-kinematics arm reaches for
// play/pause the way a user would. The trigger itself is the reachability
// check; the log records whether the reach was direct or a far-field ray.

import {createIKInteractor} from "Leaf.lspkg/Interactors/interactor/ik/visualizer/BitmojiAvatar"
import {findInteractableByName} from "Leaf.lspkg/Interactors/InteractableUtils"
import {Scenario} from "Leaf.lspkg/Scenarios/scenario/Scenario"
import {expect} from "Leaf.lspkg/Utils/common/Expect"
import {sleep} from "Leaf.lspkg/Utils/common/Utils"
import {CONTROL, ready} from "./ConsoleRig"

@component
export class ConsoleReachIKScenario extends Scenario {
  async run(): Promise<void> {
    const r = await ready()
    const ik = createIKInteractor()
    const play = findInteractableByName(CONTROL.play, undefined, true)
    if (!play) {
      throw new Error("PlayPause not found")
    }
    const wasPlaying = r.player.isPlaying
    const indirect = ik.right.isIndirect(play)
    await ik.trigger(play)
    await sleep(400)
    expect(r.player.isPlaying).toBe(!wasPlaying)
    print(`[LEAF console-reach-ik] play/pause reached, routing ${indirect ? "far-field ray (beyond arm reach)" : "direct"}`)
  }
}
