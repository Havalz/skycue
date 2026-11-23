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
// The Hungarian method is kept as `solveAssignmentHungarian`, a reference the
// Core tests compare against (same optimal cost on every instance).

/**
 * Optimal assignment that minimizes the sum of squared distances.
 *
 * @param from  n start positions, xyz interleaved (length n * 3)
 * @param to    n goal positions, xyz interleaved (length n * 3)
 * @returns     `assign[i]` = index of the goal slot for drone i (a permutation)
 */
export function assignMinSquared(from: ArrayLike<number>, to: ArrayLike<number>, n: number): Int32Array {
  const cost = new Float64Array(n * n)
  for (let i = 0; i < n; i++) {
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
  return solveAssignment(cost, n)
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
  let numFree = columnReduction(cost, n, x, y, v, free)
  for (let pass = 0; pass < 2 && numFree > 0; pass++) {
    numFree = augmentingRowReduction(cost, n, x, y, v, free, numFree)
  }
  if (numFree > 0) {
    const d = new Float64Array(n)
    const pred = new Int32Array(n)
    const cols = new Int32Array(n)
    for (let f = 0; f < numFree; f++) {
      augmentFrom(cost, n, free[f], x, y, v, d, pred, cols)
    }
  }
  return x
}

/** Column reduction and reduction transfer. Fills `free` with unmatched rows; returns their count. */
function columnReduction(
  cost: Float64Array,
  n: number,
  x: Int32Array,
  y: Int32Array,
  v: Float64Array,
  free: Int32Array,
): number {
  v.fill(Infinity)
  for (let i = 0; i < n; i++) {
    const row = i * n
    for (let j = 0; j < n; j++) {
      const c = cost[row + j]
      if (c < v[j]) {
        v[j] = c
        y[j] = i
      }
    }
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
  let numFree = 0
  for (let i = 0; i < n; i++) {
    if (x[i] < 0) {
      free[numFree++] = i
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
  return numFree
}

/** One augmenting row reduction pass over `free[0..numFree)`. Returns the rows still free. */
function augmentingRowReduction(
  cost: Float64Array,
  n: number,
  x: Int32Array,
  y: Int32Array,
  v: Float64Array,
  free: Int32Array,
  numFree: number,
): number {
  let current = 0
  let newFree = 0
  let steps = 0
  // Near-tie geometric costs make the reduction ping-pong on tiny price steps;
  // past 2 steps per free row it costs more than augmenting (P2 measurement:
  // Kazmar's cap of current * n spent up to 92k steps on one transition).
  const maxSteps = 2 * numFree
  while (current < numFree) {
    steps++
    const i = free[current++]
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
    if (steps <= maxSteps) {
      if (lowers) {
        v[j1] = lowered
      } else if (i0 >= 0 && j2 >= 0) {
        j1 = j2
        i0 = y[j2]
      }
      if (i0 >= 0) {
        if (lowers) {
          free[--current] = i0
        } else {
          free[newFree++] = i0
        }
      }
    } else if (i0 >= 0) {
      free[newFree++] = i0
    }
    x[i] = j1
    y[j1] = i
    if (i0 >= 0 && x[i0] === j1) {
      x[i0] = -1
    }
  }
  return newFree
}

/**
 * Shortest augmenting path from free row `start` (Dijkstra on reduced costs),
 * then the price update of the scanned columns and the augmentation.
 * `cols` is split into ready [0, lo), scan [lo, hi) and todo [hi, n).
 */
function augmentFrom(
  cost: Float64Array,
  n: number,
  start: number,
  x: Int32Array,
  y: Int32Array,
  v: Float64Array,
  d: Float64Array,
  pred: Int32Array,
  cols: Int32Array,
): void {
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
  while (end < 0) {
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
