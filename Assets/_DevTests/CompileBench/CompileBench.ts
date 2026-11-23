// Dev test (P2): compile benchmark inside the Lens runtime.
//
// Spec section 10, P2: "Benchmark the compile. If a 5-scene show at 300 drones
// takes more than 1.5 s, propose moving compilation into the Edge Function and
// baking the presets." Node is far faster than the Lens JS engine, so the
// number that counts is measured here. Enable the _DevTest CompileBench object,
// run the preview, read the log, then disable it again.

import {compileShow} from "../../_Prototype/Scripts/Core/Compiler"
import {BENCHMARK_FIVE_SCENES, CELEBRATION, OPENING} from "../../_Prototype/Scripts/Core/Presets"
import type {ShowSpec} from "../../_Prototype/Scripts/Core/ShowSpec"

const TAG = "[CompileBench]"

@component
export class CompileBench extends BaseScriptComponent {
  /** Runs per show. The first run is reported separately (cold). */
  @input runs: number = 5

  onAwake(): void {
    // Wait a few frames so the Lens start work does not skew the numbers.
    let frames = 0
    const ev = this.createEvent("UpdateEvent")
    ev.bind(() => {
      if (++frames === 10) {
        ev.enabled = false
        this.run()
      }
    })
  }

  private run(): void {
    const runs = Math.max(2, Math.round(this.runs))
    const shows: ShowSpec[] = [BENCHMARK_FIVE_SCENES, OPENING, CELEBRATION]
    for (const spec of shows) {
      const ms: number[] = []
      for (let r = 0; r < runs; r++) {
        const t0 = getRealTimeNanos()
        compileShow(spec)
        ms.push((getRealTimeNanos() - t0) / 1e6)
      }
      const cold = ms[0]
      const warm = ms.slice(1).sort((a, b) => a - b)
      const median = warm[warm.length >> 1]
      const max = warm[warm.length - 1]
      print(
        `${TAG} ${spec.title} (${spec.scenes.length} scenes, ${spec.droneCount} drones): cold ${cold.toFixed(0)} ms, ` +
          `warm median ${median.toFixed(0)} ms, max ${max.toFixed(0)} ms over ${runs - 1} runs` +
          (spec === BENCHMARK_FIVE_SCENES ? ` -> ${max <= 1500 ? "PASS" : "FAIL"} (limit 1500 ms)` : ""),
      )
    }
  }
}
