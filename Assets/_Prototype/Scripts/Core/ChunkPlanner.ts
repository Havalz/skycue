// ChunkPlanner (spec v1, section 5; decision after P5).
//
// Core module: engine-agnostic, no Lens APIs, so the Node tests run the exact
// rule the Lens uses. ShowPlayer runs staged work (compile, check, fixes) in
// chunks, and each frame stops before a chunk that would not fit the frame
// budget. This class predicts the next chunk's time from the chunks already
// run of the same stage class.
//
// The prediction is a moving average that decays (an exponentially weighted
// mean, weight PREDICT_WEIGHT on the newest chunk). Until P5 it was the slowest
// chunk of the class so far, so one slow chunk pinned the prediction for the
// rest of the job: in P5 one 22.2 ms check chunk (over the 20 ms budget) made
// every later frame run a single 0.2 ms check chunk, and crossfireNaive took
// 764 frames (17 s) for 208 ms of compute. With the moving average one slow
// chunk fades within a few chunks, while a class whose chunks are steadily
// heavy still predicts heavy and runs one chunk per frame.

/** Weight of the newest chunk in the moving average (0..1). */
export const PREDICT_WEIGHT = 0.3

// ---------------------------------------------------------------- frame rule (spec section 5, final)
//
// Our own chunks (and the load step) stay under OWN_CHUNK_LIMIT_MS per frame
// while composing or checking. A chunk that runs PAUSE_EXCESS over its
// prediction (its class's moving average before it ran) is an engine pause:
// no prediction can see it coming, and its excess alone could take a frame
// planned at the budget past the limit. When exactly one such chunk is in a
// frame, its excess is the pause and its predicted part still counts as ours;
// the frame is accepted if it stays under ENGINE_PAUSE_LIMIT_MS, and it is
// counted and reported in the evidence, not as an open issue. Two such chunks
// in one frame are not a single-chunk pause, so nothing leaves our time.

/** Our own chunk time in one compose or check frame stays under this, ms. */
export const OWN_CHUNK_LIMIT_MS = 50
/** A frame with a single-chunk engine pause (or a pause between chunks) is accepted under this, ms. */
export const ENGINE_PAUSE_LIMIT_MS = 100

/** How far a chunk ran over its prediction if that makes it an engine pause (at least ownLimit - budget), else 0, ms. */
export function enginePauseExcessMs(chunkMs: number, predictedMs: number, budgetMs: number): number {
  const excess = chunkMs - predictedMs
  return excess >= OWN_CHUNK_LIMIT_MS - budgetMs ? excess : 0
}

/** Our own chunk time in a frame: the chunk sum, less the pause when the frame has exactly one, ms. */
export function ownChunkMs(chunkSumMs: number, pauses: number, pauseExcessMs: number): number {
  return pauses === 1 ? chunkSumMs - pauseExcessMs : chunkSumMs
}

/** Stage class of a chunk label: "assignment 4 augment" and "assignment 5 augment" are one class. */
const stageClasses = new Map<string, string>()
export function stageClass(label: string): string {
  // Memoized: the frame loop asks for every chunk, and a regex replace each time made garbage.
  let c = stageClasses.get(label)
  if (c === undefined) {
    c = label.replace(/\d+/g, "#")
    stageClasses.set(label, c)
  }
  return c
}

interface ClassStats {
  n: number
  totalMs: number
  maxMs: number
  /** Moving average of the chunk time, ms: the prediction. */
  avgMs: number
}

/** Chunk times per stage class, and the prediction of the next chunk. */
export class ChunkPlanner {
  private readonly byClass = new Map<string, ClassStats>()

  /** Records a chunk that took `ms`. */
  note(label: string, ms: number): void {
    const key = stageClass(label)
    let e = this.byClass.get(key)
    if (!e) {
      e = {n: 0, totalMs: 0, maxMs: 0, avgMs: ms}
      this.byClass.set(key, e)
    }
    e.n++
    e.totalMs += ms
    e.maxMs = Math.max(e.maxMs, ms)
    e.avgMs += PREDICT_WEIGHT * (ms - e.avgMs)
  }

  /** Predicted time of a chunk following one labelled `label`, ms (0 for a class not seen yet). */
  predict(label: string): number {
    return this.byClass.get(stageClass(label))?.avgMs ?? 0
  }

  /**
   * True when the frame should stop before the next chunk: `frameMs` already
   * spent plus the predicted chunk would reach the budget.
   */
  shouldStop(frameMs: number, label: string, budgetMs: number): boolean {
    return frameMs + this.predict(label) >= budgetMs
  }

  /** The `k` classes with the slowest chunks, for the log. */
  slowest(k: number): string {
    return [...this.byClass.entries()]
      .sort((a, b) => b[1].maxMs - a[1].maxMs)
      .slice(0, k)
      .map(([c, e]) => `${c} max ${e.maxMs.toFixed(1)} avg ${e.avgMs.toFixed(1)} (${e.n} chunks, ${e.totalMs.toFixed(0)} ms)`)
      .join(", ")
  }

  /** The `k` classes with the most compute in total, for the log. */
  heaviest(k: number): string {
    return [...this.byClass.entries()]
      .sort((a, b) => b[1].totalMs - a[1].totalMs)
      .slice(0, k)
      .map(([c, e]) => `${c} ${e.totalMs.toFixed(0)} ms`)
      .join(", ")
  }
}

/** Anything that predicts the next chunk and decides when a frame stops (the planner, or a reference rule in tests). */
export interface FramePlanner {
  note(label: string, ms: number): void
  shouldStop(frameMs: number, label: string, budgetMs: number): boolean
}

/** Frames a chunk trace takes under a planner, and the most time in one frame. */
export interface PlanResult {
  frames: number
  longestFrameMs: number
}

/**
 * Replays a trace of chunks (label and time, in run order) through the same
 * frame loop as ShowPlayer.stepJob: each frame runs at least one chunk, notes
 * it, and stops when the planner says the next one would not fit. For tests.
 */
export function planFrames(labels: readonly string[], ms: readonly number[], planner: FramePlanner, budgetMs: number): PlanResult {
  let frames = 0
  let longest = 0
  let i = 0
  while (i < labels.length) {
    frames++
    let frameMs = 0
    for (;;) {
      frameMs += ms[i]
      planner.note(labels[i], ms[i])
      const label = labels[i]
      i++
      if (i >= labels.length || planner.shouldStop(frameMs, label, budgetMs)) {
        break
      }
    }
    longest = Math.max(longest, frameMs)
  }
  return {frames, longestFrameMs: longest}
}
