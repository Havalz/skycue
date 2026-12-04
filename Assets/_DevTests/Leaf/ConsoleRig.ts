// LEAF helpers for the SKYCUE console (P2, P3). Test-owned; not part of the Lens.
//
// Reads live state straight from the components the console drives, so the
// scenarios assert on behavior (play state, show time, preset, ticks), not on
// pixels. Every scene object name here exists in Scene.scene (P2 hierarchy).

import {DefaultLeafInteractor} from "Leaf.lspkg/Interactors/interactor/DefaultLeafInteractor"
import {findInteractableByName} from "Leaf.lspkg/Interactors/InteractableUtils"
import {findSceneObjectByName, sleep} from "Leaf.lspkg/Utils/common/Utils"
import {AudioCues} from "../../_Prototype/Scripts/Lens/AudioCues"
import {OffViewCue} from "../../_Prototype/Scripts/Lens/OffViewCue"
import {ConsoleUI} from "../../_Prototype/Scripts/Lens/ConsoleUI"
import {SafetyView} from "../../_Prototype/Scripts/Lens/SafetyView"
import {ShowPlayer} from "../../_Prototype/Scripts/Lens/ShowPlayer"
import {SkyView} from "../../_Prototype/Scripts/Lens/SkyView"
import {SwarmRenderer} from "../../_Prototype/Scripts/Lens/SwarmRenderer"
import {VenueBlueprint} from "../../_Prototype/Scripts/Lens/VenueBlueprint"

export const CONTROL = {
  play: "PlayPause",
  /** Sky view toggle (spec section 13); it replaced Restart. */
  sky: "Sky",
  scrub: "Scrub",
  opening: "ChipOpening",
  celebration: "ChipCelebration",
  compose: "Compose",
  /** The Compose chooser's buttons on the prompt card (decision after P5r). */
  useSample: "ComposeUseSample",
  yourIdea: "ComposeYourIdea",
  /** L1: the chooser's third button. */
  logos: "ComposeLogos",
  fix: "CardFix",
} as const

export interface ConsoleRig {
  player: ShowPlayer
  audio: AudioCues
  ui: ConsoleUI
  safety: SafetyView
  /** Row 1 of the console: the eyebrow, or a status during its hold (UI polish). */
  sceneLabel: Text
  /** The scrub row's left end: elapsed time (UI polish; the total sits at the right end). */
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
  const safetyObj = must(findSceneObjectByName("SafetyView"), "SafetyView")
  return {
    player: must(engine.getComponent(ShowPlayer.getTypeName()) as ShowPlayer, "ShowPlayer"),
    audio: must(audioObj.getComponent(AudioCues.getTypeName()) as AudioCues, "AudioCues"),
    ui: must(consoleObj.getComponent(ConsoleUI.getTypeName()) as ConsoleUI, "ConsoleUI"),
    safety: must(safetyObj.getComponent(SafetyView.getTypeName()) as SafetyView, "SafetyView"),
    sceneLabel: must(must(findSceneObjectByName("SceneLabel"), "SceneLabel").getComponent("Component.Text") as Text, "SceneLabel Text"),
    timeLabel: must(must(findSceneObjectByName("TimeLabel"), "TimeLabel").getComponent("Component.Text") as Text, "TimeLabel Text"),
  }
}

export interface SkyRig {
  view: SkyView
  swarm: SwarmRenderer
  swarmObject: SceneObject
  venue: VenueBlueprint
  /** The off-view chevron and sky swell (S2). */
  cue: OffViewCue
  camera: SceneObject
}

/** Sky view parts (spec section 13). */
export function skyRig(): SkyRig {
  const skyObj = must(findSceneObjectByName("SkyView"), "SkyView")
  const swarmObj = must(findSceneObjectByName("Swarm"), "Swarm")
  const venueObj = must(findSceneObjectByName("Venue"), "Venue")
  const cueObj = must(findSceneObjectByName("OffViewCue"), "OffViewCue")
  return {
    view: must(skyObj.getComponent(SkyView.getTypeName()) as SkyView, "SkyView component"),
    swarm: must(swarmObj.getComponent(SwarmRenderer.getTypeName()) as SwarmRenderer, "SwarmRenderer"),
    swarmObject: swarmObj,
    venue: must(venueObj.getComponent(VenueBlueprint.getTypeName()) as VenueBlueprint, "VenueBlueprint"),
    cue: must(cueObj.getComponent(OffViewCue.getTypeName()) as OffViewCue, "OffViewCue component"),
    camera: must(findSceneObjectByName("Camera Object"), "Camera Object"),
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

/** Waits until a staged compile (dev show or AI show) has finished, one stage per frame. */
export async function prepared(r: ConsoleRig, timeoutMs: number = 8000): Promise<void> {
  for (let waited = 0; waited < timeoutMs; waited += 50) {
    if (!r.player.isPreparing) {
      return
    }
    await sleep(50)
  }
  throw new Error("staged compile did not finish")
}

/** Waits until a status on row 1 has given way to the eyebrow and row 2 shows the player's title (UI polish). */
export async function labelSettled(r: ConsoleRig, timeoutMs: number = 4000): Promise<void> {
  for (let waited = 0; waited < timeoutMs; waited += 100) {
    if (!r.ui.isShowingStatus && r.ui.statusText === r.ui.eyebrow && r.ui.title === r.player.heading.title) {
      return
    }
    await sleep(100)
  }
}

/** Waits until the player raises a safety issue (playback reached it). */
export async function issueRaised(r: ConsoleRig, timeoutMs: number = 6000): Promise<void> {
  for (let waited = 0; waited < timeoutMs; waited += 50) {
    if (r.player.activeIssue) {
      return
    }
    await sleep(50)
  }
  throw new Error("no safety issue was raised")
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
