// LEAF index for SKYCUE (dev only). Lives on the disabled "_DevTest LeafIndex"
// object; enable it only while running LEAF, then disable it again.

import {scenariosIndex} from "Leaf.lspkg/Scenarios/decorator/ScenarioIndexDecorator"
import {ScenarioMetadata} from "Leaf.lspkg/Scenarios/scenario/ScenarioMetadata"
import {AiFallbackScenario} from "./AiFallbackScenario"
import {AiLiveScenario} from "./AiLiveScenario"
import {CheckHoldScenario} from "./CheckHoldScenario"
import {CelebrationConflictRespaceScenario} from "./CelebrationConflictRespaceScenario"
import {ConsoleButtonsScenario} from "./ConsoleButtonsScenario"
import {CrossfireSlowdownScenario} from "./CrossfireSlowdownScenario"
import {FixAllScenario} from "./FixAllScenario"
import {LogosScenario} from "./LogosScenario"
import {ConsoleReachIKScenario} from "./ConsoleReachIKScenario"
import {OpeningLogoScenario} from "./OpeningLogoScenario"
import {OpeningPlaysScenario} from "./OpeningPlaysScenario"
import {PartlyFixedScenario} from "./PartlyFixedScenario"
import {ScrubPausesScenario} from "./ScrubPausesScenario"
import {SkyViewScenario} from "./SkyViewScenario"
import {SystemEventsScenario} from "./SystemEventsScenario"
import {TypedPromptScenario} from "./TypedPromptScenario"

@component
export class LeafIndex extends BaseScriptComponent {
  @scenariosIndex
  static scenariosIndex: ScenarioMetadata[] = [
    {id: "opening-plays", typename: OpeningPlaysScenario.getTypeName()},
    {id: "opening-logo", typename: OpeningLogoScenario.getTypeName()},
    {id: "scrub-pauses", typename: ScrubPausesScenario.getTypeName()},
    {id: "console-buttons", typename: ConsoleButtonsScenario.getTypeName()},
    {id: "console-reach-ik", typename: ConsoleReachIKScenario.getTypeName()},
    {id: "system-events", typename: SystemEventsScenario.getTypeName()},
    {id: "celebration-conflict-respace", typename: CelebrationConflictRespaceScenario.getTypeName()},
    {id: "crossfire-slowdown", typename: CrossfireSlowdownScenario.getTypeName()},
    {id: "ai-fallback", typename: AiFallbackScenario.getTypeName()},
    {
      id: "ai-live",
      typename: AiLiveScenario.getTypeName(),
      parameters: {
        prompt: {default: "1", type: "enum", options: ["1", "2", "3"]},
        mode: {default: "live", type: "enum", options: ["live", "fail"]},
        fix: {default: "1", type: "enum", options: ["0", "1"]},
      },
    },
    {
      id: "fix-all",
      typename: FixAllScenario.getTypeName(),
      parameters: {
        prompt: {default: "3", type: "enum", options: ["1", "2", "3"]},
        phase: {default: "after", type: "enum", options: ["before", "after", "air"]},
      },
    },
    {id: "check-hold", typename: CheckHoldScenario.getTypeName()},
    {
      id: "partly-fixed",
      typename: PartlyFixedScenario.getTypeName(),
      parameters: {phase: {default: "check", type: "enum", options: ["check", "screenshot"]}},
    },
    {
      id: "typed-prompt",
      typename: TypedPromptScenario.getTypeName(),
      parameters: {phase: {default: "check", type: "enum", options: ["check", "chooser", "typing", "trimmed"]}},
    },
    {
      // L1: client logos with a mocked library (no network). "finale-sky" runs in Evening Outdoor.
      id: "logos",
      typename: LogosScenario.getTypeName(),
      parameters: {phase: {default: "check", type: "enum", options: ["check", "chooser", "list", "finale", "finale-sky"]}},
    },
    {
      // Spec section 13: run in Evening Outdoor at the reset pose; every other scenario runs in Evening Room.
      id: "sky-view",
      typename: SkyViewScenario.getTypeName(),
      parameters: {
        shot: {default: "none", type: "enum", options: ["none", "sun", "logo", "issue", "fixed", "liftmid", "table", "play", "playtable"]},
      },
    },
  ]
}
