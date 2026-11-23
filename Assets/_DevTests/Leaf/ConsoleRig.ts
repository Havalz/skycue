// LEAF helpers for the SKYCUE console (P2). Test-owned; not part of the Lens.
//
// Reads live state straight from the components the console drives, so the
// scenarios assert on behavior (play state, show time, preset, ticks), not on
// pixels. Every scene object name here exists in Scene.scene (P2 hierarchy).

import {DefaultLeafInteractor} from "Leaf.lspkg/Interactors/interactor/DefaultLeafInteractor"
import {findInteractableByName} from "Leaf.lspkg/Interactors/InteractableUtils"
import {findSceneObjectByName, sleep} from "Leaf.lspkg/Utils/common/Utils"
import {AudioCues} from "../../_Prototype/Scripts/Lens/AudioCues"
import {ConsoleUI} from "../../_Prototype/Scripts/Lens/ConsoleUI"
import {ShowPlayer} from "../../_Prototype/Scripts/Lens/ShowPlayer"

export const CONTROL = {
  play: "PlayPause",
  restart: "Restart",
  scrub: "Scrub",
  opening: "ChipOpening",
  celebration: "ChipCelebration",
} as const

export interface ConsoleRig {
  player: ShowPlayer
  audio: AudioCues
  ui: ConsoleUI
  sceneLabel: Text
  timeLabel: Text
}

function must<T>(value: T | null | undefined, what: string): T {
  if (value === null || value === undefined || isNull(value as any)) {
    throw new Error(`${what} not found`)
  }
  return value
}

export function rig(): ConsoleRig {
  const engine = must(findSceneObjectByName("ShowEngine"), "ShowEngine")
  const audioObj = must(findSceneObjectByName("Audio"), "Audio")
  const consoleObj = must(findSceneObjectByName("Console"), "Console")
  return {
    player: must(engine.getComponent(ShowPlayer.getTypeName()) as ShowPlayer, "ShowPlayer"),
    audio: must(audioObj.getComponent(AudioCues.getTypeName()) as AudioCues, "AudioCues"),
    ui: must(consoleObj.getComponent(ConsoleUI.getTypeName()) as ConsoleUI, "ConsoleUI"),
    sceneLabel: must(must(findSceneObjectByName("SceneLabel"), "SceneLabel").getComponent("Component.Text") as Text, "SceneLabel Text"),
    timeLabel: must(must(findSceneObjectByName("TimeLabel"), "TimeLabel").getComponent("Component.Text") as Text, "TimeLabel Text"),
  }
}

/** Waits until the ShowPlayer has compiled and loaded a show (about 1 s in the preview). */
export async function ready(): Promise<ConsoleRig> {
  for (let i = 0; i < 100; i++) {
    const r = rig()
    if (r.player.compiled && r.player.duration > 0) {
      return r
    }
    await sleep(100)
  }
  throw new Error("ShowPlayer never loaded a show")
}

export class ConsoleInteractor extends DefaultLeafInteractor {
  async press(name: string): Promise<void> {
    const target = findInteractableByName(name, undefined, true)
    if (!target) {
      throw new Error(`Interactable "${name}" not found or not enabled`)
    }
    await this.trigger(target)
    await sleep(200)
  }

  /** Starts a slider drag without awaiting it; `dxPerUpdateCm` is added on every drag update. */
  startScrub(dxPerUpdateCm: number, durationMs: number): Promise<void> {
    const target = findInteractableByName(CONTROL.scrub, undefined, true)
    if (!target) {
      throw new Error(`Interactable "${CONTROL.scrub}" not found or not enabled`)
    }
    return this.drag(target, new vec3(dxPerUpdateCm, 0, 0), durationMs)
  }
}
