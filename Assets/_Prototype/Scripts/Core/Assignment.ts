// Drone-to-slot assignment (spec v1, section 5, compiler step 4).
//
// Core module: engine-agnostic, no Lens APIs.
//
// For every transition, each drone is assigned to one goal slot so that the sum
// of squared travel distances is minimal. With synchronized straight-line
// trajectories this is the CAPT-style assignment of Turpin, Michael and Kumar
// ("Concurrent Assignment and Planning of Trajectories"): when start and goal
// positions are well spaced, the straight paths keep drones apart. The safety
// checker (P3) still verifies separation along every transition.
//
// Solver: Jonker-Volgenant (LAPJV, 1987) on a dense n x n matrix: column
// reduction with reduction transfer, two passes of augmenting row reduction,
// then shortest augmenting paths for the rows that are still free. O(n^3)
// worst case like the Hungarian method, but most rows are matched by the cheap
// reduction phases, so it is several times faster on drone layouts (P2
// benchmark: the Lens JS engine runs this code about 19x slower than Node, and
// the Hungarian alone took 1.4 to 3 s per preset there). On the 14 preset and
// benchmark transitions it is 3.8x faster than the Hungarian in Node and
// reaches the same optimum on all of them. Deterministic.
//
// Resumable (P4 review): the solver is a generator (`solveAssignmentSteps`,
// `assignMinSquaredSteps`) that yields between bounded chunks of work, so the
// Lens can spread one 300-drone assignment over several frames under a
// per-frame time budget (ShowPlayer). One AI transition took a single 1.6 s
// frame in live test 2. `assignMinSquared` and `solveAssignment` run the same
// generator to completion, so both paths give bit-identical results.
//
// The Hungarian method is kept as `solveAssignmentHungarian`, a reference the
// Core tests compare against (same optimal cost on every instance).

/**
 * A resumable computation: yields a short label after each bounded chunk of
 * work and returns the result. Structurally the same as Compiler.Steps, so
 * the compiler can `yield*` into it (no import, to keep this module a leaf).
 */
export type AssignSteps<T> = Generator<string, T, void>

/**
 * Chunk sizes for the resumable solver (spec section 5, P4 review: no frame
 * may block more than 50 ms while composing). Each chunk is O(n) to O(n^2)
 * work on at most CHUNK_ROWS rows, a few ms in the Lens at n = 300; the
 * caller runs chunks until its per-frame time budget is spent.
 */
const CHUNK_ROWS = 12
const CHUNK_REDUCTIONS = 24
/** A shortest augmenting path yields after this many scanned columns (each scan is O(n)). */
const CHUNK_SCANS = 64

/**
 * Optimal assignment that minimizes the sum of squared distances.
 *
 * @param from  n start positions, xyz interleaved (length n * 3)
 * @param to    n goal positions, xyz interleaved (length n * 3)
 * @returns     `assign[i]` = index of the goal slot for drone i (a permutation)
 */
export function assignMinSquared(from: ArrayLike<number>, to: ArrayLike<number>, n: number): Int32Array {
  return drainSteps(assignMinSquaredSteps(from, to, n))
}

/** Stage labels for one solver label, made once per label so a chunk never builds a string. */
interface StageLabels {
  cost: string
  column: string
  transfer: string
  row: string
  augment: string
}
const stageLabels = new Map<string, StageLabels>()
function labelsFor(label: string): StageLabels {
  let l = stageLabels.get(label)
  if (!l) {
    l = {
      cost: `${label} cost`,
      column: `${label} column reduction`,
      transfer: `${label} reduction transfer`,
      row: `${label} row reduction`,
      augment: `${label} augment`,
    }
    stageLabels.set(label, l)
  }
  return l
}

/** assignMinSquared, resumable: the cost matrix in row chunks, then the solver's chunks. */
export function* assignMinSquaredSteps(from: ArrayLike<number>, to: ArrayLike<number>, n: number, label = "assignment"): AssignSteps<Int32Array> {
  const cost = new Float64Array(n * n)
  const costLabel = labelsFor(label).cost
  for (let r0 = 0; r0 < n; r0 += CHUNK_ROWS) {
    costRows(cost, from, to, n, r0, Math.min(n, r0 + CHUNK_ROWS))
    yield costLabel
  }
  return yield* solveAssignmentSteps(cost, n, label)
}

/**
 * Minimum-cost perfect matching on a dense n x n cost matrix (row-major),
 * Jonker-Volgenant. Returns `assign[row] = column`.
 *
 * Duals: column prices `v`; a row's price is implicit (its minimum reduced
 * cost). Invariant between steps: every matched row sits on a column of
 * minimal reduced cost `cost[i][j] - v[j]`.
 */
export function solveAssignment(cost: Float64Array, n: number): Int32Array {
  return drainSteps(solveAssignmentSteps(cost, n))
}

/**
 * solveAssignment, resumable. The phases are the same and run in the same
 * order on the same state, so the result is bit-identical to running it in
 * one go; it only yields between chunks: column minima and reduction transfer
 * in row chunks, augmenting row reduction in chunks of reductions, and one
 * shortest augmenting path per chunk.
 */
export function* solveAssignmentSteps(cost: Float64Array, n: number, label = "assignment"): AssignSteps<Int32Array> {
  const L = labelsFor(label)
  const x = new Int32Array(n).fill(-1) // row -> column
  const y = new Int32Array(n).fill(-1) // column -> row
  const v = new Float64Array(n)
  if (n === 0) {
    return x
  }
  if (n === 1) {
    x[0] = 0
    return x
  }
  const free = new Int32Array(n)
  // Column reduction: column minima over row chunks, then the reduction transfer.
  v.fill(Infinity)
  for (let r0 = 0; r0 < n; r0 += CHUNK_ROWS) {
    columnMinima(cost, n, y, v, r0, Math.min(n, r0 + CHUNK_ROWS))
    yield L.column
  }
  const unique = new Uint8Array(n).fill(1)
  for (let j = n - 1; j >= 0; j--) {
    const i = y[j]
    if (x[i] < 0) {
      x[i] = j
    } else {
      unique[i] = 0
      y[j] = -1
    }
  }
  const counter = {numFree: 0}
  for (let r0 = 0; r0 < n; r0 += CHUNK_ROWS) {
    reductionTransfer(cost, n, x, v, free, unique, counter, r0, Math.min(n, r0 + CHUNK_ROWS))
    yield L.transfer
  }
  let numFree = counter.numFree
  for (let pass = 0; pass < 2 && numFree > 0; pass++) {
    const arr = startRowReduction(numFree)
    while (!rowReductionChunk(cost, n, x, y, v, free, arr, CHUNK_REDUCTIONS)) {
      yield L.row
    }
    numFree = arr.newFree
    yield L.row
  }
  if (numFree > 0) {
    const d = new Float64Array(n)
    const pred = new Int32Array(n)
    const cols = new Int32Array(n)
    for (let f = 0; f < numFree; f++) {
      yield* augmentFrom(cost, n, free[f], x, y, v, d, pred, cols, L.augment)
      yield L.augment
    }
  }
  return x
}

function drainSteps<T>(steps: AssignSteps<T>): T {
  for (;;) {
    const r = steps.next()
    if (r.done) {
      return r.value
    }
  }
}

/** Rows [r0, r1) of the squared-distance cost matrix. */
function costRows(cost: Float64Array, from: ArrayLike<number>, to: ArrayLike<number>, n: number, r0: number, r1: number): void {
  for (let i = r0; i < r1; i++) {
    const ax = from[i * 3]
    const ay = from[i * 3 + 1]
    const az = from[i * 3 + 2]
    const row = i * n
    for (let j = 0; j < n; j++) {
      const dx = to[j * 3] - ax
      const dy = to[j * 3 + 1] - ay
      const dz = to[j * 3 + 2] - az
      cost[row + j] = dx * dx + dy * dy + dz * dz
    }
  }
}

/** Column reduction, first half: the minimum of each column over rows [r0, r1) (lowest row wins ties). */
function columnMinima(cost: Float64Array, n: number, y: Int32Array, v: Float64Array, r0: number, r1: number): void {
  for (let i = r0; i < r1; i++) {
    const row = i * n
    for (let j = 0; j < n; j++) {
      const c = cost[row + j]
      if (c < v[j]) {
        v[j] = c
        y[j] = i
      }
    }
  }
}

/** Column reduction, second half (reduction transfer) for rows [r0, r1): collects free rows in order. */
function reductionTransfer(
  cost: Float64Array,
  n: number,
  x: Int32Array,
  v: Float64Array,
  free: Int32Array,
  unique: Uint8Array,
  counter: {numFree: number},
  r0: number,
  r1: number,
): void {
  for (let i = r0; i < r1; i++) {
    if (x[i] < 0) {
      free[counter.numFree++] = i
    } else if (unique[i] === 1) {
      const j1 = x[i]
      const row = i * n
      let min = Infinity
      for (let j = 0; j < n; j++) {
        if (j !== j1) {
          const h = cost[row + j] - v[j]
          if (h < min) {
            min = h
          }
        }
      }
      v[j1] -= min
    }
  }
}

/** State of one augmenting row reduction pass over `free[0..numFree)`, kept between chunks. */
interface RowReduction {
  current: number
  newFree: number
  steps: number
  numFree: number
  maxSteps: number
}

function startRowReduction(numFree: number): RowReduction {
  // Near-tie geometric costs make the reduction ping-pong on tiny price steps;
  // past 2 steps per free row it costs more than augmenting (P2 measurement:
  // Kazmar's cap of current * n spent up to 92k steps on one transition).
  return {current: 0, newFree: 0, steps: 0, numFree, maxSteps: 2 * numFree}
}

/**
 * Runs up to `budget` reductions of the pass. Returns true when the pass is
 * complete; `newFree` then holds the rows that are still free.
 */
function rowReductionChunk(
  cost: Float64Array,
  n: number,
  x: Int32Array,
  y: Int32Array,
  v: Float64Array,
  free: Int32Array,
  s: RowReduction,
  budget: number,
): boolean {
  for (let k = 0; k < budget; k++) {
    if (s.current >= s.numFree) {
      return true
    }
    s.steps++
    const i = free[s.current++]
    const row = i * n
    // Lowest and second lowest reduced cost in this row.
    let j1 = 0
    let v1 = cost[row] - v[0]
    let j2 = -1
    let v2 = Infinity
    for (let j = 1; j < n; j++) {
      const h = cost[row + j] - v[j]
      if (h < v2) {
        if (h >= v1) {
          v2 = h
          j2 = j
        } else {
          v2 = v1
          v1 = h
          j2 = j1
          j1 = j
        }
      }
    }
    let i0 = y[j1]
    const lowered = v[j1] - (v2 - v1)
    const lowers = lowered < v[j1]
    // Past the cap, rows take their cheapest column without a price change; augmentation finishes.
    if (s.steps <= s.maxSteps) {
      if (lowers) {
        v[j1] = lowered
      } else if (i0 >= 0 && j2 >= 0) {
        j1 = j2
        i0 = y[j2]
      }
      if (i0 >= 0) {
        if (lowers) {
          free[--s.current] = i0
        } else {
          free[s.newFree++] = i0
        }
      }
    } else if (i0 >= 0) {
      free[s.newFree++] = i0
    }
    x[i] = j1
    y[j1] = i
    if (i0 >= 0 && x[i0] === j1) {
      x[i0] = -1
    }
  }
  return s.current >= s.numFree
}

/**
 * Shortest augmenting path from free row `start` (Dijkstra on reduced costs),
 * then the price update of the scanned columns and the augmentation.
 * `cols` is split into ready [0, lo), scan [lo, hi) and todo [hi, n).
 * Resumable: it yields after every CHUNK_SCANS scanned columns.
 */
function* augmentFrom(
  cost: Float64Array,
  n: number,
  start: number,
  x: Int32Array,
  y: Int32Array,
  v: Float64Array,
  d: Float64Array,
  pred: Int32Array,
  cols: Int32Array,
  augmentLabel: string,
): AssignSteps<void> {
  const startRow = start * n
  for (let j = 0; j < n; j++) {
    cols[j] = j
    d[j] = cost[startRow + j] - v[j]
    pred[j] = start
  }
  let lo = 0
  let hi = 0
  let ready = 0
  let mind = 0
  let end = -1
  let scans = 0
  while (end < 0) {
    if (scans > 0 && scans % CHUNK_SCANS === 0) {
      yield augmentLabel
    }
    if (lo === hi) {
      // Move every todo column at the new minimum distance into the scan list.
      ready = lo
      hi = lo + 1
      mind = d[cols[lo]]
      for (let k = hi; k < n; k++) {
        const j = cols[k]
        const dj = d[j]
        if (dj <= mind) {
          if (dj < mind) {
            hi = lo
            mind = dj
          }
          cols[k] = cols[hi]
          cols[hi++] = j
        }
      }
      for (let k = lo; k < hi; k++) {
        if (y[cols[k]] < 0) {
          end = cols[k]
          break
        }
      }
      if (end >= 0) {
        break
      }
    }
    // Scan one column at the minimum distance: relax through its matched row.
    scans++
    const j1 = cols[lo++]
    const i = y[j1]
    const row = i * n
    const h = cost[row + j1] - v[j1] - mind
    for (let k = hi; k < n; k++) {
      const j = cols[k]
      const reduced = cost[row + j] - v[j] - h
      if (reduced < d[j]) {
        d[j] = reduced
        pred[j] = i
        if (reduced === mind) {
          if (y[j] < 0) {
            end = j
            break
          }
          cols[k] = cols[hi]
          cols[hi++] = j
        }
      }
    }
    if (end < 0) {
      continue
    }
    // Found from a scan: every column scanned so far is ready.
    ready = lo
  }
  for (let k = 0; k < ready; k++) {
    const j = cols[k]
    v[j] += d[j] - mind
  }
  // Augment along the alternating path back to the start row.
  let j = end
  for (;;) {
    const i = pred[j]
    y[j] = i
    const next = x[i]
    x[i] = j
    j = next
    if (i === start) {
      break
    }
  }
}

/**
 * Minimum-cost perfect matching, Hungarian method with potentials (O(n^3)).
 * Reference for the Core tests; the compiler uses `solveAssignment`.
 */
export function solveAssignmentHungarian(cost: Float64Array, n: number): Int32Array {
  // 1-indexed internally; index 0 is the virtual start column.
  const u = new Float64Array(n + 1)
  const v = new Float64Array(n + 1)
  const p = new Int32Array(n + 1) // p[col] = row matched to col (0 = free)
  const way = new Int32Array(n + 1)
  const minv = new Float64Array(n + 1)
  const used = new Uint8Array(n + 1)

  for (let i = 1; i <= n; i++) {
    p[0] = i
    let j0 = 0
    minv.fill(Infinity)
    used.fill(0)
    do {
      used[j0] = 1
      const i0 = p[j0]
      const row = (i0 - 1) * n - 1
      const ui0 = u[i0]
      let delta = Infinity
      let j1 = 0
      for (let j = 1; j <= n; j++) {
        if (used[j] === 0) {
          const cur = cost[row + j] - ui0 - v[j]
          if (cur < minv[j]) {
            minv[j] = cur
            way[j] = j0
          }
          if (minv[j] < delta) {
            delta = minv[j]
            j1 = j
          }
        }
      }
      for (let j = 0; j <= n; j++) {
        if (used[j] === 1) {
          u[p[j]] += delta
          v[j] -= delta
        } else {
          minv[j] -= delta
        }
      }
      j0 = j1
    } while (p[j0] !== 0)
    do {
      const j1 = way[j0]
      p[j0] = p[j1]
      j0 = j1
    } while (j0 !== 0)
  }

  const assign = new Int32Array(n)
  for (let j = 1; j <= n; j++) {
    if (p[j] !== 0) {
      assign[p[j] - 1] = j - 1
    }
  }
  return assign
}

/** Sum of squared distances for an assignment, for tests and logs. */
export function assignmentCost(from: ArrayLike<number>, to: ArrayLike<number>, assign: ArrayLike<number>): number {
  let total = 0
  for (let i = 0; i < assign.length; i++) {
    const j = assign[i]
    const dx = to[j * 3] - from[i * 3]
    const dy = to[j * 3 + 1] - from[i * 3 + 1]
    const dz = to[j * 3 + 2] - from[i * 3 + 2]
    total += dx * dx + dy * dy + dz * dz
  }
  return total
}
