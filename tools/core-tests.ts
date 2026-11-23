// SKYCUE Core tests (spec v1, P2 and P3). Run from the repo root:
//
//   npx tsx tools/core-tests.ts
//
// No other dependencies. Covers validation and clamping, shapes, the optimal
// assignment, compiler determinism, counts and bounds, the envelope clamp,
// computed takeoff and landing, evaluate(), the safety checker (detection,
// sampling, partial rechecks), both fixes (Respace, Slow down), Crossfire, and
// the compile and check benchmark. Exits with code 1 on any failure.

import {assignMinSquared, assignmentCost, solveAssignment, solveAssignmentHungarian} from "../Assets/_Prototype/Scripts/Core/Assignment"
import {type CompiledShow, DEFAULT_ENVELOPE, ShowLimits, compileShow, safeDurationS} from "../Assets/_Prototype/Scripts/Core/Compiler"
import {createShowFrame, evaluate, formatClock, formatClockPair, sceneLabelAt} from "../Assets/_Prototype/Scripts/Core/Evaluate"
import {applyFix, respace, slowDown} from "../Assets/_Prototype/Scripts/Core/Fixes"
import {
  BENCHMARK_FIVE_SCENES,
  CELEBRATION,
  CROSSFIRE,
  CROSSFIRE_NAIVE_OPTIONS,
  CROSSFIRE_OPTIONS,
  OPENING,
} from "../Assets/_Prototype/Scripts/Core/Presets"
import {DEFAULT_SAFETY_LIMITS, MOVE_SAMPLES, type SafetyReport, checkShow, minSeparation} from "../Assets/_Prototype/Scripts/Core/Safety"
import {buildFormation, extentOf} from "../Assets/_Prototype/Scripts/Core/Shapes"
import {SHAPE_KINDS, type ShapeKind, ShowSpecLimits, validateShowSpec} from "../Assets/_Prototype/Scripts/Core/ShowSpec"
import type {Vec3M} from "../Assets/_Prototype/Scripts/Core/Venue"

let passed = 0
let failed = 0
const EPS = 1e-6

function check(name: string, ok: boolean, detail = ""): void {
  if (ok) {
    passed++
  } else {
    failed++
    console.log(`  FAIL ${name}${detail ? ` (${detail})` : ""}`)
  }
}

function section(name: string): void {
  console.log(`\n# ${name}`)
}

function minPairDistance(points: readonly Vec3M[]): number {
  let best = Infinity
  for (let i = 0; i < points.length; i++) {
    for (let j = i + 1; j < points.length; j++) {
      const d = Math.hypot(points[i].x - points[j].x, points[i].y - points[j].y, points[i].z - points[j].z)
      best = Math.min(best, d)
    }
  }
  return best
}

function activePoints(show: CompiledShow, key: number): Vec3M[] {
  const k = show.keyframes[key]
  const out: Vec3M[] = []
  for (let i = 0; i < show.droneCount; i++) {
    if (k.led[i] === 1) {
      out.push({x: k.positions[i * 3], y: k.positions[i * 3 + 1], z: k.positions[i * 3 + 2]})
    }
  }
  return out
}

function sameShow(a: CompiledShow, b: CompiledShow): boolean {
  if (a.duration !== b.duration || a.keyframes.length !== b.keyframes.length) {
    return false
  }
  for (let k = 0; k < a.keyframes.length; k++) {
    for (const field of ["positions", "colors", "led"] as const) {
      const x = a.keyframes[k][field]
      const y = b.keyframes[k][field]
      if (x.length !== y.length) {
        return false
      }
      for (let i = 0; i < x.length; i++) {
        if (x[i] !== y[i]) {
          return false
        }
      }
    }
  }
  return JSON.stringify(a.segments) === JSON.stringify(b.segments) && JSON.stringify(a.log) === JSON.stringify(b.log)
}

/** Seeded PRNG for test data. */
function rng(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// ---------------------------------------------------------------- validation
section("Validation and clamping")
{
  for (const preset of [OPENING, CELEBRATION, BENCHMARK_FIVE_SCENES]) {
    const r = validateShowSpec(preset)
    check(`${preset.title} is valid as authored`, r.changes.length === 0, r.changes.join("; "))
  }

  const messy = {
    version: "v0",
    title: "  Gala  ",
    droneCount: 999,
    extra: true,
    scenes: [
      {shape: "Circle", color: "red", sizeM: 120, holdS: "4", transitionS: 1},
      {shape: "text", text: "hello, world!", color: "#7fd0ff", sizeM: 10, holdS: 20, transitionS: 5, drones: 999},
      {shape: "dragon", color: "plaid", sizeM: "big", holdS: 3, transitionS: 3, text: "X", mood: "epic"},
      {shape: "heart", color: "gold", sizeM: 40, holdS: 3, transitionS: 3, note: "x".repeat(100)},
      {}, {}, {}, // 7 scenes: one too many
    ],
  }
  const r = validateShowSpec(messy)
  const s = r.spec
  check("droneCount clamped to 300", s.droneCount === 300)
  check("title trimmed", s.title === "Gala")
  check("7 scenes cut to 6", s.scenes.length === ShowSpecLimits.maxScenes)
  check("'Circle' -> ring", s.scenes[0].shape === "ring")
  check("'red' -> coral", s.scenes[0].color === "coral")
  check("sizeM 120 -> 80", s.scenes[0].sizeM === 80)
  check("holdS '4' -> 4", s.scenes[0].holdS === 4)
  check("transitionS 1 -> 2", s.scenes[0].transitionS === 2)
  check("text upper-cased, ',' dropped, cut to 8", s.scenes[1].text === "HELLO WO", JSON.stringify(s.scenes[1].text))
  check("hex color -> nearest palette (sky)", s.scenes[1].color === "sky", s.scenes[1].color)
  check("sizeM 10 -> 20", s.scenes[1].sizeM === 20)
  check("holdS 20 -> 10", s.scenes[1].holdS === 10)
  check("drones 999 -> 300", s.scenes[1].drones === 300)
  check("unknown shape -> ring", s.scenes[2].shape === "ring")
  check("unknown color -> warm", s.scenes[2].color === "warm")
  check("sizeM 'big' -> default 50", s.scenes[2].sizeM === 50)
  check("text dropped on a non-text shape", s.scenes[2].text === undefined)
  check("note cut to 80", s.scenes[3].note?.length === 80)
  const mustLog = ["version", "droneCount", "extra", "scene 1.shape", "scene 1.color", "scene 1.sizeM", "scene 2.text",
    "scene 3.mood", "scene 4.note", "scenes: 7 -> 6"]
  for (const key of mustLog) {
    check(`change logged: ${key}`, r.changes.some((c) => c.startsWith(key)), r.changes.join(" | "))
  }
  const empty = validateShowSpec(null)
  check("null -> one default scene", empty.spec.scenes.length === 1 && empty.spec.scenes[0].shape === "ring")
  console.log(`  messy input: ${r.changes.length} changes logged, e.g. "${r.changes[3]}"`)
}

// ---------------------------------------------------------------- shapes
section("Shapes: counts, extents, separation")
{
  const texts: Record<string, string> = {text: "HELLO"}
  for (const shape of SHAPE_KINDS as readonly ShapeKind[]) {
    for (const sizeM of [20, 50, 80]) {
      const f = buildFormation({
        shape,
        sizeM,
        text: texts[shape] ?? (shape === "text" ? "HELLO" : undefined),
        spacingM: 2,
        minSeparationM: ShowLimits.minSeparationM,
        maxPoints: 300,
        seed: 7,
      })
      const e = extentOf(f.points)
      const largest = Math.max(e.maxX - e.minX, e.maxY - e.minY, e.maxZ - e.minZ)
      const d = minPairDistance(f.points)
      const tag = `${shape} ${sizeM} m`
      check(`${tag}: 1..300 points`, f.points.length >= 1 && f.points.length <= 300, `${f.points.length}`)
      check(`${tag}: extent <= sizeM`, largest <= sizeM + EPS, `${largest.toFixed(2)}`)
      check(`${tag}: min separation >= 1.5 m`, d >= ShowLimits.minSeparationM - EPS, `${d.toFixed(3)}`)
    }
  }
  const hello = buildFormation({shape: "text", text: "HELLO", sizeM: 70, spacingM: 2, minSeparationM: 1.5, maxPoints: 300, seed: 1})
  console.log(`  HELLO 70 m: ${hello.points.length} drones, min separation ${minPairDistance(hello.points).toFixed(2)} m`)
  const long = buildFormation({shape: "text", text: "ABCDEFGH", sizeM: 80, spacingM: 2, minSeparationM: 1.5, maxPoints: 80, seed: 1})
  check("8 letters fit into 80 drones by widening the spacing", long.points.length <= 80 && long.spacingM > 2,
    `${long.points.length} pts, spacing ${long.spacingM.toFixed(2)}`)
  const forced = buildFormation({shape: "text", text: "2027", sizeM: 24, spacingM: 2, minSeparationM: 1.5, maxPoints: 300, forcedCount: 300, seed: 1})
  check("forced count gives exactly 300 points", forced.points.length === 300 && forced.forced)
  console.log(`  "2027" 24 m forced 300: min separation ${minPairDistance(forced.points).toFixed(2)} m (too dense on purpose)`)
}

// ---------------------------------------------------------------- assignment
section("Assignment: optimal against brute force")
{
  const rand = rng(42)
  const permute = (n: number): number[][] => {
    if (n === 1) return [[0]]
    const out: number[][] = []
    for (const p of permute(n - 1)) {
      for (let k = 0; k <= p.length; k++) {
        out.push([...p.slice(0, k), n - 1, ...p.slice(k)])
      }
    }
    return out
  }
  for (let trial = 0; trial < 25; trial++) {
    const n = 2 + (trial % 6)
    const a = Array.from({length: n * 3}, () => rand() * 100)
    const b = Array.from({length: n * 3}, () => rand() * 100)
    const got = assignMinSquared(a, b, n)
    let best = Infinity
    for (const p of permute(n)) {
      best = Math.min(best, assignmentCost(a, b, p))
    }
    check(`trial ${trial} (n=${n}) optimal`, Math.abs(assignmentCost(a, b, got) - best) < 1e-6)
  }
  // LAPJV against the Hungarian reference: random, tie-heavy integer grids, and duplicates.
  const costOf = (cost: Float64Array, n: number, p: Int32Array): number => {
    let t = 0
    for (let i = 0; i < n; i++) t += cost[i * n + p[i]]
    return t
  }
  const isPerm = (p: Int32Array, n: number): boolean => new Set(Array.from(p)).size === n && p.every((j) => j >= 0 && j < n)
  let agree = 0
  const cases = 120
  for (let trial = 0; trial < cases; trial++) {
    const n = 1 + Math.floor(rand() * 80)
    const kind = trial % 3
    const cost = new Float64Array(n * n)
    for (let k = 0; k < n * n; k++) {
      cost[k] = kind === 0 ? rand() * 1000 : kind === 1 ? Math.floor(rand() * 6) : Math.floor(rand() * 3) * 7.5
    }
    const jv = solveAssignment(cost, n)
    const hu = solveAssignmentHungarian(cost, n)
    if (isPerm(jv, n) && Math.abs(costOf(cost, n, jv) - costOf(cost, n, hu)) < 1e-6) agree++
  }
  check(`LAPJV matches the Hungarian optimum on ${cases} random and tie-heavy matrices`, agree === cases, `${agree}/${cases}`)

  const n = 300
  const a = Array.from({length: n * 3}, () => rand() * 100)
  const b = Array.from({length: n * 3}, () => rand() * 100)
  const t0 = performance.now()
  const got = assignMinSquared(a, b, n)
  const ms = performance.now() - t0
  const cost = new Float64Array(n * n)
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      cost[i * n + j] = (a[i * 3] - b[j * 3]) ** 2 + (a[i * 3 + 1] - b[j * 3 + 1]) ** 2 + (a[i * 3 + 2] - b[j * 3 + 2]) ** 2
    }
  }
  const t1 = performance.now()
  const ref = solveAssignmentHungarian(cost, n)
  const msHu = performance.now() - t1
  check("n=300 gives a permutation", isPerm(got, n))
  check("n=300 LAPJV cost = Hungarian cost", Math.abs(assignmentCost(a, b, got) - assignmentCost(a, b, ref)) < 1e-6)
  console.log(`  n=300 random points: LAPJV ${ms.toFixed(1)} ms, Hungarian ${msHu.toFixed(1)} ms`)
}

// ---------------------------------------------------------------- compiler
section("Compiler: determinism, counts, bounds")
{
  const env = DEFAULT_ENVELOPE
  for (const preset of [OPENING, CELEBRATION, BENCHMARK_FIVE_SCENES]) {
    const a = compileShow(preset)
    const b = compileShow(preset)
    const c = compileShow(preset, {seed: 99})
    const tag = preset.title
    check(`${tag}: same input and seed -> identical output`, sameShow(a, b))
    check(`${tag}: no changes logged for a valid preset`, a.log.length === 0, a.log.join("; "))
    check(`${tag}: seed changes 3D shapes only`, preset === BENCHMARK_FIVE_SCENES ? !sameShow(a, c) : true)
    check(`${tag}: ${preset.scenes.length + 2} keyframes`, a.keyframes.length === preset.scenes.length + 2)

    const N = a.droneCount
    for (const k of a.keyframes) {
      check(`${tag}: keyframe sizes`, k.positions.length === N * 3 && k.colors.length === N * 3 && k.led.length === N)
    }
    a.scenes.forEach((sc, s) => {
      const key = a.keyframes[s + 1]
      const lit = Array.from(key.led).filter((x) => x === 1).length
      check(`${tag} scene ${s + 1}: lit drones = active count (${sc.activeCount})`, lit === sc.activeCount)
      check(`${tag} scene ${s + 1}: active + reserve = N`, sc.activeCount + sc.reserveCount === N)
      if (preset.scenes[s].drones !== undefined) {
        check(`${tag} scene ${s + 1}: forced count honored`, sc.activeCount === preset.scenes[s].drones)
      }
      let inside = true
      for (let i = 0; i < N; i++) {
        const x = key.positions[i * 3]
        const y = key.positions[i * 3 + 1]
        const z = key.positions[i * 3 + 2]
        if (y < env.altitudeMinM - EPS || y > env.altitudeMaxM + EPS || Math.abs(x) > env.halfWidthM + EPS || Math.abs(z) > env.halfDepthM + EPS) {
          inside = false
        }
      }
      check(`${tag} scene ${s + 1}: every drone inside 20..100 m and the geofence`, inside)
      if (preset.scenes[s].drones === undefined) {
        const d = minPairDistance(activePoints(a, s + 1))
        check(`${tag} scene ${s + 1}: formation min separation >= 1.5 m`, d >= 1.5 - EPS, d.toFixed(3))
      }
    })
    const padY = Math.max(...Array.from(a.keyframes[0].positions).filter((_, i) => i % 3 === 1))
    check(`${tag}: starts on the pad`, padY === 0)
    const landY = Math.max(...Array.from(a.keyframes[a.keyframes.length - 1].positions).filter((_, i) => i % 3 === 1))
    check(`${tag}: lands on the pad`, landY === 0)
    let contiguous = a.segments[0].t0 === 0
    for (let i = 1; i < a.segments.length; i++) {
      contiguous = contiguous && Math.abs(a.segments[i].t0 - a.segments[i - 1].t1) < EPS
    }
    check(`${tag}: segments contiguous, duration ${a.duration} s`, contiguous && Math.abs(a.segments[a.segments.length - 1].t1 - a.duration) < EPS)
    console.log(
      `  ${tag}: ${a.duration} s, active ${a.scenes.map((s) => `${s.label} ${s.activeCount}`).join(", ")}; ` +
        `peak speeds ${a.segments.filter((s) => s.kind !== "hold").map((s) => `${s.kind} ${s.peakSpeedMps.toFixed(1)}`).join(", ")} m/s`,
    )
  }
  const opening = compileShow(OPENING)
  check("Opening is 78 s (about 70 in the spec)", opening.duration === 78, `${opening.duration}`)
  check("Celebration is 84 s (about 60 in the spec)", compileShow(CELEBRATION).duration === 84, `${compileShow(CELEBRATION).duration}`)
}

section("Compiler: computed takeoff and landing")
{
  for (const [spec, opts] of [[OPENING, {}], [CELEBRATION, {}], [BENCHMARK_FIVE_SCENES, {}], [CROSSFIRE, CROSSFIRE_OPTIONS]] as const) {
    const c = compileShow(spec, opts)
    const take = c.segments[0]
    const land = c.segments[c.segments.length - 1]
    const tag = spec.title
    check(`${tag}: takeoff = ceil(1.5 d / 5 + 0.5)`, take.kind === "takeoff" && take.t1 - take.t0 === Math.ceil((1.5 * take.maxDistanceM) / 5 + 0.5))
    check(`${tag}: landing = ceil(1.5 d / 5 + 0.5)`, land.kind === "landing" && land.t1 - land.t0 === Math.ceil((1.5 * land.maxDistanceM) / 5 + 0.5))
    check(`${tag}: takeoff and landing within 5 m/s`, take.peakSpeedMps <= 5 && land.peakSpeedMps <= 5,
      `${take.peakSpeedMps.toFixed(2)}, ${land.peakSpeedMps.toFixed(2)}`)
    check(`${tag}: scene 1's authored transitionS is not used`, take.t1 - take.t0 === c.takeoffS && c.takeoffS !== spec.scenes[0].transitionS)
    for (const g of c.segments.filter((x) => x.kind === "transition")) {
      check(`${tag}: transition into scene ${g.sceneIndex + 1} keeps its authored duration`,
        g.t1 - g.t0 === spec.scenes[g.sceneIndex].transitionS)
    }
  }
  check("safeDurationS(80) = 25", safeDurationS(80) === 25)
}

section("Compiler: envelope clamp")
{
  const ring80 = {version: "skycue.show.v1", title: "Clamp", droneCount: 300,
    scenes: [{shape: "ring", color: "sky", sizeM: 80, holdS: 3, transitionS: 8}]}
  const free = compileShow(ring80)
  check("80 m ring at 60 m fits the 100 m cap untouched", free.scenes[0].envelopeScale === 1 && free.log.length === 0)
  const capped = compileShow(ring80, {envelope: {altitudeMaxM: 90}})
  const top = Math.max(...activePoints(capped, 1).map((p) => p.y))
  check("cap 90 m: ring scaled to about 60 m", Math.abs(capped.scenes[0].spec.sizeM - 60) < 0.01, `${capped.scenes[0].spec.sizeM}`)
  check("cap 90 m: top drone <= 90 m", top <= 90 + EPS, top.toFixed(3))
  check("cap 90 m: change logged", capped.log.some((l) => l.includes("80 m -> 60 m")), capped.log.join("; "))
  const narrow = compileShow({...ring80, scenes: [{shape: "wave", color: "mint", sizeM: 80, holdS: 3, transitionS: 8}]},
    {envelope: {halfWidthM: 30}})
  const wide = Math.max(...activePoints(narrow, 1).map((p) => Math.abs(p.x)))
  check("geofence 30 m: wave scaled to fit", wide <= 30 + EPS && narrow.log.length === 1, `${wide.toFixed(2)}`)
  const big = compileShow({...ring80, scenes: [{shape: "sphere", color: "white", sizeM: 150, holdS: 3, transitionS: 8}]})
  check("sizeM 150 clamped to 80 by validation and logged", big.scenes[0].spec.sizeM === 80 && big.log.some((l) => l.includes("150 -> 80")))
}

// ---------------------------------------------------------------- evaluate
section("Evaluate: pure function of time")
{
  const show = compileShow(OPENING)
  const frame = createShowFrame(show)
  const eq = (x: Float32Array, y: Float32Array, tol = 1e-5): boolean => x.every((v, i) => Math.abs(v - y[i]) <= tol)
  evaluate(show, 0, frame)
  check("t=0 is the pad keyframe", eq(frame.positions, show.keyframes[0].positions))
  evaluate(show, show.duration, frame)
  check("t=end is the landed keyframe", eq(frame.positions, show.keyframes[show.keyframes.length - 1].positions))
  const hold = show.segments.find((s) => s.kind === "hold" && s.sceneIndex === 1)!
  evaluate(show, (hold.t0 + hold.t1) / 2, frame)
  check("mid-hold of scene 2 is its keyframe", eq(frame.positions, show.keyframes[2].positions))
  check("mid-hold LEDs match", eq(frame.ledOn, show.keyframes[2].led))
  const tr = show.segments.find((s) => s.kind === "transition")!
  evaluate(show, (tr.t0 + tr.t1) / 2, frame)
  const mid = show.keyframes[tr.from].positions.map((v, i) => (v + show.keyframes[tr.to].positions[i]) / 2)
  check("smoothstep is 0.5 at the middle of a transition", eq(frame.positions, mid, 1e-4))
  let continuous = true
  for (const s of show.segments) {
    const before = Float32Array.from(evaluate(show, s.t1 - 1e-4, frame).positions)
    const after = evaluate(show, s.t1 + 1e-4, frame).positions
    continuous = continuous && eq(before, after, 1e-2)
  }
  check("positions continuous across every segment boundary", continuous)
  const fresh = Float32Array.from(evaluate(show, 17.3).positions)
  evaluate(show, 3, frame)
  evaluate(show, 60, frame)
  check("evaluate(17.3) does not depend on earlier calls", eq(evaluate(show, 17.3, frame).positions, fresh, 0))
  check("t<0 and t>duration clamp", eq(evaluate(show, -5).positions, show.keyframes[0].positions))
  check("label at 0 is idle copy", sceneLabelAt(show, 0) === "300 drones ready")
  const helloHold = show.segments.find((s) => s.kind === "hold" && s.sceneIndex === 2)!
  const landing = show.segments[show.segments.length - 1]
  const sunHold = show.segments.find((s) => s.kind === "hold" && s.sceneIndex === 0)!
  check("label during takeoff is Takeoff", sceneLabelAt(show, 1) === "Takeoff", sceneLabelAt(show, 1))
  check("label during the Sun hold", sceneLabelAt(show, sunHold.t0 + 1) === "Scene 1 of 3 · Sun", sceneLabelAt(show, sunHold.t0 + 1))
  check("label during HELLO hold", sceneLabelAt(show, helloHold.t0 + 1) === "Scene 3 of 3 · HELLO", sceneLabelAt(show, helloHold.t0 + 1))
  check("label during landing", sceneLabelAt(show, landing.t0 + 1) === "Landing")
  check("clock format", formatClock(0) === "0:00" && formatClock(44) === "0:44" && formatClock(61.9) === "1:01")
  check("elapsed / total", formatClockPair(31.4, 72) === "0:31 / 1:12", formatClockPair(31.4, 72))
}

// ---------------------------------------------------------------- safety
const fmtIssues = (r: SafetyReport): string => r.issues.map((i) => `${i.type}@seg${i.segmentIndex} ${i.value.toFixed(2)}`).join(", ")

section("Safety: hash against brute force")
{
  const rand = rng(7)
  let agree = 0
  const trials = 60
  for (let trial = 0; trial < trials; trial++) {
    const n = 2 + Math.floor(rand() * 200)
    const spread = trial % 3 === 0 ? 4 : trial % 3 === 1 ? 30 : 120
    const pts = Float32Array.from({length: n * 3}, () => (rand() - 0.5) * spread + (rand() < 0.02 ? 500 : 0))
    let brute = Infinity
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        brute = Math.min(brute, Math.hypot(pts[i * 3] - pts[j * 3], pts[i * 3 + 1] - pts[j * 3 + 1], pts[i * 3 + 2] - pts[j * 3 + 2]))
      }
    }
    const got = minSeparation(pts, n, 1.5)
    // Exact below 2 x minSeparation (3 m); beyond that the hash reports Infinity.
    if ((brute < 3 && Math.abs(got - brute) < 1e-5) || (brute >= 3 && got === Infinity)) agree++
  }
  check(`hash closest pair = brute force on ${trials} random sets (exact below 3 m)`, agree === trials, `${agree}/${trials}`)
}

section("Safety: detection")
{
  const opening = compileShow(OPENING)
  const ro = checkShow(opening)
  check("Opening: zero issues", ro.issues.length === 0, fmtIssues(ro))
  check("Opening: closest pass >= 1.5 m", ro.closestPassM >= 1.5, ro.closestPassM.toFixed(3))
  const moves = opening.segments.filter((g) => g.from !== g.to).length
  const holds = opening.segments.length - moves
  check(`Opening: ${MOVE_SAMPLES} samples per move plus one per hold`, ro.samples === moves * MOVE_SAMPLES + holds, `${ro.samples}`)
  console.log(`  Opening: 0 issues, closest pass ${ro.closestPassM.toFixed(2)} m at ${ro.closestPassTime.toFixed(2)} s, ${ro.samples} samples`)

  const cel = compileShow(CELEBRATION)
  const rc = checkShow(cel)
  check("Celebration: at least one issue", rc.issues.length >= 1)
  check("Celebration: density issues only", rc.issues.every((i) => i.type === "density"), fmtIssues(rc))
  check("Celebration: every issue is on 2027 and fixed by Respace", rc.issues.every((i) => i.fix === "respace" && i.fixSceneIndex === 2))
  const hold = rc.issues.find((i) => i.segmentKind === "hold")!
  const holdSeg = cel.segments[hold.segmentIndex]
  check("Celebration: hold issue time = the hold start", Math.abs(hold.time - holdSeg.t0) < 1e-9)
  check("Celebration: value < 1.5 and limit 1.5", hold.value < 1.5 && hold.limit === 1.5)
  const loc = hold.location
  check("Celebration: location inside the 2027 formation (near 60 m, image plane)",
    Math.abs(loc.z) < 1 && loc.y > 50 && loc.y < 70 && Math.abs(loc.x) < 13, JSON.stringify(loc))
  const [i0, j0] = hold.drones
  const k = cel.keyframes[holdSeg.from].positions
  const pair = Math.hypot(k[i0 * 3] - k[j0 * 3], k[i0 * 3 + 1] - k[j0 * 3 + 1], k[i0 * 3 + 2] - k[j0 * 3 + 2])
  check("Celebration: reported pair distance = value", Math.abs(pair - hold.value) < 1e-5)
  check("Celebration: issues sorted by time", rc.issues.every((x, n) => n === 0 || rc.issues[n - 1].time <= x.time))
  console.log(`  Celebration: ${rc.issues.length} issues (${fmtIssues(rc)}), first at ${rc.issues[0].time.toFixed(2)} s`)

  const fast = compileShow({...OPENING, scenes: OPENING.scenes.map((sc, n) => (n === 2 ? {...sc, transitionS: 5} : sc))})
  const rf = checkShow(fast)
  check("Heart -> HELLO in 5 s: one speed issue", rf.issues.length === 1 && rf.issues[0].type === "speed" && rf.issues[0].fix === "slowDown",
    fmtIssues(rf))
  const seg = fast.segments[rf.issues[0].segmentIndex]
  check("speed value = 1.5 * maxDistance / duration exactly", Math.abs(rf.issues[0].value - (1.5 * seg.maxDistanceM) / (seg.t1 - seg.t0)) < 1e-9)
  check("speed issue time = middle of the transition", Math.abs(rf.issues[0].time - (seg.t0 + seg.t1) / 2) < 1e-9)

  const low = compileShow({...OPENING, scenes: [OPENING.scenes[0]]}, {envelope: {altitudeMinM: 0}})
  const rl = checkShow(low, {...DEFAULT_SAFETY_LIMITS, altitudeMinM: 40})
  check("bounds: a 40 m floor flags the 35 m sun rays", rl.issues.some((i) => i.type === "bounds" && i.fix === null), fmtIssues(rl))
}

section("Safety: Respace (Celebration)")
{
  const cel = compileShow(CELEBRATION)
  const before = checkShow(cel)
  const t0 = performance.now()
  const fixed = applyFix(cel, before, before.issues[0])!
  const ms = performance.now() - t0
  check("Respace returns a result", fixed !== null)
  check("Celebration: zero issues after Respace", fixed.report.issues.length === 0, fmtIssues(fixed.report))
  check("closest pass after Respace >= 1.5 m", fixed.report.closestPassM >= 1.5, fixed.report.closestPassM.toFixed(3))
  const full = checkShow(fixed.show)
  check("partial recheck = full check (issues)", full.issues.length === fixed.report.issues.length)
  check("partial recheck = full check (closest pass)", Math.abs(full.closestPassM - fixed.report.closestPassM) < 1e-9)
  check("partial recheck evaluated fewer samples", fixed.report.samples < full.samples, `${fixed.report.samples} vs ${full.samples}`)
  check("Respace keeps the keyframes before 2027", fixed.show.keyframes[2] === cel.keyframes[2] && fixed.show.keyframes[1] === cel.keyframes[1])
  check("Respace reuses unaffected formations", fixed.show.scenes[0] === cel.scenes[0] && fixed.show.scenes[1] === cel.scenes[1])
  const s3 = fixed.show.scenes[2]
  check("Respace grows 2027 to the 80 m bound", Math.abs(s3.spec.sizeM - 80) < 1e-6, `${s3.spec.sizeM}`)
  check("bounds stopped it, so drones were turned off", s3.activeCount < 300 && s3.spec.drones === s3.activeCount, `${s3.activeCount}`)
  check("turned-off drones move to the reserve (LEDs off)", s3.reserveCount === 300 - s3.activeCount)
  const sep = minSeparation(s3.slots, s3.activeCount)
  check("2027 formation spacing now >= 1.5 m", sep >= 1.5, sep.toFixed(3))
  check("the change is logged once", fixed.show.log.filter((l) => l.startsWith("Respace scene 3 (2027)")).length === 1, fixed.show.log.join(" | "))
  check("Respace is deterministic", sameShow(fixed.show, respace(cel, before, 2).show))
  check("Respace kept every move within 5 m/s", fixed.show.segments.every((g) => g.peakSpeedMps <= 5))
  console.log(`  ${fixed.change}`)
  console.log(`  after: ${fixed.report.issues.length} issues, closest pass ${fixed.report.closestPassM.toFixed(2)} m; fix + recheck ${ms.toFixed(1)} ms (Node)`)

  // A mild density issue scales without turning drones off.
  const mild = compileShow({...OPENING, scenes: [{shape: "ring", color: "sky", sizeM: 30, holdS: 4, transitionS: 8, drones: 70}]})
  const rm = checkShow(mild)
  const fm = applyFix(mild, rm, rm.issues[0])!
  check("mild case: ring 30 m with 70 drones is too dense", rm.issues.some((i) => i.type === "density"), fmtIssues(rm))
  check("mild case: Respace scales by the needed factor plus 5 %", fm.show.scenes[0].activeCount === 70 && fm.report.issues.length === 0,
    `${fm.change}; ${fmtIssues(fm.report)}`)
  console.log(`  mild case: ${fm.change}`)
}

section("Safety: Slow down and Crossfire (dev)")
{
  const xf = compileShow(CROSSFIRE, CROSSFIRE_OPTIONS)
  const rx = checkShow(xf)
  const move = xf.segments.find((g) => g.kind === "transition")!
  check("Crossfire: 80 m in 2 s", Math.abs(move.maxDistanceM - 80) < 1e-4 && move.t1 - move.t0 === 2, `${move.maxDistanceM}`)
  check("Crossfire: exactly one issue, speed, 60 m/s, fixed by Slow down",
    rx.issues.length === 1 && rx.issues[0].type === "speed" && Math.abs(rx.issues[0].value - 60) < 1e-4 && rx.issues[0].fix === "slowDown",
    fmtIssues(rx))
  const fx = slowDown(xf, rx, 1)
  const fixedMove = fx.show.segments.find((g) => g.kind === "transition")!
  check("Slow down: transitionS = ceil(1.5 * 80 / 5 + 0.5) = 25", fixedMove.t1 - fixedMove.t0 === 25)
  check("Crossfire: zero issues after Slow down", fx.report.issues.length === 0, fmtIssues(fx.report))
  check("Slow down rechecked one segment", fx.rechecked.length === 1 && fx.report.samples === MOVE_SAMPLES)
  check("Slow down re-timed the later segments", fx.show.duration === xf.duration + 23 && fx.show.keyframes === xf.keyframes)
  const full = checkShow(fx.show)
  check("Slow down: partial recheck = full check", full.issues.length === 0 && Math.abs(full.closestPassM - fx.report.closestPassM) < 1e-9)
  console.log(`  ${fx.change}; after: ${fx.report.issues.length} issues`)

  const naive = compileShow(CROSSFIRE, CROSSFIRE_NAIVE_OPTIONS)
  const rn = checkShow(naive)
  const crossing = rn.issues.filter((i) => i.type === "density" && i.segmentKind !== "hold")
  check("assignment off: the sampler finds crossing paths in the moves", crossing.length >= 1, fmtIssues(rn))
  check("assignment off: crossings get no fix button (both ends are well spaced)", crossing.every((i) => i.fix === null))
  check("assignment off: holds are still well spaced", rn.issues.every((i) => i.segmentKind !== "hold"))
  console.log(`  assignment off: ${fmtIssues(rn)}`)
}

// ---------------------------------------------------------------- benchmark
section("Compile benchmark (Node)")
{
  const runs = 7
  const time = (spec: unknown): number[] => {
    const out: number[] = []
    for (let i = 0; i < runs; i++) {
      const t0 = performance.now()
      compileShow(spec)
      out.push(performance.now() - t0)
    }
    return out.sort((x, y) => x - y)
  }
  for (const spec of [BENCHMARK_FIVE_SCENES, OPENING, CELEBRATION]) {
    const ms = time(spec)
    const show = compileShow(spec)
    const c: number[] = []
    for (let i = 0; i < runs; i++) {
      const t0 = performance.now()
      checkShow(show)
      c.push(performance.now() - t0)
    }
    c.sort((x, y) => x - y)
    console.log(
      `  ${spec.title} (${spec.scenes.length} scenes, 300 drones): compile median ${ms[runs >> 1].toFixed(1)} ms, ` +
        `max ${ms[runs - 1].toFixed(1)} ms; safety check median ${c[runs >> 1].toFixed(1)} ms`,
    )
    if (spec === BENCHMARK_FIVE_SCENES) {
      check("5-scene compile under 1.5 s (Node)", ms[runs - 1] < 1500)
    }
  }
}

console.log(`\n${failed === 0 ? "PASS" : "FAIL"}: ${passed} passed, ${failed} failed`)
process.exit(failed === 0 ? 0 : 1)
