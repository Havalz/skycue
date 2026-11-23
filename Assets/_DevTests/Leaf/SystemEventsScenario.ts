// LEAF scenario "system-events" (P2): the code paths behind the System Menu
// and power throttle. Neither OS event can be raised in the Lens Studio
// preview, so this drives SystemEvents' emit* methods, the same entry points
// OnPauseEvent / OnResumeEvent and SnapOS.onThrottleStateChanged call.
// Logic proven here; delivery of the real events needs a device.

import {Scenario} from "Leaf.lspkg/Scenarios/scenario/Scenario"
import {expect} from "Leaf.lspkg/Utils/common/Expect"
import {findSceneObjectByName, sleep} from "Leaf.lspkg/Utils/common/Utils"
import {PowerMode, SwarmRenderer} from "../../_Prototype/Scripts/Lens/SwarmRenderer"
import {SystemEvents} from "../../_Prototype/Scripts/Lens/SystemEvents"
import {CONTROL, ConsoleInteractor, ready} from "./ConsoleRig"

@component
export class SystemEventsScenario extends Scenario {
  async run(): Promise<void> {
    const r = await ready()
    const system = findSceneObjectByName("ShowEngine").getComponent(SystemEvents.getTypeName()) as SystemEvents
    const swarm = findSceneObjectByName("Swarm").getComponent(SwarmRenderer.getTypeName()) as SwarmRenderer
    const hand = new ConsoleInteractor()
    if (!r.player.isPlaying) {
      await hand.press(CONTROL.play)
    }
    await sleep(500)

    // System Menu opens while playing: pause, and time holds.
    system.emitPause("LEAF simulated System Menu")
    const tPaused = r.player.time
    expect(r.player.isPlaying).toBe(false)
    await sleep(600)
    expect(r.player.time).toBe(tPaused)
    // Closes: playback resumes from the same time.
    system.emitResume("LEAF simulated System Menu close")
    expect(r.player.isPlaying).toBe(true)
    await sleep(400)
    expect(r.player.time).toBeGreaterThan(tPaused)

    // A show the user paused stays paused when the menu closes.
    await hand.press(CONTROL.play)
    system.emitPause("LEAF menu over a paused show")
    system.emitResume("LEAF menu close over a paused show")
    expect(r.player.isPlaying).toBe(false)

    // Throttle: Medium and High lower the glow; None restores it.
    expect(swarm.powerMode).toBe(PowerMode.Full)
    system.emitThrottle(1, "LEAF simulated Medium")
    expect(swarm.powerMode).toBe(PowerMode.Medium)
    system.emitThrottle(2, "LEAF simulated High")
    expect(swarm.powerMode).toBe(PowerMode.High)
    system.emitThrottle(0, "LEAF simulated None")
    expect(swarm.powerMode).toBe(PowerMode.Full)
    print(
      `[LEAF system-events] pause held ${tPaused.toFixed(2)} s, resumed to ${r.player.time.toFixed(2)} s; ` +
        `throttle Full -> Medium -> High -> Full; real OS event available: throttle ${system.throttleEventAvailable}`,
    )
  }
}
