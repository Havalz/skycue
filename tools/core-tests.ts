// SKYCUE Core tests (spec v1, P2 and P3). Run from the repo root:
//
//   npx tsx tools/core-tests.ts
//
// No other dependencies. Covers validation and clamping, shapes, the optimal
// assignment, compiler determinism, counts and bounds, the envelope clamp,
// computed takeoff and landing, evaluate(), the safety checker (detection,
// sampling, partial rechecks), both fixes (Respace, Slow down), Crossfire, and
// the compile and check benchmark. After P3: staged = sync, the bounds
// property test over random valid ShowSpecs, the baked presets drift test and
// the card copy. After P4 live test 2: the resumable assignment, the move
// Respace, Fix all on the two live AI shows (tools/fixtures/), and every
// issue having a fix. Exits with code 1 on any failure.

import {
  assignMinSquared,
  assignMinSquaredSteps,
  assignmentCost,
  solveAssignment,
  solveAssignmentHungarian,
  solveAssignmentSteps,
} from "../Assets/_Prototype/Scripts/Core/Assignment"
import {hydrateEntry, hydrateReport, hydrateShow, roundShow, serializeReport, serializeShow} from "../Assets/_Prototype/Scripts/Core/Bake"
import {
  ChunkPlanner,
  ENGINE_PAUSE_LIMIT_MS,
  type FramePlanner,
  OWN_CHUNK_LIMIT_MS,
  enginePauseExcessMs,
  ownChunkMs,
  planFrames,
  stageClass,
} from "../Assets/_Prototype/Scripts/Core/ChunkPlanner"
import {
  type CompiledShow,
  DEFAULT_ENVELOPE,
  type Steps,
  ShowLimits,
  compileShow,
  compileShowSteps,
  safeDurationS,
} from "../Assets/_Prototype/Scripts/Core/Compiler"
import {
  advanceShowTime,
  createShowFrame,
  evaluate,
  formatClock,
  formatClockPair,
  playbackRateAt,
  sceneLabelAt,
  consoleHeadingAt,
  formatClockEnds,
} from "../Assets/_Prototype/Scripts/Core/Evaluate"
import {
  FIX_ALL_KEY,
  applyFix,
  applyFixLoopSteps,
  cardAfterFix,
  fixAll,
  fixAllSteps,
  fixButtonFor,
  fixedCardCopy,
  prepareFixes,
  prepareFixesSteps,
  respace,
  respaceMove,
  slowDown,
  worstIssue,
} from "../Assets/_Prototype/Scripts/Core/Fixes"
import {
  BENCHMARK_FIVE_SCENES,
  CELEBRATION,
  CROSSFIRE,
  CROSSFIRE_NAIVE_OPTIONS,
  CROSSFIRE_OPTIONS,
  OPENING,
  PRESETS,
} from "../Assets/_Prototype/Scripts/Core/Presets"
import {BAKED_PRESETS} from "../Assets/_Prototype/Scripts/Core/PresetsBaked"
import {
  DEFAULT_SAFETY_LIMITS,
  MOVE_SAMPLES,
  SAMPLES_PER_STAGE,
  type SafetyReport,
  checkShow,
  checkShowSteps,
  groupIssues,
  minSeparation,
} from "../Assets/_Prototype/Scripts/Core/Safety"
import {buildFormation, extentOf} from "../Assets/_Prototype/Scripts/Core/Shapes"
import {CURVE_STEPS, cumulativeLength, parseSvgPath, sampleByArcLength} from "../Assets/_Prototype/Scripts/Core/SvgPath"
import {LOGO_MARK} from "../Assets/_Prototype/Scripts/Core/LogoMark"
import {fitLabel, labelWidthCm, trackedWidthCm} from "../Assets/_Prototype/Scripts/Core/LabelWidth"
import {
  DOWNLOAD_FAILED,
  LOGO_MAX_BYTES,
  LogoReject,
  clearRegisteredLogos,
  fitLogoName,
  logoBaseName,
  parseSvgLogo,
  registerLogo,
  registeredLogo,
  tileReason,
  utf8Bytes,
} from "../Assets/_Prototype/Scripts/Core/SvgLogo"
import {LOGO_BADGE_SVG, LOGO_FIXTURE_FILES, LOGO_PEAKS_SVG} from "../Assets/_DevTests/Leaf/LogoFixtures"
import {
  LOGO_FINALE_SCENE,
  LOGO_ID_MAX_CHARS,
  PROMPT_MAX_CHARS,
  SHAPE_KINDS,
  SHOW_SPEC_VERSION,
  type ShapeKind,
  type ShowSpec,
  ShowSpecLimits,
  TEXT_CHARSET,
  applyLogo,
  cleanPrompt,
  collapsePrompt,
  validateShowSpec,
} from "../Assets/_Prototype/Scripts/Core/ShowSpec"
import {Copy, Intensity, Layout, Motion, SHOW_COLOR_NAMES, ShowPalette, Typography, cardNumbers, formatNumber} from "../Assets/_Prototype/Scripts/Core/Tokens"
import {Venue, type Vec3M} from "../Assets/_Prototype/Scripts/Core/Venue"
import {BAKED_FILE, BAKED_SIZE_LIMIT_BYTES, bakeAll, bakeInputsHash} from "./bake-common"
import {LOGO_TS_FILE, extractLogoPaths, readLogoMark, renderLogoMarkFile} from "./logo-common"
import {AI_LIVE2_PROMPT1, AI_LIVE2_PROMPT3, AI_LIVE3_PROMPT2} from "../Assets/_DevTests/Leaf/AiFixtures"
import {
  OPEN_SITE,
  PREVIEW_SITE,
  Sky,
  angleOfSize,
  blendedSize,
  elevationDeg,
  headingDirection,
  headingOf,
  liftEase,
  liftPhases,
  liftPose,
  liftRevealWeight,
  logLerp,
  pickSiteProfile,
  revealLevel,
  revealedLed,
  sizeForAngle,
  skyAnchor,
  skyVisibility,
  stepLift,
  venueOpacity,
} from "../Assets/_Prototype/Scripts/Core/SiteProfile"
import {
  type BakedSiteMask,
  MASK_SOFT_EDGE_DEG,
  type SiteMask,
  decodeSiteMask,
  distanceToObjectDeg,
  isObjectAt,
  siteMaskLevel,
} from "../Assets/_Prototype/Scripts/Core/SiteMask"
import {PREVIEW_SITE_MASK_BAKED} from "../Assets/_Prototype/Scripts/Core/SiteMaskBaked"
import {readFileSync} from "node:fs"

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

// ---------------------------------------------------------------- SVG path and the logo (P6)
section("SVG path data: commands, relative = absolute, subpaths, rejection, even spacing (P6)")
{
  const logs: string[] = []
  const parse = (d: string) => parseSvgPath(d, (line) => logs.push(line))
  const near = (a: {x: number; y: number}, x: number, y: number) => Math.abs(a.x - x) < 1e-9 && Math.abs(a.y - y) < 1e-9
  const last = <T,>(a: readonly T[]): T => a[a.length - 1]

  // Each command, absolute.
  const m = parse("M3 4")
  check("M alone draws nothing and is rejected", m === null && last(logs).includes("draws nothing"), last(logs))
  const l = parse("M0 0 L10 0")!
  check("M, L: one open polyline (0,0) -> (10,0)", l.length === 1 && !l[0].closed && l[0].pts.length === 2 && near(l[0].pts[1], 10, 0))
  const hv = parse("M0 0 H10 V5")!
  check("H, V: horizontal then vertical", hv[0].pts.length === 3 && near(hv[0].pts[1], 10, 0) && near(hv[0].pts[2], 10, 5))
  const c = parse("M0 0 C0 10 10 10 10 0")!
  check(`C: flattened into ${CURVE_STEPS} segments, exact ends, midpoint (5, 7.5)`,
    c[0].pts.length === CURVE_STEPS + 1 && near(c[0].pts[CURVE_STEPS], 10, 0) && near(c[0].pts[CURVE_STEPS / 2], 5, 7.5))
  const s = parse("M0 0 C0 10 10 10 10 0 S20 -10 20 0")!
  check("S: first control reflects the previous C (midpoint (15, -7.5))", near(s[0].pts[CURVE_STEPS + CURVE_STEPS / 2], 15, -7.5) && near(last(s[0].pts), 20, 0))
  const s0 = parse("M0 0 S10 10 10 0")!
  check("S with no previous C: first control is the current point (midpoint (5, 3.75))", near(s0[0].pts[CURVE_STEPS / 2], 5, 3.75), JSON.stringify(s0[0].pts[CURVE_STEPS / 2]))
  const q = parse("M0 0 Q5 10 10 0")!
  check("Q: midpoint (5, 5)", q[0].pts.length === CURVE_STEPS + 1 && near(q[0].pts[CURVE_STEPS / 2], 5, 5))
  const t = parse("M0 0 Q5 10 10 0 T20 0")!
  check("T: control reflects the previous Q (midpoint (15, -5))", near(t[0].pts[CURVE_STEPS + CURVE_STEPS / 2], 15, -5))
  const z = parse("M0 0 L10 0 L10 10 Z")!
  check("Z: closes the subpath (3 points, closed)", z.length === 1 && z[0].closed && z[0].pts.length === 3)
  const zl = parse("M0 0 L10 0 L10 10 Z L0 10")!
  check("a drawing command after Z starts a new subpath at the subpath start",
    zl.length === 2 && zl[0].closed && near(zl[1].pts[0], 0, 0) && near(zl[1].pts[1], 0, 10))
  const implicit = parse("M0 0 10 0 10 10")!
  check("extra pairs after M are lines", implicit.length === 1 && implicit[0].pts.length === 3 && near(implicit[0].pts[2], 10, 10))
  const nums = parse("M0,0L1e1-0.5.5.5")!
  check("compact numbers: exponents, signs and '.5.5'", nums[0].pts.length === 3 && near(nums[0].pts[1], 10, -0.5) && near(nums[0].pts[2], 0.5, 0.5))

  // Relative = absolute, every command.
  const abs = parse("M10 10 L20 10 H30 V20 C30 30 40 30 40 20 S50 10 50 20 Q55 30 60 20 T70 20 Z M80 0 L90 0")!
  const rel = parse("m10 10 l10 0 h10 v10 c0 10 10 10 10 0 s10 -10 10 0 q5 10 10 0 t10 0 z m70 -10 l10 0")!
  let same = abs.length === rel.length
  for (let i = 0; same && i < abs.length; i++) {
    same = abs[i].closed === rel[i].closed && abs[i].pts.length === rel[i].pts.length &&
      abs[i].pts.every((p, k) => Math.abs(p.x - rel[i].pts[k].x) < 1e-9 && Math.abs(p.y - rel[i].pts[k].y) < 1e-9)
  }
  check("relative commands (m l h v c s q t z) give exactly the absolute geometry", same)
  check("relative m after z is measured from the closed subpath's start", rel.length === 2 && near(rel[1].pts[0], 80, 0))

  // Multiple subpaths.
  const multi = parse("M0 0 H10 M0 5 H10 M0 10 H10")!
  check("three subpaths stay three open polylines", multi.length === 3 && multi.every((p) => !p.closed && p.pts.length === 2))
  const mdots = sampleByArcLength(multi, 2, 1.5)
  check("sampling covers every subpath (6 points on each 10 m line at 2 m)", mdots.length === 18 &&
    [0, 5, 10].every((y) => mdots.filter((p) => Math.abs(p.y - y) < 1e-9).length === 6))

  // Rejection: one clear log line, no geometry.
  const before = logs.length
  const arc = parse("M0 0 A5 5 0 0 1 10 0")
  check("A (arc) is rejected with a clear log line", arc === null && logs.length === before + 1 &&
    logs[before].includes('unsupported command "A"') && logs[before].includes("M L H V C S Q T Z"), logs[before])
  check("any other letter is rejected too (x)", parse("M0 0 x 4") === null && last(logs).includes('"x"'))
  check("a missing number is rejected", parse("M0 0 L10") === null && last(logs).includes('"L" needs 2 numbers'), last(logs))
  check("data that does not start with M is rejected", parse("L10 10") === null && last(logs).includes("must start with M"), last(logs))
  check("garbage is rejected", parse("M0 0 L10 # 4") === null && last(logs).includes('unexpected "#"'), last(logs))
  console.log(`  rejection line: ${logs[before]}`)

  // Even spacing by arc length, the rule every outline shape uses.
  const line = sampleByArcLength(parse("M0 0 H100")!, 2, 1.5)
  const gaps = line.slice(1).map((p, i) => p.x - line[i].x)
  check("open line, 100 m at 2 m: 51 points, every gap 2 m", line.length === 51 && gaps.every((g) => Math.abs(g - 2) < 1e-9))
  const r = 20
  const k4 = (4 / 3) * Math.tan(Math.PI / 8) * r
  const circleD = `M${r} 0 C${r} ${k4} ${k4} ${r} 0 ${r} C${-k4} ${r} ${-r} ${k4} ${-r} 0 C${-r} ${-k4} ${-k4} ${-r} 0 ${-r} C${k4} ${-r} ${r} ${-k4} ${r} 0 Z`
  const circ = parse(circleD)!
  const L = cumulativeLength(circ[0])[circ[0].pts.length]
  const dots = sampleByArcLength(circ, 3, 1.5)
  const chords = dots.map((p, i) => Math.hypot(dots[(i + 1) % dots.length].x - p.x, dots[(i + 1) % dots.length].y - p.y))
  check("closed curve: floor(L / spacing) points, the start not repeated", dots.length === Math.floor(L / 3), `${dots.length} vs ${Math.floor(L / 3)}`)
  check("closed curve: chords between neighbours equal within 1 %", Math.max(...chords) / Math.min(...chords) < 1.01,
    `${Math.min(...chords).toFixed(3)}..${Math.max(...chords).toFixed(3)}`)
  check("closed curve: every chord at least the minimum separation", Math.min(...chords) >= 1.5)
  const crossing = sampleByArcLength(parse("M-10 0 H10 M0 -10 V10")!, 2, 1.5)
  check("a point closer than the minimum separation to another subpath's point is merged", crossing.length === 21 && minPairDistance(crossing) >= 1.5 - EPS,
    `${crossing.length} points, min ${minPairDistance(crossing).toFixed(2)} m`)
}

section("The SKYCUE mark: swappable SVG, generated LogoMark.ts, readable as drones (P6)")
{
  const fresh = readLogoMark()
  check("LogoMark.ts matches the SVG (run npx tsx tools/bake-presets.ts after a swap)",
    JSON.stringify(fresh) === JSON.stringify(LOGO_MARK), `svg ${fresh.svgSha256.slice(0, 12)} vs baked ${LOGO_MARK.svgSha256.slice(0, 12)}`)
  check("LogoMark.ts is exactly the rendered file", readFileSync(LOGO_TS_FILE, "utf8") === renderLogoMarkFile(fresh))
  const throws = (svg: string, part: string): boolean => {
    try {
      extractLogoPaths(svg)
      return false
    } catch (e) {
      return String(e).includes(part)
    }
  }
  check("an arc in the SVG stops the bake", throws('<svg><path d="M0 0 A5 5 0 0 1 10 0"/></svg>', 'unsupported command "A"'))
  check("a <circle> in the SVG stops the bake", throws('<svg><circle cx="5" cy="5" r="4"/></svg>', "unsupported element <circle>"))
  check("a transform stops the bake", throws('<svg><path transform="scale(2)" d="M0 0 L1 1"/></svg>', "transform"))
  check("an SVG with no path stops the bake", throws("<svg></svg>", "no <path>"))
  check("comments and the XML declaration are ignored", extractLogoPaths('<?xml version="1.0"?><!-- <circle/> --><svg><path d="M0 0 L1 1"/></svg>').length === 1)

  const v = validateShowSpec({version: SHOW_SPEC_VERSION, title: "Mark", droneCount: 300,
    scenes: [{shape: "logo", color: "gold", sizeM: 70, holdS: 6, transitionS: 8}]})
  check("\"logo\" is in the vocabulary and validates unchanged", SHAPE_KINDS.includes("logo") && v.changes.length === 0, v.changes.join("; "))
  check("\"SKYCUE\" maps to logo", validateShowSpec({scenes: [{shape: "SKYCUE"}]}).spec.scenes[0].shape === "logo")

  // Readable as drone dots at 60 to 80 m with the default 300 drones: the spacing stays at the
  // default 2 m, every stroke keeps its dots (only shared joints merge), nothing closer than 1.5 m.
  for (const sizeM of [60, 70, 80]) {
    const f = buildFormation({shape: "logo", sizeM, spacingM: 2, minSeparationM: 1.5, maxPoints: 300, seed: 1})
    const e = extentOf(f.points)
    const w = e.maxX - e.minX
    const h = e.maxY - e.minY
    check(`logo ${sizeM} m: default spacing kept (2 m), not widened`, f.spacingM === 2 && !f.sparse, `${f.spacingM}`)
    check(`logo ${sizeM} m: ${f.points.length} drones, fewer than 300`, f.points.length > 60 && f.points.length < 300)
    check(`logo ${sizeM} m: min separation >= 1.5 m`, minPairDistance(f.points) >= 1.5 - EPS)
    check(`logo ${sizeM} m: width is sizeM, flat in the image plane, upright (dome above the spark)`,
      Math.abs(w - sizeM) < 0.05 && e.minZ === 0 && e.maxZ === 0 && h < w)
    console.log(`  logo ${sizeM} m: ${f.points.length} drones at ${f.spacingM} m, ${w.toFixed(1)} x ${h.toFixed(1)} m, ` +
      `min separation ${minPairDistance(f.points).toFixed(2)} m`)
  }
  const at70 = buildFormation({shape: "logo", sizeM: 70, spacingM: 2, minSeparationM: 1.5, maxPoints: 300, seed: 1})
  const top = at70.points.reduce((a, p) => (p.y > a.y ? p : a))
  const bottom = at70.points.reduce((a, p) => (p.y < a.y ? p : a))
  // The horizon (SVG y 128) in show meters: the mark spans SVG y 48..150 and x 8..192 (184 units = 70 m).
  const horizonY = -((128 - (48 + 150) / 2) * 70) / 184
  const horizonDots = at70.points.filter((p) => Math.abs(p.y - horizonY) < 1e-6).length
  check("logo: dome top and spark tip on the center line (within one 2 m spacing)", Math.abs(top.x) < 2 && Math.abs(bottom.x) < 2,
    `top x ${top.x.toFixed(2)}, tip x ${bottom.x.toFixed(2)}`)
  check("logo: the spark breaks through the horizon by more than 5 m", bottom.y < horizonY - 5, `tip ${bottom.y.toFixed(1)} m, horizon ${horizonY.toFixed(1)} m`)
  check("logo: the horizon is a clear drone line (at least 20 dots)", horizonDots >= 20, `${horizonDots}`)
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
  check("Opening is 96 s with the logo scene (P6; was 78 s)", opening.duration === 96, `${opening.duration}`)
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
  check("label during takeoff is Takeoff · 4×", sceneLabelAt(show, 1) === "Takeoff · 4×", sceneLabelAt(show, 1))
  check("label during the Sun hold", sceneLabelAt(show, sunHold.t0 + 1) === "Scene 1 of 4 · Sun", sceneLabelAt(show, sunHold.t0 + 1))
  check("label during HELLO hold", sceneLabelAt(show, helloHold.t0 + 1) === "Scene 3 of 4 · HELLO", sceneLabelAt(show, helloHold.t0 + 1))
  const logoHold = show.segments.find((s) => s.kind === "hold" && s.sceneIndex === 3)!
  check("label during the logo hold, the last scene before landing (P6)", sceneLabelAt(show, logoHold.t0 + 1) === "Scene 4 of 4 · Logo" &&
    show.segments[show.segments.length - 2] === logoHold, sceneLabelAt(show, logoHold.t0 + 1))
  check("label during landing is Landing · 4×", sceneLabelAt(show, landing.t0 + 1) === "Landing · 4×", sceneLabelAt(show, landing.t0 + 1))
  check("clock format", formatClock(0) === "0:00" && formatClock(44) === "0:44" && formatClock(61.9) === "1:01")
  check("elapsed / total", formatClockPair(31.4, 72) === "0:31 / 1:12", formatClockPair(31.4, 72))
  // UI polish: the console heading splits the same segments into the eyebrow's "where" and the title.
  const h = (t: number) => consoleHeadingAt(show, t)
  check("heading at 0: the show alone over Ready", h(0).where === "" && h(0).title === "Ready" && Copy.eyebrow("OPENING", h(0).where) === "OPENING",
    JSON.stringify(h(0)))
  check("heading during takeoff: 4× over Takeoff", h(1).where === "4×" && h(1).title === "Takeoff", JSON.stringify(h(1)))
  check("heading during the Sun hold: 1 OF 4 over Sun", h(sunHold.t0 + 1).where === "1 OF 4" && h(sunHold.t0 + 1).title === "Sun",
    JSON.stringify(h(sunHold.t0 + 1)))
  check("heading during landing: 4× over Landing", h(landing.t0 + 1).where === "4×" && h(landing.t0 + 1).title === "Landing")
  check("clock ends: elapsed and total", JSON.stringify(formatClockEnds(31.4, 72)) === JSON.stringify({elapsed: "0:31", total: "1:12"}))
}

// ---------------------------------------------------------------- 4x takeoff and landing
section("Playback rate: takeoff and landing at 4x, show time real (decision after P5r)")
{
  const show = compileShow(OPENING)
  const eq = (x: Float32Array, y: Float32Array): boolean => x.every((v, i) => v === y[i])
  const takeoff = show.segments[0]
  const landing = show.segments[show.segments.length - 1]
  const firstMove = show.segments[1]
  check("the rate token is 4", Motion.padPlaybackRate === 4)
  check("the labels name the rate", Copy.takeoff === `Takeoff · ${Motion.padPlaybackRate}×` && Copy.landing === `Landing · ${Motion.padPlaybackRate}×`)
  check("rate 4 in takeoff and landing, 1 in scenes",
    playbackRateAt(show, 1) === 4 && playbackRateAt(show, landing.t0 + 1) === 4 &&
      show.segments.filter((g) => g.kind !== "takeoff" && g.kind !== "landing").every((g) => playbackRateAt(show, (g.t0 + g.t1) / 2) === 1))
  check("1 s of playback in takeoff = 4 s of show time", Math.abs(advanceShowTime(show, 1, 1) - 5) < 1e-9, `${advanceShowTime(show, 1, 1)}`)
  check("1 s of playback in a scene = 1 s of show time",
    Math.abs(advanceShowTime(show, firstMove.t0 + 0.5, 1) - (firstMove.t0 + 1.5)) < 1e-9)
  // A frame that crosses out of takeoff: the takeoff part at 4x, the rest at 1x.
  const before = takeoff.t1 - 2
  check("crossing the end of takeoff: 0.5 s at 4x, then 0.5 s at 1x", Math.abs(advanceShowTime(show, before, 1) - (takeoff.t1 + 0.5)) < 1e-9,
    `${advanceShowTime(show, before, 1).toFixed(6)} vs ${(takeoff.t1 + 0.5).toFixed(6)}`)
  check("stops at the end of the show", advanceShowTime(show, show.duration - 1, 10) === show.duration)
  check("no time from 0 or negative dt", advanceShowTime(show, 7, 0) === 7 && advanceShowTime(show, 7, -1) === 7)
  // Frame-rate independent: 60 fps steps land where one big step does, across the whole show.
  let t = 0
  let frames = 0
  while (t < show.duration && frames < 100000) {
    t = advanceShowTime(show, t, 1 / 60)
    frames++
  }
  const scenesS = show.segments.filter((g) => g.kind !== "takeoff" && g.kind !== "landing").reduce((a, g) => a + (g.t1 - g.t0), 0)
  const padS = (takeoff.t1 - takeoff.t0) + (landing.t1 - landing.t0)
  const expectedReal = scenesS + padS / 4
  check("whole show at 60 fps takes scenes + (takeoff + landing) / 4 of playback", Math.abs(frames / 60 - expectedReal) <= 1 / 60 + 1e-9,
    `${(frames / 60).toFixed(3)} s vs ${expectedReal.toFixed(3)} s`)
  check("show time, duration and evaluate are unchanged by the rate", show.duration === 96 &&
    eq(evaluate(show, takeoff.t1 / 2).positions, evaluate(compileShow(OPENING), takeoff.t1 / 2).positions))
  console.log(`  Opening: takeoff ${(takeoff.t1 - takeoff.t0).toFixed(0)} s and landing ${(landing.t1 - landing.t0).toFixed(0)} s of show time play in ` +
    `${(padS / 4).toFixed(2)} s; whole show ${show.duration} s plays in ${expectedReal.toFixed(2)} s (60 fps steps: ${(frames / 60).toFixed(2)} s)`)
}

// ---------------------------------------------------------------- typed prompt copy
section("Typed prompt: card text and chooser copy (decision after P5r)")
{
  check("chooser copy", Copy.useSample === "Use sample" && Copy.yourIdea === "Your idea" && Copy.nextSample("Wedding") === "Next: Wedding")
  const short = "Aurora over a lake, then a star."
  check("a short prompt shows whole", Copy.promptForCard(short, 72) === short && Copy.promptForCard(short, 56, true) === short)
  const long = Array.from({length: 40}, (_, i) => `word${i}`).join(" ")
  const head = Copy.promptForCard(long, 72)
  const tail = Copy.promptForCard(long, 56, true)
  check("a long prompt shows its start, at most 72 with …", head.length <= 72 && head.endsWith("…") && long.startsWith(head.slice(0, -1)), head)
  check("the start is cut at a word", long.charAt(head.length - 1) === " ", head)
  check("while typing, the end shows, at most 56 with …", tail.length <= 56 && tail.startsWith("…") && long.endsWith(tail.slice(1)), tail)
  check("the end starts at a word", long.charAt(long.length - tail.length) === " ", tail)
  const noSpaces = "x".repeat(300)
  check("no spaces: hard cut", Copy.promptForCard(noSpaces, 72).length === 72 && Copy.promptForCard(noSpaces, 56, true).length === 56)
  const punct = `${"a".repeat(60)} b, c: ${"d".repeat(40)}`
  check("no dangling punctuation before …", !/[,.;:!-]…$/.test(Copy.promptForCard(punct, 72)), Copy.promptForCard(punct, 72))
  console.log(`  280 characters on the card: "${Copy.promptForCard(long, 72)}" | typing: "${tail}"`)
}

section("Typed prompt: counter and trim notice (decision after P5t: nothing is cut silently)")
{
  check("counter copy", Copy.promptCount(214, PROMPT_MAX_CHARS) === "214 / 280" && Copy.promptCount(0, PROMPT_MAX_CHARS) === "0 / 280",
    Copy.promptCount(214, PROMPT_MAX_CHARS))
  check("trim notice copy", Copy.promptTrimmed(PROMPT_MAX_CHARS) === "Trimmed to 280 characters", Copy.promptTrimmed(PROMPT_MAX_CHARS))
  // cleanPrompt is collapsePrompt cut to 280: the counter counts what is cleaned, the cut happens only above 280.
  const rand2803 = rng(2803)
  const alphabet = "ab cd\n\t\u0000\u0007é!.,  "
  let same = 0
  let over = 0
  let atMost = 0
  const cases = 500
  for (let k = 0; k < cases; k++) {
    const n = Math.floor(rand2803() * 420)
    let raw = ""
    for (let i = 0; i < n; i++) {
      raw += alphabet.charAt(Math.floor(rand2803() * alphabet.length))
    }
    const full = collapsePrompt(raw)
    const sent = cleanPrompt(raw)
    if (sent === full.slice(0, PROMPT_MAX_CHARS).trim()) {
      same++
    }
    if (full.length > PROMPT_MAX_CHARS) {
      over++
    } else if (sent === full) {
      atMost++
    }
  }
  check(`cleanPrompt = collapsePrompt cut to 280 on ${cases} random texts`, same === cases, `${same} of ${cases}`)
  check("at most 280 cleaned characters: sent whole (no notice needed)", atMost === cases - over, `${atMost} of ${cases - over}`)
  check("the random texts reach both sides of the limit", over > 20 && cases - over > 20, `${over} over`)
  check("collapse keeps the length the counter shows", collapsePrompt("  Aurora\n\nover   a lake  ").length === 18)
  check("non-strings collapse to empty", collapsePrompt(42) === "" && collapsePrompt(null) === "")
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
  check("assignment off: crossings get the move Respace (both ends are well spaced)", crossing.every((i) => i.fix === "respaceMove"))
  check("assignment off: holds are still well spaced", rn.issues.every((i) => i.segmentKind !== "hold"))
  console.log(`  assignment off: ${fmtIssues(rn)}`)
}

// ---------------------------------------------------------------- after P3
section("Staged compile = sync (AI shows compile one stage per frame)")
{
  for (const preset of [OPENING, CELEBRATION]) {
    const steps = compileShowSteps(preset)
    const names: string[] = []
    let r = steps.next()
    while (!r.done) {
      names.push(r.value)
      r = steps.next()
    }
    const staged = r.value
    check(`${preset.title}: staged compile = compileShow`, sameShow(staged, compileShow(preset)))
    const stages = new Set(names)
    const want = [
      ...preset.scenes.map((_, n) => `formation ${n + 1}`),
      ...preset.scenes.map((_, n) => `assignment ${n + 1}`),
      "assignment landing",
    ]
    check(`${preset.title}: a stage for every formation and assignment`, want.every((w) => stages.has(w)), Array.from(stages).join(", "))
    check(`${preset.title}: every assignment is split into chunks (cost, column reduction, transfer)`,
      names.filter((x) => x === "assignment 1 cost").length > 1 && stages.has("assignment 1 column reduction") && stages.has("assignment 1 reduction transfer"))
    const cs = checkShowSteps(staged)
    let checkStages = 0
    const checkLabels = new Set<string>()
    let c = cs.next()
    while (!c.done) {
      checkStages++
      checkLabels.add(c.value)
      c = cs.next()
    }
    const full = checkShow(staged)
    check(`${preset.title}: staged check = checkShow`, JSON.stringify(serializeReport(c.value)) === JSON.stringify(serializeReport(full)))
    const moves = staged.segments.filter((g) => g.from !== g.to).length
    const perMove = Math.ceil(MOVE_SAMPLES / SAMPLES_PER_STAGE) - 1
    check(`${preset.title}: check stages per segment, moves in chunks of ${SAMPLES_PER_STAGE} sample(s)`,
      checkLabels.size === staged.segments.length && checkStages === staged.segments.length + moves * perMove, `${checkStages}`)
    console.log(`  ${preset.title}: ${names.length} compile stages, ${checkStages} check stages`)
  }
  const cel = compileShow(CELEBRATION)
  const rc = checkShow(cel)
  const groups = groupIssues(rc)
  check("Celebration: 3 density issues form one group (Respace 2027)", groups.length === 1 && groups[0].issues.length === 3, groups.map((g) => g.key).join(", "))
  const prepared = prepareFixes(cel, rc)
  check("prepareFixes: one prepared fix for Celebration", prepared.length === 1 && prepared[0].key === groups[0].key)
  check("prepared fix = applyFix on the group's worst issue", sameShow(prepared[0].fix.show, applyFix(cel, rc, groups[0].worst)!.show))
  let fixStages = 0
  const pf = prepareFixesSteps(cel, rc)
  while (!pf.next().done) fixStages++
  console.log(`  Celebration: ${fixStages} prepare-fix stages`)

  // A recheck must not re-time the previous report's issues (shared objects before P3 review).
  const naive = compileShow(CROSSFIRE, CROSSFIRE_NAIVE_OPTIONS)
  const rn = checkShow(naive)
  const timesBefore = rn.issues.map((i) => i.time).join(",")
  prepareFixes(naive, rn)
  const speed = rn.issues.find((i) => i.fix === "slowDown")
  if (speed) {
    slowDown(naive, rn, speed.fixSceneIndex)
  }
  check("a fix's recheck leaves the original report's issue times unchanged", rn.issues.map((i) => i.time).join(",") === timesBefore)
}


section("Resumable assignment (P4 review: no frame over 50 ms while composing)")
{
  const rand = rng(31)
  let same = 0
  let optimal = 0
  const trials = 40
  let chunks = 0
  for (let trial = 0; trial < trials; trial++) {
    const n = 2 + Math.floor(rand() * 120)
    const from = Float32Array.from({length: n * 3}, () => (rand() - 0.5) * 80)
    const to = Float32Array.from({length: n * 3}, () => (rand() - 0.5) * 80)
    const steps = assignMinSquaredSteps(from, to, n)
    let r = steps.next()
    while (!r.done) {
      chunks++
      r = steps.next()
    }
    const direct = assignMinSquared(from, to, n)
    if (r.value.every((v, i) => v === direct[i])) same++
    const cost = new Float64Array(n * n)
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) cost[i * n + j] = (from[i * 3] - to[j * 3]) ** 2 + (from[i * 3 + 1] - to[j * 3 + 1]) ** 2 + (from[i * 3 + 2] - to[j * 3 + 2]) ** 2
    const h = solveAssignmentHungarian(cost, n)
    if (Math.abs(assignmentCost(from, to, r.value) - assignmentCost(from, to, h)) < 1e-6 * Math.max(1, assignmentCost(from, to, h))) optimal++
  }
  check(`resumable assignment = one-go assignment on ${trials} random sets`, same === trials, `${same}/${trials}`)
  check("resumable assignment reaches the Hungarian optimum", optimal === trials, `${optimal}/${trials}`)
  check("solveAssignmentSteps yields between chunks", chunks > trials * 3, `${chunks}`)
  // A fresh bake with the resumable solver reproduces the committed preset data (checked below by the drift test).
  const one = solveAssignmentSteps(new Float64Array([0]), 1)
  check("n = 1 needs no chunks", one.next().done === true)
}

section("Fix all and the move Respace on the live test AI shows (P4 review; live test 3 prompt 2 added before P5)")
{
  const load = (name: string): unknown => JSON.parse(readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), "utf8"))
  const f1 = load("ai-live2-prompt1")
  const f3 = load("ai-live2-prompt3")
  const f2 = load("ai-live3-prompt2")
  check("Lens fixture copy = tools/fixtures (prompt 1)", JSON.stringify(AI_LIVE2_PROMPT1) === JSON.stringify(f1))
  check("Lens fixture copy = tools/fixtures (prompt 3)", JSON.stringify(AI_LIVE2_PROMPT3) === JSON.stringify(f3))
  check("Lens fixture copy = tools/fixtures (live 3 prompt 2)", JSON.stringify(AI_LIVE3_PROMPT2) === JSON.stringify(f2))

  const cases: Array<{name: string; spec: unknown; duration: number; issues: string}> = [
    {name: "prompt 1", spec: f1, duration: 75, issues: "speed 6.58 @32.00, speed 5.17 @43.50"},
    // Live test 3 logged: 74 s, density 1.45 @32.40, speed 10.29 @32.50, speed 13.46 @43.00; Fix all · 3 -> 89 s, closest 1.58 m.
    {name: "live 3 prompt 2", spec: f2, duration: 74, issues: "density 1.45 @32.40, speed 10.29 @32.50, speed 13.46 @43.00"},
    {
      name: "prompt 3",
      spec: f3,
      duration: 80,
      issues: "speed 6.18 @36.00, density 1.42 @36.08, speed 22.94 @42.50, density 1.48 @50.40, speed 10.86 @50.50, density 1.48 @65.56",
    },
  ]
  for (const c of cases) {
    check(`${c.name}: the validator changes nothing`, validateShowSpec(c.spec).changes.length === 0)
    const show = compileShow(c.spec)
    const report = checkShow(show)
    const got = report.issues.map((i) => `${i.type} ${i.value.toFixed(2)} @${i.time.toFixed(2)}`).join(", ")
    check(`${c.name}: reproduces the live test verdict (${c.duration} s)`, show.duration === c.duration && got === c.issues, `${show.duration} s: ${got}`)
    check(`${c.name}: every issue has a fix button`, report.issues.every((i) => i.fix !== null), fmtIssues(report))
    const button = fixButtonFor(report)
    check(`${c.name}: more than one issue group, so the button is Fix all · ${button.groups}`, button.all && button.groups > 1)
    const prepared = prepareFixes(show, report)
    check(`${c.name}: the prepared fix is Fix all, keyed "${FIX_ALL_KEY}"`, prepared.length === 1 && prepared[0].key === FIX_ALL_KEY)
    const fx = prepared[0].fix
    check(`${c.name}: one Fix all reaches zero issues`, fx.report.issues.length === 0, fmtIssues(fx.report))
    check(`${c.name}: in one round`, fx.all?.rounds === 1, `${fx.all?.rounds}`)
    const full = checkShow(fx.show)
    check(`${c.name}: a full check of the fixed show agrees (zero issues)`, full.issues.length === 0 && Math.abs(full.closestPassM - fx.report.closestPassM) < 1e-9)
    check(`${c.name}: closest pass >= 1.5 m and every move within 5 m/s`,
      fx.report.closestPassM >= 1.5 && fx.show.segments.every((g) => g.peakSpeedMps <= 5 + 1e-9), fx.report.closestPassM.toFixed(3))
    check(`${c.name}: Fix all is deterministic`, sameShow(fx.show, fixAll(show, report).show))
    check(`${c.name}: staged Fix all = one go`, sameShow(drainSteps(fixAllSteps(show, report)).show, fx.show))
    check(`${c.name}: no scene loses lit drones`, fx.show.scenes.every((sc, s) => sc.activeCount === show.scenes[s].activeCount))
    check(`${c.name}: the change is logged once`, fx.show.log.filter((l) => l.startsWith("Fix all:")).length === 1)
    const card = fixedCardCopy(show, report.issues[0], fx)
    check(`${c.name}: the Fixed card states the total cost`, card === Copy.fixedAll(fx.report.closestPassM, fx.show.duration - show.duration, 300, 300, 1.5), card)
    console.log(`  ${c.name}: ${report.issues.length} issues in ${button.groups} groups -> ${fx.report.issues.length}; ${show.duration} -> ${fx.show.duration} s; card "${Copy.fixAll(button.groups)}" -> "Fixed / ${Copy.cardLines(card).join(" / ")}"`)
    console.log(`    ${fx.change}`)
  }

  // The move Respace alone, on prompt 3's first crossing (2 -> 1): an exact scale by the needed factor + 5 %.
  const show3 = compileShow(f3)
  const r3 = checkShow(show3)
  const crossing = r3.issues.find((i) => i.type === "density")!
  check("prompt 3: the 2 -> 1 crossing is a move Respace on both ends", crossing.fix === "respaceMove" && crossing.segmentKind === "transition")
  const rm = respaceMove(show3, r3, crossing.segmentIndex)
  const factor = (1.5 / crossing.value) * 1.05
  const s1 = show3.scenes[1]
  const s2 = show3.scenes[2]
  check("move Respace scales both ends by the needed factor + 5 %",
    Math.abs(rm.show.scenes[1].spec.sizeM / s1.spec.sizeM - factor) < 1e-4 && Math.abs(rm.show.scenes[2].spec.sizeM / s2.spec.sizeM - factor) < 1e-4,
    `${(rm.show.scenes[1].spec.sizeM / s1.spec.sizeM).toFixed(4)} vs ${factor.toFixed(4)}`)
  check("move Respace keeps each end's drones", rm.show.scenes[1].activeCount === s1.activeCount && rm.show.scenes[2].activeCount === s2.activeCount)
  // Exact scaled copy: every slot moves out from the center by the same factor.
  const k = rm.show.scenes[1].spec.sizeM / s1.spec.sizeM
  let maxErr = 0
  for (let i = 0; i < s1.activeCount; i++) {
    for (const [a, c] of [[0, s1.center.x], [1, s1.center.y], [2, s1.center.z]] as const) {
      maxErr = Math.max(maxErr, Math.abs(rm.show.scenes[1].slots[i * 3 + a] - (c + (s1.slots[i * 3 + a] - c) * k)))
    }
  }
  check("move Respace is an exact scaled copy of the formation (< 1 mm)", maxErr < 1e-3, `${(maxErr * 1000).toFixed(3)} mm`)
  check("move Respace clears its crossing", !rm.report.issues.some((i) => i.segmentIndex === crossing.segmentIndex && i.type === "density"), fmtIssues(rm.report))
  check("move Respace keeps the scenes before it", rm.show.keyframes[1] === show3.keyframes[1] && rm.show.scenes[0] === show3.scenes[0])
  check("authored input cannot set the internal spacing", validateShowSpec({...(f3 as object), scenes: [{shape: "ring", color: "gold", sizeM: 30, holdS: 3, transitionS: 4, spacingM: 9}]}).spec.scenes[0].spacingM === undefined)
  console.log(`  ${rm.change}`)

  // Crossfire with the assignment off: two crossing moves, so Fix all.
  const naive = compileShow(CROSSFIRE, CROSSFIRE_NAIVE_OPTIONS)
  const rn = checkShow(naive)
  const fn = prepareFixes(naive, rn)
  console.log(`  Crossfire, assignment off: ${fmtIssues(rn)} -> ${fn.map((p) => `${p.key}: ${p.fix.report.issues.length} left`).join(", ")}`)
  console.log(`    ${fn[0]?.fix.change ?? "no fix"}`)
  // Known limit, reported: the dev assignment is deliberately crossing, so scaling the rings within the
  // geofence cannot clear it. Fix all must still have a button, stop on no progress, and say what is left.
  check("Crossfire, assignment off: one Fix all button", fn.length === 1 && fn[0].key === FIX_ALL_KEY)
  check("Crossfire, assignment off: Fix all stops on no progress and reports what is left",
    fn[0].fix.report.issues.length > 0 && fn[0].fix.change.includes("issues left (no fix made progress)") &&
      fn[0].fix.report.issues.length <= rn.issues.length)

  // Presets keep their one-cause buttons.
  check("Celebration keeps one group, so its button stays Respace", !fixButtonFor(checkShow(compileShow(CELEBRATION))).all)
}

function drainSteps<T>(steps: Generator<string, T, void>): T {
  for (;;) {
    const r = steps.next()
    if (r.done) return r.value
  }
}

section("Partly fixed, and the move Respace turning drones off (decision after the P4 review)")
{
  // Crossfire with the assignment off: Fix all cannot clear it, so the card must never say Fixed.
  const naive = compileShow(CROSSFIRE, CROSSFIRE_NAIVE_OPTIONS)
  const rn = checkShow(naive)
  const fx = prepareFixes(naive, rn)[0].fix
  const card = cardAfterFix(naive, rn.issues[0], fx)
  const worst = worstIssue(fx.report)
  const over = (i: {type: string; value: number; limit: number}) =>
    i.type === "density" ? (i.limit - i.value) / i.limit : i.type === "speed" ? (i.value - i.limit) / i.value : 1
  check("issues left: the card says Partly fixed, never Fixed", fx.report.issues.length > 0 && card.partial && card.headline === "Partly fixed")
  check("Partly fixed detail: N issues left · the worst value",
    worst !== null && card.detail === `${fx.report.issues.length} issues left · ${Copy.issueValue(worst.type, worst.value, worst.limit)}`, card.detail)
  check("the ring goes to the worst remaining issue (furthest over its limit)",
    card.worst === worst && fx.report.issues.every((i) => over(i) <= over(worst!)))
  console.log(`  Crossfire, assignment off: card "${[card.headline, ...Copy.cardLines(card.detail)].join(" / ")}"`)
  const cel = hydrateEntry(BAKED_PRESETS.entries[1])
  const celCard = cardAfterFix(cel.show, groupIssues(cel.report)[0].worst, cel.fixes[0].fix)
  check("a fix that clears every issue still says Fixed", !celCard.partial && celCard.headline === Copy.fixedHeadline && celCard.worst === null)
  check("Partly fixed copy", Copy.partlyFixed(2, "1.4 m apart") === "2 issues left · 1.4 m apart" && Copy.partlyFixed(1, "5.9 m/s") === "1 issue left · 5.9 m/s")
  check("Partly fixed card lines", Copy.cardLines(Copy.partlyFixed(2, Copy.issueValue("density", 1.38, 1.5))).join("|") === "2 issues left|1.3 m apart",
    Copy.issueValue("density", 1.38, 1.5))
  check("issue values", Copy.issueValue("speed", 5.89, 5) === "5.9 m/s" && Copy.issueValue("bounds", 2, 0) === "2 m out")
  check("density below 0.1 m keeps two decimals", Copy.issueValue("density", 0.03, 1.5) === "0.03 m apart" &&
    Copy.issueValue("density", 0.001, 1.5) === "0.01 m apart" && Copy.issueValue("density", 0.2, 1.5) === "0.2 m apart", Copy.issueValue("density", 0.03, 1.5))
  check("issue values near the limit keep two decimals", Copy.issueValue("density", 1.45, 1.5) === "1.45 m apart" &&
    Copy.issueValue("speed", 5.04, 5) === "5.04 m/s", Copy.issueValue("density", 1.45, 1.5))
  check("turning drones off that does not clear the move is undone (no lit cost for nothing)",
    fx.show.scenes.every((sc, s) => sc.activeCount === naive.scenes[s].activeCount) && fx.change.includes("all drones kept"), fx.change)
  check("checking status", Copy.checking === "Checking…")
  check("worstIssue of a safe report is null", worstIssue(checkShow(compileShow(OPENING))) === null)

  // 80 random AI-like shows (300 drones, 2 to 6 scenes, no forced counts), the same generator and
  // seed as the P4 review study, where Fix all left 10 of 79 with issues before the move Respace
  // could turn drones off.
  const rand = rng(4242)
  const pick = <T,>(a: readonly T[]): T => a[Math.floor(rand() * a.length)]
  let withIssues = 0
  let left = 0
  let disagree = 0
  let withoutFix = 0
  let thinnedShows = 0
  let worstShare = 1
  let unevenMoves = 0
  const stuck: string[] = []
  for (let k = 0; k < 80; k++) {
    const scenes = Array.from({length: 2 + Math.floor(rand() * 5)}, () => {
      const shape = pick(SHAPE_KINDS)
      const sc: Record<string, unknown> = {shape, color: pick(SHOW_COLOR_NAMES), sizeM: 20 + rand() * 60, holdS: 2 + rand() * 8, transitionS: 2 + rand() * 10}
      if (shape === "text") sc.text = Array.from({length: 1 + Math.floor(rand() * 8)}, () => pick(TEXT_CHARSET.split(""))).join("").trim() || "A"
      return sc
    })
    const show = compileShow({version: SHOW_SPEC_VERSION, title: `R${k}`, droneCount: 300, scenes})
    const report = checkShow(show)
    if (report.issues.length === 0) continue
    withIssues++
    withoutFix += report.issues.filter((i) => i.fix === null).length
    const fix = prepareFixes(show, report)[0].fix
    if (checkShow(fix.show).issues.length !== fix.report.issues.length) disagree++
    if (fix.report.issues.length > 0) {
      left++
      stuck.push(`R${k}: ${fmtIssues(fix.report)}`)
    }
    const shares = fix.show.scenes.map((sc, s) => sc.activeCount / show.scenes[s].activeCount)
    if (Math.min(...shares) < 1) {
      thinnedShows++
      worstShare = Math.min(worstShare, ...shares)
    }
    // A single move Respace that turned drones off keeps the same share lit on both ends (floor rounding aside).
    if (!fix.all && fix.change.includes("turning drones off")) {
      const ends = fix.show.scenes.map((sc, s) => ({s, share: sc.activeCount / show.scenes[s].activeCount})).filter((e) => e.share < 1)
      const tol = Math.max(...ends.map((e) => 3 / show.scenes[e.s].activeCount))
      if (ends.length === 2 && Math.abs(ends[0].share - ends[1].share) > tol) unevenMoves++
    }
  }
  check("80 AI-like shows: every issue has a fix button", withoutFix === 0, `${withoutFix}`)
  check("80 AI-like shows: one press leaves zero issues on every show", left === 0, stuck.join("; "))
  check("80 AI-like shows: a full check of every fixed show agrees", disagree === 0, `${disagree}`)
  check("a single move Respace turns drones off evenly on both ends", unevenMoves === 0, `${unevenMoves}`)
  console.log(`  80 AI-like shows: ${withIssues} with issues, ${left} left with issues after one press; ` +
    `${thinnedShows} turned drones off, the worst scene keeps ${(worstShare * 100).toFixed(0)} % lit`)
}

section("A single fix keeps fixing what it causes (Fix all loop, decision after the P4 review)")
{
  // Before this rule, seed 99 left 1 show and the wider generator (seed 777: 20 to 500 drones,
  // some forced counts) left 2 shows with issues: in each, a single group's fix created a new
  // issue (a larger formation made a move too fast, or a respaced move crowded takeoff).
  // These seeds reproduce documented cases, so they draw from the shape list they were found
  // with (before "logo", P6); a third run below draws from every shape, "logo" included.
  const PRE_P6_SHAPES = SHAPE_KINDS.filter((k) => k !== "logo")
  const randomShows = (seed: number, wide: boolean, shapes: readonly ShapeKind[] = PRE_P6_SHAPES) => {
    const rand = rng(seed)
    const pick = <T,>(a: readonly T[]): T => a[Math.floor(rand() * a.length)]
    const out: CompiledShow[] = []
    for (let k = 0; k < 80; k++) {
      const droneCount = wide ? 20 + Math.floor(rand() * 481) : 300
      const scenes = Array.from({length: 2 + Math.floor(rand() * 5)}, () => {
        const shape = pick(shapes)
        const sc: Record<string, unknown> = {shape, color: pick(SHOW_COLOR_NAMES), sizeM: 20 + rand() * 60, holdS: 2 + rand() * 8, transitionS: 2 + rand() * 10}
        if (shape === "text") sc.text = Array.from({length: 1 + Math.floor(rand() * 8)}, () => pick(TEXT_CHARSET.split(""))).join("").trim() || "A"
        if (wide && rand() < 0.2) sc.drones = 20 + Math.floor(rand() * droneCount)
        return sc
      })
      out.push(compileShow({version: SHOW_SPEC_VERSION, title: `R${k}`, droneCount, scenes}))
    }
    return out
  }
  // The scene that lost the largest share of its lit drones: [after, before], or [0, 0] (as Fixes.litCost).
  const litPair = (before: CompiledShow, after: CompiledShow): [number, number] => {
    let lit = 0
    let litBefore = 0
    before.scenes.forEach((sc, s) => {
      const now = after.scenes[s].activeCount
      if (now < sc.activeCount && (litBefore === 0 || now / sc.activeCount < lit / litBefore)) {
        lit = now
        litBefore = sc.activeCount
      }
    })
    return [lit, litBefore]
  }
  const runs: Array<[string, number, boolean, readonly ShapeKind[]]> = [
    ["seed 99", 99, false, PRE_P6_SHAPES],
    ["wider generator (seed 777)", 777, true, PRE_P6_SHAPES],
    ["every shape with logo (seed 606)", 606, false, SHAPE_KINDS],
  ]
  for (const [name, seed, wide, shapes] of runs) {
    let withIssues = 0
    let left = 0
    let disagree = 0
    let single = 0
    let looped = 0
    let loopCards = 0
    let loopCardsOk = 0
    const stuck: string[] = []
    let logoShows = 0
    for (const show of randomShows(seed, wide, shapes)) {
      if (show.scenes.some((sc) => sc.label === "Logo")) logoShows++
      const report = checkShow(show)
      if (report.issues.length === 0) continue
      withIssues++
      const fix = prepareFixes(show, report)[0].fix
      if (checkShow(fix.show).issues.length !== fix.report.issues.length) disagree++
      if (fix.report.issues.length > 0) {
        left++
        stuck.push(`${show.title}: ${fmtIssues(fix.report)}`)
      }
      if (fix.all) continue
      single++
      if (fix.followUps) {
        looped++
        // The single fix ran the loop: the log tells the whole story, the card states the total cost.
        const card = cardAfterFix(show, groupIssues(report)[0].worst, fix)
        loopCards++
        if (fix.change.includes("then Fix all on what it caused") && fix.show.log[fix.show.log.length - 1] === fix.change &&
          (card.partial || card.detail === Copy.fixedAll(fix.report.closestPassM, fix.show.duration - show.duration,
            ...litPair(show, fix.show), 1.5))) {
          loopCardsOk++
        }
      }
    }
    check(`${name}: every fix button ends safe (zero issues left)`, left === 0, stuck.join("; "))
    check(`${name}: a full check of every fixed show agrees`, disagree === 0, `${disagree}`)
    if (shapes === PRE_P6_SHAPES) {
      check(`${name}: at least one single fix needed the loop`, looped > 0, `${looped} of ${single}`)
    } else {
      check(`${name}: logo scenes are in the sample`, logoShows >= 10, `${logoShows} shows with a logo`)
    }
    check(`${name}: a looped single fix logs the follow-ups and its card states the total cost`, loopCards === loopCardsOk, `${loopCardsOk}/${loopCards}`)
    console.log(`  ${name}: ${withIssues} with issues, ${left} left after one press; ${single} single-fix buttons, ${looped} of them fixed what they caused`)
  }
  // A single fix that clears everything is unchanged by the rule (Celebration's Respace).
  const cel = compileShow(CELEBRATION)
  const rc = checkShow(cel)
  const g = groupIssues(rc)
  const plain = applyFix(cel, rc, g[0].worst)!
  const looped = drainSteps(applyFixLoopSteps(cel, rc, g[0].worst))!
  check("a fix that is safe at once is not looped", g.length === 1 && plain.report.issues.length === 0 && looped.followUps === undefined &&
    looped.change === plain.change && sameShow(looped.show, plain.show))
}

section("Staged check progress: playback may start before the check ends (decision after the P4 review)")
{
  const load = (name: string): unknown => JSON.parse(readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), "utf8"))
  for (const [name, spec] of [["prompt 1", load("ai-live2-prompt1")], ["prompt 3", load("ai-live2-prompt3")], ["Celebration", CELEBRATION]] as const) {
    const show = compileShow(spec)
    const events: Array<{kind: "checked" | "violation" | "done"; seg: number; u: number}> = []
    const report = drainSteps(checkShowSteps(show, undefined, undefined, undefined, {
      checked: (seg, u) => events.push({kind: "checked", seg, u}),
      violation: (seg, u) => events.push({kind: "violation", seg, u}),
      done: (seg) => events.push({kind: "done", seg, u: 1}),
    }))
    check(`${name}: progress does not change the report`, JSON.stringify(serializeReport(report)) === JSON.stringify(serializeReport(checkShow(show))))
    // Progress moves forward through the show: segments in order, u rising within a segment.
    let ordered = true
    let last = {seg: 0, u: -1}
    for (const e of events) {
      if (e.kind === "violation") continue
      if (e.seg < last.seg || (e.seg === last.seg && e.u < last.u)) ordered = false
      last = {seg: e.seg, u: e.kind === "done" ? Infinity : e.u}
      if (e.kind === "done") last = {seg: e.seg + 1, u: -1}
    }
    check(`${name}: progress runs forward through the show`, ordered && events.filter((e) => e.kind === "done").length === show.segments.length)
    // Every issue is announced (a violation at or before it) before progress passes it.
    let late = 0
    for (const issue of report.issues) {
      const passed = events.findIndex((e) => e.seg === issue.segmentIndex && (e.kind === "done" || (e.kind === "checked" && e.u >= issue.u)))
      const warned = events.findIndex((e) => e.kind === "violation" && e.seg === issue.segmentIndex && e.u <= issue.u + 1e-12)
      if (passed < 0 || warned < 0 || warned > passed) late++
    }
    check(`${name}: every issue is announced before progress passes it (${report.issues.length} issues)`, late === 0, `${late} late`)
  }
}

section("Bounds property: random valid ShowSpecs never leave the flight box")
{
  const rand = rng(20261123)
  const pick = <T,>(a: readonly T[]): T => a[Math.floor(rand() * a.length)]
  const extreme = (lo: number, hi: number): number => (rand() < 0.3 ? (rand() < 0.5 ? lo : hi) : lo + rand() * (hi - lo))
  const cases = 150
  let compiled = 0
  let boundsIssues = 0
  let worstExcess = 0
  let highest = 0
  let lowest = Infinity
  let firstError = ""
  let issuesSeen = 0
  let issuesWithoutFix = 0
  let computedSpeedIssues = 0
  for (let k = 0; k < cases; k++) {
    const droneCount = Math.round(extreme(ShowSpecLimits.droneCount.min, ShowSpecLimits.droneCount.max))
    const scenes = Array.from({length: 1 + Math.floor(rand() * ShowSpecLimits.maxScenes)}, () => {
      const shape = pick(SHAPE_KINDS)
      const sc: Record<string, unknown> = {
        shape,
        color: pick(SHOW_COLOR_NAMES),
        sizeM: extreme(ShowSpecLimits.sizeM.min, ShowSpecLimits.sizeM.max),
        holdS: extreme(ShowSpecLimits.holdS.min, ShowSpecLimits.holdS.max),
        transitionS: extreme(ShowSpecLimits.transitionS.min, ShowSpecLimits.transitionS.max),
      }
      if (shape === "text") {
        const n = 1 + Math.floor(rand() * ShowSpecLimits.textMaxChars)
        sc.text = Array.from({length: n}, () => pick(TEXT_CHARSET.split(""))).join("").trim() || "A"
      }
      if (rand() < 0.2) {
        sc.drones = Math.round(extreme(20, droneCount))
      }
      return sc
    })
    const spec = {version: SHOW_SPEC_VERSION, title: `Random ${k}`, droneCount, scenes}
    try {
      const show = compileShow(spec, {seed: Math.floor(rand() * 1e6)})
      compiled++
      const report = checkShow(show)
      for (const issue of report.issues) {
        issuesSeen++
        if (issue.fix === null) issuesWithoutFix++
        if (issue.type === "speed" && issue.segmentKind !== "transition") computedSpeedIssues++
        if (issue.type === "bounds") {
          boundsIssues++
          worstExcess = Math.max(worstExcess, issue.value)
        }
      }
      for (let s = 1; s < show.keyframes.length - 1; s++) {
        const p = show.keyframes[s].positions
        for (let i = 1; i < p.length; i += 3) {
          highest = Math.max(highest, p[i])
          lowest = Math.min(lowest, p[i])
        }
      }
    } catch (e) {
      if (!firstError) firstError = `case ${k}: ${(e as Error).message}`
    }
  }
  check(`${cases} random valid ShowSpecs all compile`, compiled === cases, firstError)
  check("every issue in every random show has a fix button", issuesWithoutFix === 0, `${issuesWithoutFix} of ${issuesSeen}`)
  check("no speed issue on a computed takeoff or landing", computedSpeedIssues === 0, `${computedSpeedIssues}`)
  check("zero bounds issues", boundsIssues === 0, `${boundsIssues} issues, worst ${worstExcess} m`)
  check(`formations stay within ${Venue.altitudeMinM} to ${Venue.altitudeMaxM} m`, lowest >= Venue.altitudeMinM && highest <= Venue.altitudeMaxM,
    `${lowest.toFixed(3)} to ${highest.toFixed(3)}`)
  check("safety altitude limits = the venue's 20 to 100 m", DEFAULT_SAFETY_LIMITS.altitudeMinM === 20 && DEFAULT_SAFETY_LIMITS.altitudeMaxM === 100)
  console.log(
    `  ${compiled}/${cases} compiled, ${boundsIssues} bounds issues, formation altitude ${lowest.toFixed(2)} to ${highest.toFixed(2)} m, ` +
      `${issuesSeen} issues, ${issuesWithoutFix} without a fix`,
  )
}

section("Baked presets: no drift from the code")
{
  const text = readFileSync(BAKED_FILE, "utf8")
  const bytes = Buffer.byteLength(text)
  const hash = bakeInputsHash()
  const stale = "PresetsBaked.ts is stale: run npx tsx tools/bake-presets.ts"
  check("baked inputs hash = hash of the current Core sources and preset specs", BAKED_PRESETS.hash === hash, stale)
  const fresh = bakeAll()
  check("baking again gives exactly the baked data", JSON.stringify(fresh) === JSON.stringify(BAKED_PRESETS), stale)
  check(`baked file under ${BAKED_SIZE_LIMIT_BYTES / 1024} KB`, bytes <= BAKED_SIZE_LIMIT_BYTES, `${(bytes / 1024).toFixed(1)} KB`)
  check("the file starts with the do-not-edit header", text.startsWith("// GENERATED by tools/bake-presets.ts. Do not edit by hand."))
  check("both presets are baked", BAKED_PRESETS.entries.map((e) => e.id).join(",") === "opening,celebration")
  for (const entry of BAKED_PRESETS.entries) {
    const h = hydrateEntry(entry)
    const spec = PRESETS[entry.id as keyof typeof PRESETS]
    const rounded = roundShow(compileShow(spec))
    check(`${entry.id}: hydrated show = compiled show after 1 mm rounding`, sameShow(h.show, rounded))
    check(`${entry.id}: hydrated slots = rounded slots`, h.show.scenes.every((sc, s) => sc.slots.every((v, i) => v === rounded.scenes[s].slots[i])))
    check(`${entry.id}: hydrated report = check of the rounded show`,
      JSON.stringify(serializeReport(h.report)) === JSON.stringify(serializeReport(checkShow(rounded))))
    check(`${entry.id}: segment issues are the report's issue objects`,
      h.report.segments.every((sg) => sg.issues.every((i) => h.report.issues.includes(i))))
    check(`${entry.id}: show round trip is exact`, sameShow(hydrateShow(serializeShow(h.show)), h.show))
    check(`${entry.id}: report round trip is exact`,
      JSON.stringify(serializeReport(hydrateReport(serializeReport(h.report)))) === JSON.stringify(serializeReport(h.report)))
    const maxErr = Math.max(...compileShow(spec).keyframes.flatMap((k, ki) => Array.from(k.positions, (v, i) => Math.abs(v - h.show.keyframes[ki].positions[i]))))
    check(`${entry.id}: rounding moves no drone more than 0.5 mm per axis`, maxErr <= 0.0005 + 1e-6, `${(maxErr * 1000).toFixed(3)} mm`)
    console.log(`  ${entry.id}: ${entry.show.duration} s, ${h.report.issues.length} issues, ${h.fixes.length} prepared fixes, max rounding ${(maxErr * 1000).toFixed(3)} mm`)
  }
  const opening = hydrateEntry(BAKED_PRESETS.entries[0])
  check("baked Opening: zero issues", opening.report.issues.length === 0)
  const cel = hydrateEntry(BAKED_PRESETS.entries[1])
  check("baked Celebration: density issues, one prepared Respace that clears them",
    cel.report.issues.length > 0 && cel.report.issues.every((i) => i.type === "density") && cel.fixes.length === 1 &&
      cel.fixes[0].fix.report.issues.length === 0, fmtIssues(cel.report))
  console.log(`  ${(bytes / 1024).toFixed(1)} KB, hash ${hash.slice(0, 16)}...`)
}

section("Copy (spec section 3, P3 review)")
{
  check("density detail", Copy.tooDense(0.1, 1.5) === "0.1 m apart · min 1.5 m", Copy.tooDense(0.1, 1.5))
  check("speed detail", Copy.tooFast(60, 5) === "60 m/s · max 5 m/s", Copy.tooFast(60, 5))
  check("Respace result", Copy.respaced(1.59, 69, 300, 1.5) === "Closest 1.59 m · 69 of 300 lit", Copy.respaced(1.59, 69, 300, 1.5))
  check("Respace result, no drones off", Copy.respaced(1.62, 300, 300, 1.5) === "Closest 1.6 m", Copy.respaced(1.62, 300, 300, 1.5))
  check("Slow down result", Copy.slowedDown(4.8, 23, 5) === "Peak 4.8 m/s · show +23 s", Copy.slowedDown(4.8, 23, 5))

  // Card numbers never round to the limit (decision before P5): distances round down, speeds round up,
  // two decimals (value and limit) within 0.1 of the limit.
  check("near the limit: the spec example", Copy.tooDense(1.45, 1.5) === "1.45 m apart · min 1.50 m", Copy.tooDense(1.45, 1.5))
  check("near the limit: speed", Copy.tooFast(5.04, 5) === "5.04 m/s · max 5.00 m/s", Copy.tooFast(5.04, 5))
  check("a distance just under the limit never shows the limit", Copy.tooDense(1.4999, 1.5) === "1.49 m apart · min 1.50 m" &&
    Copy.tooDense(1.49999999, 1.5) === "1.49 m apart · min 1.50 m", Copy.tooDense(1.49999999, 1.5))
  check("a speed just over the limit never shows the limit", Copy.tooFast(5.0001, 5) === "5.01 m/s · max 5.00 m/s" &&
    Copy.tooFast(5.00000001, 5) === "5.01 m/s · max 5.00 m/s", Copy.tooFast(5.00000001, 5))
  check("distances round down, speeds round up (one decimal away from the limit)",
    Copy.tooDense(1.38, 1.5) === "1.3 m apart · min 1.5 m" && Copy.tooFast(5.37, 5) === "5.4 m/s · max 5 m/s" &&
      Copy.tooFast(10.21, 5) === "10.3 m/s · max 5 m/s" && Copy.tooFast(6.2, 5) === "6.2 m/s · max 5 m/s", Copy.tooFast(10.21, 5))
  check("the 0.1 boundary: 1.40 is not near 1.5, 1.41 is", Copy.tooDense(1.4, 1.5) === "1.4 m apart · min 1.5 m" &&
    Copy.tooDense(1.41, 1.5) === "1.41 m apart · min 1.50 m", `${Copy.tooDense(1.4, 1.5)} | ${Copy.tooDense(1.41, 1.5)}`)
  check("float noise stays put: 1.45, 4.8, 1.53 and float32 60.0000014", cardNumbers(1.45, 1.5, "distance").value === "1.45" &&
    cardNumbers(4.8, 5, "speed").value === "4.8" && cardNumbers(1.53, 1.5, "distance").value === "1.53" &&
    cardNumbers(60.000001430511475, 5, "speed").value === "60" && cardNumbers(4.800000114440918, 5, "speed").value === "4.8")
  // Property: over random values on the wrong side of the limit, the shown number is never at or past the limit,
  // and it never shows the value safer than it is.
  {
    const rand = rng(77)
    let bad = 0
    for (let i = 0; i < 20000; i++) {
      const d = 1.5 * rand() * 0.9999999
      const v = 5 + 1e-9 + rand() * 30 * rand()
      const nd = Number(cardNumbers(d, 1.5, "distance").value)
      const nv = Number(cardNumbers(v, 5, "speed").value)
      // Never safer than measured, within the float32 noise allowance (a thousandth of a shown unit, at most 1e-4).
      if (!(nd < 1.5 && (nd <= d + 1e-4 || nd === 0.01))) bad++
      if (!(nv > 5 && nv >= v - 1e-4)) bad++
    }
    check("random issue values: never at the limit, never safer than measured beyond 1e-4 (20,000 each)", bad === 0, `${bad}`)
  }
  check("safe results round the safe way: closest down, peak up", Copy.respaced(1.5, 300, 300, 1.5) === "Closest 1.50 m" &&
    Copy.slowedDown(4.83, 1, 5) === "Peak 4.9 m/s · show +1 s" && Copy.slowedDown(4.95, 1, 5) === "Peak 4.95 m/s · show +1 s",
    `${Copy.respaced(1.5, 300, 300, 1.5)} | ${Copy.slowedDown(4.83, 1, 5)} | ${Copy.slowedDown(4.95, 1, 5)}`)
  // The rule covers every number in the UI, the status row included (decision after P5).
  check("safe status rounds down, two decimals near the limit",
    Copy.safe(2.06, 1.5) === "Safe · closest pass 2 m" && Copy.safe(2.14, 1.5) === "Safe · closest pass 2.1 m" &&
      Copy.safe(1.5251, 1.5) === "Safe · closest pass 1.52 m" && Copy.safe(1.5, 1.5) === "Safe · closest pass 1.50 m" &&
      Copy.safe(1.599, 1.5) === "Safe · closest pass 1.59 m" && Copy.safe(Infinity, 1.5) === "Safe · closest pass over 3 m",
    `${Copy.safe(2.06, 1.5)} | ${Copy.safe(1.53, 1.5)} | ${Copy.safe(1.599, 1.5)}`)
  {
    const op = hydrateEntry(BAKED_PRESETS.entries[0])
    const st = Copy.safe(op.report.closestPassM, op.report.limits.minSeparationM)
    console.log(`  Opening status row: "${st}" (closest pass ${op.report.closestPassM.toFixed(4)} m; one decimal used to read "1.5 m")`)
    check("Opening status row no longer reads the limit (1.51 m with the logo, P6; 1.52 m before)", st === "Safe · closest pass 1.51 m", st)
  }
  check("AI copy", Copy.aiSuccess(6.2) === "Composed by AI · 6.2 s" && Copy.aiSuccess(6.04) === "Composed by AI · 6 s" &&
    Copy.aiFallback === "AI unavailable · playing Opening", Copy.aiSuccess(6.04))
  check("bounds excess rounds up and never reads 0", Copy.issueValue("bounds", 2, 0) === "2 m out" && Copy.issueValue("bounds", 2.01, 0) === "2.1 m out" &&
    Copy.issueValue("bounds", 0.004, 0) === "0.01 m out" && Copy.outOfBounds(1.21) === "1.3 m out · flight envelope",
    `${Copy.issueValue("bounds", 2.01, 0)} | ${Copy.issueValue("bounds", 0.004, 0)} | ${Copy.outOfBounds(1.21)}`)
  {
    // No number formatting is left in the UI outside Tokens: every number reaches the screen through Copy.
    const uiFiles = ["ConsoleUI", "SafetyView", "PromptCard", "ComposeFlow"].map((f) => `Assets/_Prototype/Scripts/Lens/${f}.ts`)
    const bad: string[] = []
    for (const f of uiFiles) {
      readFileSync(f, "utf8").split("\n").forEach((line, i) => {
        if (/(\.text\s*=|setText|flashStatus\(|cardText)/.test(line) && /(toFixed|Math\.round|\$\{[^}]*\d)/.test(line)) bad.push(`${f}:${i + 1}`)
      })
    }
    check("UI text gets its numbers from Copy only (no toFixed or rounding next to a text write)", bad.length === 0, bad.join(", "))
  }
  check("card lines break only at the separator", Copy.cardLines(Copy.tooDense(0.1, 1.5)).join("|") === "0.1 m apart|min 1.5 m")
  check("numbers: one decimal, no trailing .0", formatNumber(60) === "60" && formatNumber(4.83) === "4.8" && formatNumber(0.96) === "1")
  check("Fix all button", Copy.fixAll(6) === "Fix all · 6", Copy.fixAll(6))
  check("Fix all result: time cost", Copy.fixedAll(1.57, 22, 300, 300, 1.5) === "Closest 1.57 m · show +22 s", Copy.fixedAll(1.57, 22, 300, 300, 1.5))
  check("Fix all result: time and lit cost", Copy.fixedAll(1.57, 22, 69, 300, 1.5) === "Show +22 s · 69 of 300 lit", Copy.fixedAll(1.57, 22, 69, 300, 1.5))
  check("Fix all result: lit cost only", Copy.fixedAll(1.57, 0, 69, 300, 1.5) === "Closest 1.57 m · 69 of 300 lit", Copy.fixedAll(1.57, 0, 69, 300, 1.5))
  check("Fix all result: a shorter show", Copy.fixedAll(1.57, -2, 300, 300, 1.5) === "Closest 1.57 m · show -2 s", Copy.fixedAll(1.57, -2, 300, 300, 1.5))

  // The values the card shows for the presets and Crossfire.
  const cel = hydrateEntry(BAKED_PRESETS.entries[1])
  const g = groupIssues(cel.report)[0]
  const card = fixedCardCopy(cel.show, g.worst, cel.fixes[0].fix)
  console.log(`  Celebration card: ${Copy.tooDenseHeadline} / ${Copy.tooDense(g.worst.value, g.worst.limit)} -> ${Copy.fixedHeadline} / ${card}`)
  check("Celebration card values", Copy.tooDense(g.worst.value, g.worst.limit) === "0.1 m apart · min 1.5 m" && card === "Closest 1.58 m · 69 of 300 lit",
    `${Copy.tooDense(g.worst.value, g.worst.limit)} -> ${card}`)
  const xf = compileShow(CROSSFIRE, CROSSFIRE_OPTIONS)
  const rx = checkShow(xf)
  const fx = applyFix(xf, rx, rx.issues[0])!
  const xcard = fixedCardCopy(xf, rx.issues[0], fx)
  console.log(`  Crossfire card: ${Copy.tooFastHeadline} / ${Copy.tooFast(rx.issues[0].value, rx.issues[0].limit)} -> ${Copy.fixedHeadline} / ${xcard}`)
  check("Crossfire card values", Copy.tooFast(rx.issues[0].value, rx.issues[0].limit) === "60 m/s · max 5 m/s" && xcard === "Peak 4.8 m/s · show +23 s", xcard)
  check("preset colors are warm only (white, warm, gold, coral, rose)",
    [OPENING, CELEBRATION, CROSSFIRE].every((p) => p.scenes.every((sc) => ["white", "warm", "gold", "coral", "rose"].includes(sc.color))))
  check("palette keeps sky, violet and mint for AI shows", ["sky", "violet", "mint"].every((c) => c in ShowPalette))
}

// ---------------------------------------------------------------- benchmark
section("Chunk planner: one slow chunk cannot stall later chunks (decision after P5)")
{
  // P5 crossfire-slowdown flake: crossfireNaive took 764 frames (17 s) for 208.5 ms of compute, because one
  // 22.2 ms "check segment 0" chunk pinned the old prediction (slowest chunk of its class) over the 20 ms
  // budget, so every later frame ran a single 0.16 ms check chunk. This replays the same job in the same
  // order as ShowPlayer.compileStaged (compile, check, prepare fixes) through the same frame loop.
  const BUDGET = 20
  const labels: string[] = []
  const job = (function* (): Steps<number> {
    const show = yield* compileShowSteps(CROSSFIRE, CROSSFIRE_NAIVE_OPTIONS)
    yield "compiled"
    const report = yield* checkShowSteps(show)
    yield "checked"
    yield* prepareFixesSteps(show, report)
    return 0
  })()
  for (let r = job.next(); !r.done; r = job.next()) {
    labels.push(r.value as string)
  }
  const perClass = new Map<string, number>()
  for (const l of labels) {
    perClass.set(stageClass(l), (perClass.get(stageClass(l)) ?? 0) + 1)
  }
  // Chunk times from the P5 Lens log line of that run: total ms per stage class (the rest share what is left).
  const lensTotalMs: Record<string, number> = {
    "check segment #": 154,
    "formation #": 13,
    "assignment # cost": 4,
    "assignment # column reduction": 2,
    "assignment # augment": 16,
    "assignment landing augment": 7,
    checked: 0.8,
  }
  let knownMs = 0
  let knownN = 0
  for (const [c, n] of perClass) {
    if (c in lensTotalMs) {
      knownMs += lensTotalMs[c]
      knownN += n
    }
  }
  const restMs = (208.5 - knownMs) / (labels.length - knownN)
  const base = labels.map((l) => (stageClass(l) in lensTotalMs ? lensTotalMs[stageClass(l)] / (perClass.get(stageClass(l)) as number) : restMs))
  const checkIdx = labels.flatMap((l, i) => (stageClass(l) === "check segment #" ? [i] : []))
  console.log(`  crossfireNaive job: ${labels.length} chunks (Lens log: 2062 with the load), ${checkIdx.length} check chunks (Lens log: 986)`)
  // 2061 in a fresh process; 2060 once the safety grid is allocated (its "check grid" chunk is gone, as in the Lens, which warms it at start).
  check("Replayed job has the logged shape (2060-2061 chunks, 986 check chunks)", labels.length >= 2060 && labels.length <= 2061 && checkIdx.length === 986, `${labels.length}, ${checkIdx.length}`)

  // The rule before this decision, as a reference: predict the slowest chunk of the class so far.
  class SlowestChunkRule implements FramePlanner {
    private readonly max = new Map<string, number>()
    note(label: string, ms: number): void {
      this.max.set(stageClass(label), Math.max(this.max.get(stageClass(label)) ?? 0, ms))
    }
    shouldStop(frameMs: number, label: string, budgetMs: number): boolean {
      return frameMs + (this.max.get(stageClass(label)) ?? 0) >= budgetMs
    }
  }
  const SPIKE_MS = 22.2
  const withSpike = (at: number): number[] => {
    const t = base.slice()
    t[at] = SPIKE_MS
    return t
  }
  // The log does not say which check chunk was slow. On the 226th (the first chunks of a fix recheck) the old rule
  // gives the logged 764 frames.
  const stallAt = checkIdx[225]
  const oldStall = planFrames(labels, withSpike(stallAt), new SlowestChunkRule(), BUDGET)
  const newStall = planFrames(labels, withSpike(stallAt), new ChunkPlanner(), BUDGET)
  console.log(
    `  22.2 ms chunk at "${labels[stallAt]}" (chunk ${stallAt}): slowest-chunk rule ${oldStall.frames} frames, ` +
      `moving average ${newStall.frames} frames (longest ${newStall.longestFrameMs.toFixed(1)} ms); no spike ${planFrames(labels, base, new ChunkPlanner(), BUDGET).frames} frames`,
  )
  check("Reproduces the stall: the old rule takes 764 frames", oldStall.frames === 764, `${oldStall.frames}`)
  check("Fixed: the moving average takes at most 15 frames for the same trace", newStall.frames <= 15, `${newStall.frames}`)

  // Wherever the slow chunk lands, the moving average never stalls, and no frame grows past budget + the slow chunk.
  let worstNew = 0
  let worstLongest = 0
  let oldOver100 = 0
  for (const at of checkIdx) {
    const t = withSpike(at)
    const r = planFrames(labels, t, new ChunkPlanner(), BUDGET)
    worstNew = Math.max(worstNew, r.frames)
    worstLongest = Math.max(worstLongest, r.longestFrameMs)
    if (planFrames(labels, t, new SlowestChunkRule(), BUDGET).frames > 100) {
      oldOver100++
    }
  }
  console.log(`  over all ${checkIdx.length} spike positions: moving average at most ${worstNew} frames, longest frame ${worstLongest.toFixed(1)} ms; old rule over 100 frames at ${oldOver100}`)
  check("Any spike position: at most 15 frames", worstNew <= 15, `${worstNew}`)
  check("Any spike position: no frame over budget + the slow chunk", worstLongest <= BUDGET + SPIKE_MS, worstLongest.toFixed(1))

  // The prediction decays: after a 22.2 ms chunk in a class of 0.2 ms chunks it is back under 2 ms within 8 chunks.
  const p = new ChunkPlanner()
  for (let i = 0; i < 20; i++) p.note("check segment 3", 0.2)
  p.note("check segment 0", SPIKE_MS)
  const afterSpike = p.predict("check segment 4")
  let k = 0
  while (p.predict("check segment 4") >= 2 && k < 50) {
    p.note("check segment 4", 0.2)
    k++
  }
  check("One slow chunk raises the prediction, then it decays under 2 ms within 8 chunks", afterSpike > 2 && k <= 8, `${afterSpike.toFixed(2)} ms, ${k} chunks`)

  // A class whose chunks are steadily heavy still predicts heavy: one chunk per frame, as before.
  const h = new ChunkPlanner()
  for (let i = 0; i < 10; i++) h.note("assignment 2 cost", 24)
  check("Steady 24 ms chunks still stop the frame after one chunk", h.shouldStop(0.1, "assignment 3 cost", BUDGET), h.predict("assignment 3 cost").toFixed(1))
  check("A class not seen yet predicts 0 (the first chunk always runs)", new ChunkPlanner().predict("formation 1") === 0)
}

section("Frame rule: a single-chunk engine pause is accepted and reported (spec section 5, final)")
{
  const budget = 20
  check("limits: ours under 50 ms, a pause frame under 100 ms", OWN_CHUNK_LIMIT_MS === 50 && ENGINE_PAUSE_LIMIT_MS === 100)
  // A frame as ShowPlayer.stepJob sees it: chunks [ms, predicted ms before the chunk ran].
  const frame = (chunks: Array<[number, number]>): {sum: number; own: number; pauses: number} => {
    let sum = 0
    let pauses = 0
    let excess = 0
    for (const [ms, predicted] of chunks) {
      sum += ms
      const e = enginePauseExcessMs(ms, predicted, budget)
      if (e > 0) {
        pauses++
        excess = e
      }
    }
    return {sum, own: ownChunkMs(sum, pauses, excess), pauses}
  }
  const accepted = (f: {sum: number; own: number}): boolean => f.own < OWN_CHUNK_LIMIT_MS && f.sum < ENGINE_PAUSE_LIMIT_MS
  // The two P5r fix-all failures, with their logged class averages: one chunk 37.4 ms (average 0.0) in a 56.8 ms
  // frame, and one 42.5 ms (average 3.2) in a 53.4 ms frame. The rest of each frame was ordinary planned work.
  const p5rA = frame([[19.4, 1.5], [37.4, 0.0]])
  const p5rB = frame([[10.9, 2.0], [42.5, 3.2]])
  check("P5r prompt 2 spike: one pause, ours under 50, accepted", p5rA.pauses === 1 && accepted(p5rA) && Math.abs(p5rA.sum - 56.8) < 1e-9,
    `sum ${p5rA.sum.toFixed(1)} own ${p5rA.own.toFixed(1)}`)
  check("P5r prompt 3 spike: one pause, ours under 50, accepted", p5rB.pauses === 1 && accepted(p5rB) && Math.abs(p5rB.sum - 53.4) < 1e-9,
    `sum ${p5rB.sum.toFixed(1)} own ${p5rB.own.toFixed(1)}`)
  // Real overloads still fail: a steadily heavy class (its prediction is heavy, so it is ours), and two spikes in one frame.
  const heavy = frame([[24, 22], [27, 23]])
  check("a heavy class is our work, not a pause: fails at 51 ms", heavy.pauses === 0 && heavy.own === 51 && !accepted(heavy))
  const two = frame([[31, 0], [33, 1]])
  check("two spikes in one frame are not a single-chunk pause: fails", two.pauses === 2 && two.own === two.sum && !accepted(two))
  const huge = frame([[5, 2], [97, 3]])
  check("a single pause whose frame reaches 100 ms fails", huge.pauses === 1 && huge.own < OWN_CHUNK_LIMIT_MS && !accepted(huge), `sum ${huge.sum}`)
  check("a chunk just under 30 ms over its prediction is ours", enginePauseExcessMs(31.9, 2, budget) === 0 && enginePauseExcessMs(32, 2, budget) === 30)
  check("a frame with no pause is unchanged", ownChunkMs(44.7, 0, 0) === 44.7)
  console.log(`  P5r spikes: ${p5rA.sum.toFixed(1)} ms frame -> ours ${p5rA.own.toFixed(1)} ms; ${p5rB.sum.toFixed(1)} ms frame -> ours ${p5rB.own.toFixed(1)} ms`)
}

section("Sky view: site profile, lift, visual size and skyline reveal (spec section 13)")
{
  // Site profiles (decisions on the S0 survey questions 1, 6 and 8).
  const pv = pickSiteProfile(true)
  const os = pickSiteProfile(false)
  check("preview profile", pv === PREVIEW_SITE && pv.name === "Preview · Evening Outdoor" && pv.headingDeg === 0.5 &&
    pv.audienceDistanceM === 175 && pv.skylineRevealDeg === 10 && pv.eyeHeightM === 1.733, JSON.stringify(pv))
  check("device profile is Open site: the user's facing, 230 m, no skyline", os === OPEN_SITE && os.name === "Open site" &&
    os.headingDeg === null && os.audienceDistanceM === 230 && os.skylineRevealDeg === 0 && os.eyeHeightM === 1.65, JSON.stringify(os))
  check("status copy", Copy.skyView(pv.audienceDistanceM) === "Sky view · 175 m away" && Copy.skyView(230) === "Sky view · 230 m away" &&
    Copy.tableView === "Table view", Copy.skyView(pv.audienceDistanceM))

  // Heading convention: 0 = world -Z, positive to the right (+X), as measured in S0.
  const h0 = headingDirection(0)
  const h90 = headingDirection(90)
  check("heading 0 looks down world -Z, +90 to +X", Math.abs(h0.x) < EPS && Math.abs(h0.z + 1) < EPS && Math.abs(h90.x - 1) < EPS && Math.abs(h90.z) < EPS)
  {
    const r = rng(1313)
    let worst = 0
    for (let i = 0; i < 200; i++) {
      const h = -179 + 358 * r()
      const d = headingDirection(h)
      worst = Math.max(worst, Math.abs(headingOf(d.x * 7, d.z * 7) - h))
    }
    check("headingOf inverts headingDirection (200 random headings)", worst < 1e-9, `${worst}`)
  }

  // The sky anchor for the preview street, world cm, eye at the reset pose (0, 0, 0).
  const eye = {x: 0, y: 0, z: 0}
  const D = pv.audienceDistanceM * 100
  const H = pv.eyeHeightM * 100
  const a = skyAnchor(eye, pv.headingDeg as number, D, H)
  check("sky anchor: 175 m ahead on the heading, on the street", Math.abs(Math.hypot(a.x, a.z) - D) < 1e-6 &&
    Math.abs(headingOf(a.x, a.z) - pv.headingDeg!) < 1e-9 && Math.abs(a.y + 173.3) < 1e-9, JSON.stringify(a))
  // S5: the 60 m center at 18.4 deg, above the two far palm crowns in the gap (mask top 16.6 deg, plus the 0.3 deg
  // soft edge) and at most 25 deg up; the reference reveal angle (10 deg) would clear 32.6 m at the center column.
  const centerElev = elevationDeg(eye, {x: a.x, y: a.y + Venue.formationCenterAltM * 100, z: a.z})
  const lowestClearM = pv.eyeHeightM + pv.audienceDistanceM * Math.tan((pv.skylineRevealDeg * Math.PI) / 180)
  console.log(`  60 m center at ${centerElev.toFixed(2)} deg; reveal ${pv.skylineRevealDeg} deg clears ${lowestClearM.toFixed(2)} m at the center column`)
  check("S5: center elevation 18.4 deg, above the far palm crowns (16.6 + 0.3 deg), at most 25 deg",
    Math.abs(centerElev - 18.42) < 0.05 && centerElev > 16.6 + 0.3 && centerElev <= 25 && Math.abs(lowestClearM - 32.59) < 0.05, `${centerElev}`)
  {
    // Both far crowns top out at 16.6 deg in the mask (S4 bake); nothing between them and the center column is higher.
    const m = pv.siteMask!
    const crownTop = (az0: number, az1: number): number => {
      let top = -5
      for (let az = az0; az <= az1 + 1e-9; az += 0.1) {
        for (let el = 30; el > -5; el -= 0.05) {
          if (isObjectAt(m, az, el)) {
            top = Math.max(top, el)
            break
          }
        }
      }
      return top
    }
    const left = crownTop(-7.7, -4.6)
    const right = crownTop(5.6, 9.2)
    console.log(`  far palm crowns: left ${left.toFixed(2)} deg, right ${right.toFixed(2)} deg; formation center ${centerElev.toFixed(2)} deg`)
    check("the formation center sits above both far palm crowns", Math.max(left, right) < 16.7 && centerElev - Math.max(left, right) > 1.5,
      `${left} ${right}`)
  }

  // Lift timing: 2.0 s, two phases of 1.0 s, reversible from where it is (S2).
  let p = 0
  let frames = 0
  while (p < 1 && frames < 1000) {
    p = stepLift(p, 1, 1 / 60)
    frames++
  }
  check("lift takes 2.0 s (within one frame at 60 fps)", Sky.liftS === 2 && Math.abs(frames / 60 - Sky.liftS) <= 1 / 60 + 1e-9, `${frames}`)
  let q = 0.4
  let back = 0
  while (q > 0 && back < 1000) {
    q = stepLift(q, 0, 1 / 60)
    back++
  }
  check("reversing from 40 % takes 40 % of the time", Math.abs(back / 60 - 0.4 * Sky.liftS) <= 1 / 60 + 1e-9, `${back}`)
  check("overall smoothstep (glow and ring blend)", liftEase(0) === 0 && liftEase(1) === 1 && Math.abs(liftEase(0.5) - 0.5) < EPS && liftEase(0.25) < 0.25)
  {
    const a0 = liftPhases(0)
    const aq = liftPhases(0.25)
    const am = liftPhases(0.5)
    const a3 = liftPhases(0.75)
    const a1 = liftPhases(1)
    check("two phases, smoothstep in each: rise over the first 1.0 s, push out over the second",
      a0.rise === 0 && a0.out === 0 && Math.abs(aq.rise - 0.5) < EPS && aq.out === 0 && am.rise === 1 && am.out === 0 &&
        a3.rise === 1 && Math.abs(a3.out - 0.5) < EPS && Math.abs(a3.outLinear - 0.5) < EPS && a1.out === 1 &&
        liftPhases(0.1).rise < 0.2 && liftPhases(0.6).out < 0.2,
      JSON.stringify([aq, a3]))
  }
  check("venue fades out in the first 0.5 s", venueOpacity(0) === 1 && venueOpacity(0.25) === 0 && venueOpacity(1) === 0 &&
    Math.abs(venueOpacity(0.125) - 0.5) < EPS, `${venueOpacity(0.125)}`)
  check("reveal: off through phase 1, complete at half of phase 2", liftRevealWeight(0) === 0 && liftRevealWeight(0.5) === 0 &&
    Math.abs(liftRevealWeight(0.625) - 0.5) < EPS && liftRevealWeight(0.75) === 1 && liftRevealWeight(1) === 1)

  // Scale in log space helper.
  check("logLerp: the geometric mean halfway", Math.abs(logLerp(1, 250, 0) - 1) < EPS && Math.abs(logLerp(1, 250, 1) - 250) < 1e-9 &&
    Math.abs(logLerp(1, 250, 0.5) - Math.sqrt(250)) < 1e-9)

  // The lift path from the table pose (eye 40 cm above, 105 cm ahead; 0.4 cm per show m) to the sky anchor (100 cm per m).
  const table = {x: 0, y: -40, z: -105}
  const d0 = Math.hypot(table.x, table.y, table.z)
  const dSky = Math.hypot(a.x, a.y, a.z)
  const near = Sky.nearM * 100
  const pose = (pp: number) => liftPose(eye, table, 0.4, a, 100, near, pp)
  const dist = (v: {x: number; y: number; z: number}) => Math.hypot(v.x - eye.x, v.y - eye.y, v.z - eye.z)
  const start = pose(0)
  const mid = pose(0.5)
  const end = pose(1)
  check("lift path starts on the table at the table scale", dist({x: start.position.x - table.x + eye.x, y: start.position.y - table.y + eye.y,
    z: start.position.z - table.z + eye.z}) < 1e-9 && Math.abs(start.scale - 0.4) < 1e-12)
  check("it ends at the anchor at true scale", Math.hypot(end.position.x - a.x, end.position.y - a.y, end.position.z - a.z) < 1e-6 &&
    Math.abs(end.scale - 100) < 1e-9)
  // End of phase 1: near (3 m), on the sky anchor's view ray, at the sky's angular scale.
  const skyDir = {x: a.x / dSky, y: a.y / dSky, z: a.z / dSky}
  const midDir = {x: mid.position.x / mid.distance, y: mid.position.y / mid.distance, z: mid.position.z / mid.distance}
  check("phase 1 ends 3 m away on the sky anchor's view ray at the final angular scale", Math.abs(mid.distance - near) < 1e-9 &&
    Math.abs(skyDir.x * midDir.x + skyDir.y * midDir.y + skyDir.z * midDir.z - 1) < 1e-12 && Math.abs(mid.scale / mid.distance - 100 / dSky) < 1e-12,
    `${mid.distance} ${mid.scale}`)
  // Phase 2: every show point stays on its own view ray (a homothety about the eye), so the image is fixed.
  {
    const pts = [{x: -40, y: 100, z: 0}, {x: 40, y: 20, z: 12}, {x: 0, y: 0, z: 0}, {x: 25, y: 60, z: -8}]
    let worstDeg = 0
    let worstScale = 0
    for (let i = 0; i <= 40; i++) {
      const pp = 0.5 + 0.5 * (i / 40)
      const ps = pose(pp)
      worstScale = Math.max(worstScale, Math.abs(ps.scale / ps.distance - 100 / dSky) * dSky)
      for (const pt of pts) {
        // The sky rotation is a yaw only; for the ray check a show point scaled about the origin is enough.
        const w = {x: ps.position.x + pt.x * ps.scale, y: ps.position.y + pt.y * ps.scale, z: ps.position.z + pt.z * ps.scale}
        const f = {x: end.position.x + pt.x * end.scale, y: end.position.y + pt.y * end.scale, z: end.position.z + pt.z * end.scale}
        const cos = (w.x * f.x + w.y * f.y + w.z * f.z) / (Math.hypot(w.x, w.y, w.z) * Math.hypot(f.x, f.y, f.z))
        worstDeg = Math.max(worstDeg, Math.acos(Math.min(1, cos)) / (Math.PI / 180))
      }
    }
    check("phase 2: the image is fixed (every point on its own view ray, angular scale constant)", worstDeg < 1e-4 && worstScale < 1e-9,
      `${worstDeg} deg, ${worstScale}`)
  }
  // Phase 1 keeps the swarm near and grows its angular size monotonically.
  {
    let maxD = 0
    let mono = true
    let prevK = 0.4 / d0
    for (let i = 1; i <= 40; i++) {
      const ps = pose(0.5 * (i / 40))
      maxD = Math.max(maxD, ps.distance)
      const k = ps.scale / ps.distance
      if (k < prevK - 1e-15) {
        mono = false
      }
      prevK = k
    }
    console.log(`  lift: table ${(d0 / 100).toFixed(2)} m -> ${Sky.nearM} m at the end of phase 1 -> ${(dSky / 100).toFixed(1)} m; ` +
      `angular scale ${(0.4 / d0 * 1e4).toFixed(1)} -> ${(100 / dSky * 1e4).toFixed(1)} (x1e-4)`)
    check("phase 1 stays within 3 m and its angular size only grows", maxD <= near + 1e-9 && mono, `${maxD}`)
  }
  // The reveal is complete while the swarm is still nearer than the rooftops of the preview street (S0: about 38 m).
  {
    let atComplete = 0
    for (let i = 0; i <= 400; i++) {
      const pp = i / 400
      if (liftRevealWeight(pp) < 1) {
        atComplete = Math.max(atComplete, pose(pp).distance)
      }
    }
    // The formation's depth adds about 10 % (175 to 193 m in the sky).
    console.log(`  reveal complete with the swarm origin at ${(atComplete / 100).toFixed(1)} m (deepest drones about ${(atComplete * 1.1 / 100).toFixed(1)} m); nearest rooftops about 38 m`)
    const exact = pose(0.5 + 0.5 * Sky.revealShareOfPushOut).distance
    check("the reveal completes at sqrt(3 m x 175 m), before the swarm passes the nearest rooftops",
      atComplete <= exact && exact * 1.1 < 3800 && Math.abs(exact - Math.sqrt(near * dSky)) < 1e-6, `${atComplete} ${exact}`)
  }
  // The return runs the same path in reverse (the pose is a function of p only).
  {
    const x = pose(0.37)
    const y = pose(0.37)
    check("the return runs the same path", x.position.x === y.position.x && x.scale === y.scale)
  }

  // Visual-size math.
  check("0.15 deg is 0.60 m at 230 m (S0)", Math.abs(sizeForAngle(0.15, 230) - 0.602) < 0.001, `${sizeForAngle(0.15, 230)}`)
  {
    const r = rng(77)
    let worst = 0
    for (let i = 0; i < 200; i++) {
      const ang = 0.01 + 20 * r()
      const dist = 1 + 50000 * r()
      worst = Math.max(worst, Math.abs(angleOfSize(sizeForAngle(ang, dist), dist) - ang))
    }
    check("angleOfSize inverts sizeForAngle (200 random)", worst < 1e-9, `${worst}`)
  }
  // The drone core: 0.33 cm on the table (2 x 0.3 x 0.55 cm) at 106.2 cm -> 0.15 deg at the center distance in the sky.
  const tableCore = 2 * 0.3 * 0.55
  const tableDist = Math.hypot(105, 40 - Venue.formationCenterAltM * 0.4)
  const skyDist = Math.hypot(D, Venue.formationCenterAltM * 100 - H)
  const coreSky = blendedSize(tableCore, tableDist, Sky.dotAngleDeg, skyDist, 1)
  console.log(`  drone core: table ${angleOfSize(tableCore, tableDist).toFixed(3)} deg; sky ${coreSky.toFixed(1)} cm at ${(skyDist / 100).toFixed(1)} m ` +
    `(quad half size ${(coreSky / 0.6).toFixed(1)} cm), ${angleOfSize(coreSky, skyDist).toFixed(4)} deg`)
  check("blend starts at the table size", Math.abs(blendedSize(tableCore, tableDist, Sky.dotAngleDeg, tableDist, 0) - tableCore) < 1e-9)
  check("blend ends at exactly 0.15 deg", Math.abs(angleOfSize(coreSky, skyDist) - 0.15) < 1e-9)
  {
    // Visual angle moves monotonically from the table's to the sky's, at any distance along the way.
    let mono = true
    let prev = angleOfSize(tableCore, tableDist)
    for (let i = 1; i <= 50; i++) {
      const u = i / 50
      const dist = logLerp(tableDist, skyDist, u)
      const ang = angleOfSize(blendedSize(tableCore, tableDist, Sky.dotAngleDeg, dist, u), dist)
      if (ang > prev + 1e-12) {
        mono = false
      }
      prev = ang
    }
    check("dot visual angle blends monotonically (0.18 -> 0.15 deg)", mono)
  }
  // The conflict ring: 3.6 cm across on the table, about 2 deg across in the sky.
  const ringSky = blendedSize(3.6, tableDist, Sky.ringAngleDeg, skyDist, 1)
  console.log(`  conflict ring: table ${angleOfSize(3.6, tableDist).toFixed(2)} deg; sky ${(ringSky / 100).toFixed(2)} m across at ${(skyDist / 100).toFixed(1)} m`)
  check("ring is 2 deg across in the sky", Math.abs(angleOfSize(ringSky, skyDist) - 2) < 1e-9)

  // Skyline reveal.
  const R = pv.skylineRevealDeg
  check("reveal: hidden at and below the reveal angle", revealLevel(R, R) === 0 && revealLevel(R - 3, R) === 0 && revealLevel(-90, R) === 0)
  check("reveal: fully lit 0.5 deg above it, half way at 0.25 deg", revealLevel(R + 0.5, R) === 1 && revealLevel(R + 4, R) === 1 &&
    Math.abs(revealLevel(R + 0.25, R) - 0.5) < EPS)
  {
    // A drone rising at the image plane from the street to 100 m: no pop, every 1 cm step changes its LED by under 2 %.
    let worst = 0
    let prev = 0
    let lit = -1
    for (let cm = 0; cm <= 10000; cm++) {
      const elev = elevationDeg(eye, {x: a.x, y: a.y + cm, z: a.z})
      const level = revealLevel(elev, R)
      worst = Math.max(worst, Math.abs(level - prev))
      if (lit < 0 && level >= 1) {
        lit = cm / 100
      }
      prev = level
    }
    const from = pv.eyeHeightM + pv.audienceDistanceM * Math.tan((R * Math.PI) / 180)
    const to = pv.eyeHeightM + pv.audienceDistanceM * Math.tan(((R + Sky.revealBandDeg) * Math.PI) / 180)
    console.log(`  a rising drone starts to show at ${from.toFixed(1)} m and is fully lit from ${lit.toFixed(1)} m; largest step per cm ${(worst * 100).toFixed(3)} %`)
    check("drones rise from behind the rooftops (no pop)", worst < 0.02 && lit > from && lit <= to + 0.01, `${worst} ${lit} ${from} ${to}`)
  }
  check("reveal weight: 0 on the table, the full level in the sky", revealedLed(0.8, 0.25, 0) === 0.8 &&
    Math.abs(revealedLed(0.8, 0.25, 1) - 0.2) < EPS && Math.abs(revealedLed(1, 0, 0.5) - 0.5) < EPS)
  check("Open site reveals everything above the horizon", revealLevel(0.5, OPEN_SITE.skylineRevealDeg) === 1 &&
    revealLevel(-0.5, OPEN_SITE.skylineRevealDeg) === 0)
}

section("Sky view: site mask of the preview profile (spec section 13, S4)")
{
  const pv = PREVIEW_SITE
  const m = pv.siteMask as SiteMask
  check("the preview profile has the baked mask, Open site has none", !!m && OPEN_SITE.siteMask === null && m.name === pv.name)
  check("mask grid: 5 px per degree, azimuth -60..+60, elevation 63..-5", m.pxPerDeg === 5 && m.cols === 600 && m.rows === 340 &&
    m.azMinDeg === -60 && m.elMaxDeg === 63, `${m.cols} x ${m.rows}`)
  let objects = 0
  for (let i = 0; i < m.cells.length; i++) {
    objects += m.cells[i]
  }
  check("decoded object cells match the baked checksum", objects === PREVIEW_SITE_MASK_BAKED.objectCells, `${objects}`)
  const throws = (b: BakedSiteMask): boolean => {
    try {
      decodeSiteMask(b)
      return false
    } catch {
      return true
    }
  }
  const rowsOf = PREVIEW_SITE_MASK_BAKED.runs.split(",")
  check("the decoder rejects a short row, a missing row and a wrong checksum",
    throws({...PREVIEW_SITE_MASK_BAKED, runs: ["0.1", ...rowsOf.slice(1)].join(",")}) &&
      throws({...PREVIEW_SITE_MASK_BAKED, runs: rowsOf.slice(1).join(",")}) &&
      throws({...PREVIEW_SITE_MASK_BAKED, objectCells: PREVIEW_SITE_MASK_BAKED.objectCells + 1}))

  // Spot checks against the S0 survey and the S3 sky map.
  const spots: Array<[string, number, number, boolean]> = [
    ["formation center in the gap (-0.3, 14.2)", -0.3, 14.2, false],
    ["open sky above the gap (0, 30)", 0, 30, false],
    ["end of the street (0, 5)", 0, 5, true],
    ["the street below the horizon (0, -1)", 0, -1, true],
    ["brick tower (+15, 20)", 15, 20, true],
    ["fluted left building (-20, 15)", -20, 15, true],
    ["small gap palm crown (-7, 15)", -7, 15, true],
    ["small gap palm crown (+7, 15)", 7, 15, true],
    ["left buildings (-50, 20)", -50, 20, true],
    ["above the map (0, 70): sky", 0, 70, false],
    ["left of the map (-80, 30): object", -80, 30, true],
    ["below the map (0, -8): object", 0, -8, true],
  ]
  const missed = spots.filter(([, az, el, obj]) => isObjectAt(m, az, el) !== obj).map(([n]) => n)
  check("spot checks: sky in the gap, objects on the buildings, palms and street", missed.length === 0, missed.join("; "))

  // Edge softness on a synthetic mask: objects in the left half (azimuth below 0), elevation around 0.
  const toy: SiteMask = {name: "toy", pxPerDeg: 5, azMinDeg: -4, elMaxDeg: 4, cols: 40, rows: 40, cells: new Uint8Array(1600)}
  for (let r = 0; r < 40; r++) {
    for (let c = 0; c < 20; c++) {
      toy.cells[r * 40 + c] = 1
    }
  }
  check("soft edge: 0 anywhere on an object cell, up to its edge", siteMaskLevel(toy, -1, 0) === 0 && siteMaskLevel(toy, -0.0001, 0) === 0 &&
    siteMaskLevel(toy, 0, 0) === 0)
  check("soft edge: half at 0.15 deg into the sky, full from 0.3 deg", Math.abs(siteMaskLevel(toy, 0.15, 0) - 0.5) < 1e-9 &&
    siteMaskLevel(toy, MASK_SOFT_EDGE_DEG, 0) === 1 && siteMaskLevel(toy, 1, 0) === 1)
  {
    let mono = true
    let worstStep = 0
    let prev = 0
    for (let i = 0; i <= 4000; i++) {
      const az = -0.1 + i * 0.0001
      const l = siteMaskLevel(toy, az, 0.37)
      if (l < prev - 1e-12) {
        mono = false
      }
      worstStep = Math.max(worstStep, l - prev)
      prev = l
    }
    console.log(`  soft edge: largest change per 0.0001 deg ${(worstStep * 100).toFixed(3)} % (no pop)`)
    check("soft edge: rises monotonically and smoothly across the edge (no pop)", mono && worstStep < 0.001, `${worstStep}`)
  }
  {
    // Azimuth counts cos(elevation) as much as elevation: at 60 deg up, 0.3 deg of azimuth is 0.15 deg of arc.
    const high: SiteMask = {...toy, elMaxDeg: 64}
    check("soft edge: angular distance on the sphere", Math.abs(siteMaskLevel(high, 0.3, 60) - 0.5) < 1e-9 &&
      Math.abs(distanceToObjectDeg(high, 0.3, 60, 1) - 0.15) < 1e-9)
    // A single object cell: the distance to its corner is diagonal.
    const dot: SiteMask = {...toy, cells: new Uint8Array(1600)}
    dot.cells[20 * 40 + 20] = 1 // azimuth 0..0.2, elevation 0..-0.2 at row 20
    const dd = distanceToObjectDeg(dot, 0.3, 0.1, 1)
    check("soft edge: distance to a lone cell's corner", Math.abs(dd - Math.hypot(0.1, 0.1)) < 1e-6, `${dd}`)
  }
  {
    // The real mask: level is 0 exactly on object cells and matches a brute-force distance elsewhere.
    const r = rng(4242)
    let onObject = 0
    let leak = 0
    let worst = 0
    for (let i = 0; i < 3000; i++) {
      const az = -25 + 50 * r()
      const el = -2 + 32 * r()
      const l = siteMaskLevel(m, az, el)
      if (isObjectAt(m, az, el)) {
        onObject++
        if (l !== 0) {
          leak++
        }
        continue
      }
      // Brute force over the cells within 1 deg.
      let best = Infinity
      const cosE = Math.cos((el * Math.PI) / 180)
      for (let row = Math.floor((m.elMaxDeg - el - 1) * 5); row <= Math.floor((m.elMaxDeg - el + 1) * 5); row++) {
        for (let col = Math.floor((az - m.azMinDeg - 2) * 5); col <= Math.floor((az - m.azMinDeg + 2) * 5); col++) {
          if (m.cells[row * m.cols + col] !== 1) {
            continue
          }
          const a0 = m.azMinDeg + col / 5
          const e0 = m.elMaxDeg - (row + 1) / 5
          const dx = Math.max(a0 - az, 0, az - (a0 + 0.2)) * cosE
          const dy = Math.max(e0 - el, 0, el - (e0 + 0.2))
          best = Math.min(best, Math.hypot(dx, dy))
        }
      }
      const want = best >= MASK_SOFT_EDGE_DEG ? 1 : (() => {
        const x = best / MASK_SOFT_EDGE_DEG
        return x * x * (3 - 2 * x)
      })()
      worst = Math.max(worst, Math.abs(l - want))
    }
    check("real mask: 0 on every sampled object cell, the soft edge as brute force elsewhere (3000 directions)",
      leak === 0 && worst < 1e-9 && onObject > 300, `${onObject} on objects, ${leak} leaks, worst ${worst}`)
  }
  check("Open site keeps the skyline reveal (no mask)", skyVisibility(OPEN_SITE, 30, 0.5) === revealLevel(0.5, 0) &&
    skyVisibility(OPEN_SITE, 30, -0.5) === 0 && skyVisibility(OPEN_SITE, -170, 12) === 1)
  check("the preview profile uses the mask, not the 10 deg angle", skyVisibility(pv, -0.3, 9.6) === siteMaskLevel(m, -0.3, 9.6) &&
    skyVisibility(pv, -0.3, 9.6) > 0 && skyVisibility(pv, 7, 15) === 0)

  // The shows in the sky at rest (175 m, +0.5 deg, eye 1.733 m): no drone over an object cell keeps an alpha above 0.05.
  // World frame (eye at the origin, world cm): the sky pose is a yaw that points show -z along the heading.
  const H = pv.headingDeg as number
  const hd = headingDirection(H)
  const right = {x: -hd.z, z: hd.x} // show +x: the heading's right
  const anchor = skyAnchor({x: 0, y: 0, z: 0}, H, pv.audienceDistanceM * 100, pv.eyeHeightM * 100)
  const eyeShow = {x: 0, y: pv.eyeHeightM, z: pv.audienceDistanceM} // the eye in show meters
  const cel = hydrateEntry(BAKED_PRESETS.entries[1])
  const shows: Array<[string, CompiledShow]> = [
    ["Opening", hydrateEntry(BAKED_PRESETS.entries[0]).show],
    ["Celebration", cel.show],
    ["Celebration after Respace", cel.fixes[0].fix.show],
    ["AI prompt 1", compileShow(AI_LIVE2_PROMPT1)],
    ["AI prompt 2", compileShow(AI_LIVE3_PROMPT2)],
    ["AI prompt 3", compileShow(AI_LIVE2_PROMPT3)],
  ]
  let samples = 0
  let overObject = 0
  let overBright = 0
  let worstAlphaOver = 0
  let worstAzErr = 0
  let ms = 0
  let lookups = 0
  for (const [name, show] of shows) {
    const frame = createShowFrame(show)
    let lit = 0
    let hidden = 0
    let holdLit = 0
    let holdShown = 0
    for (let t = 0; t <= show.duration; t += 0.1) {
      evaluate(show, t, frame)
      const isHold = show.segments[frame.segmentIndex].kind === "hold"
      const t0 = performance.now()
      for (let d = 0; d < show.droneCount; d++) {
        const led = frame.ledOn[d]
        if (led <= 0) {
          continue
        }
        const x = frame.positions[d * 3]
        const y = frame.positions[d * 3 + 1]
        const z = frame.positions[d * 3 + 2]
        // World cm, from the sky pose; direction from the eye in world terms.
        const w = {x: anchor.x + (right.x * x - hd.x * z) * 100, y: anchor.y + y * 100, z: anchor.z + (right.z * x - hd.z * z) * 100}
        const az = headingOf(w.x, w.z)
        const el = elevationDeg({x: 0, y: 0, z: 0}, w)
        // The renderer's formula (show frame plus heading) must give the same direction.
        const dx = x - eyeShow.x
        const dz = z - eyeShow.z
        const azRenderer = H + (Math.atan2(dx, -dz) * 180) / Math.PI
        worstAzErr = Math.max(worstAzErr, Math.abs(azRenderer - az))
        const alpha = Math.round(revealedLed(led, skyVisibility(pv, az, el), 1) * 63) / 63
        lookups++
        samples++
        lit++
        if (alpha <= 0) {
          hidden++
        }
        if (isHold) {
          holdLit++
          if (alpha > 0) {
            holdShown++
          }
        }
        if (isObjectAt(m, az, el)) {
          overObject++
          worstAlphaOver = Math.max(worstAlphaOver, alpha)
          if (alpha > 0.05) {
            overBright++
          }
        }
      }
      ms += performance.now() - t0
    }
    console.log(`  ${name}: ${lit} lit drone samples, ${((100 * hidden) / lit).toFixed(1)} % hidden by the mask; holds ${((100 * holdShown) / Math.max(1, holdLit)).toFixed(1)} % shown`)
  }
  console.log(`  ${samples} samples, ${overObject} over object cells, worst alpha there ${worstAlphaOver}; ${((ms * 1000) / lookups).toFixed(2)} us per lit drone (direction + mask)`)
  check("the renderer's azimuth (show frame + heading) is the world azimuth", worstAzErr < 1e-9, `${worstAzErr}`)
  check("no drone over an object cell keeps an alpha above 0.05 (six shows in the sky, every 0.1 s)",
    overObject > 1000 && overBright === 0 && worstAlphaOver === 0, `${overObject} over, ${overBright} bright, worst ${worstAlphaOver}`)
  {
    // HELLO (Opening's third hold): the two small gap palms take part of H and O; the rest shows.
    const op = shows[0][1]
    const hello = op.segments.filter((g) => g.kind === "hold")[2]
    const f = evaluate(op, (hello.t0 + hello.t1) / 2, createShowFrame(op))
    let shown = 0
    let lit = 0
    for (let d = 0; d < op.droneCount; d++) {
      if (f.ledOn[d] <= 0) continue
      lit++
      const x = f.positions[d * 3]
      const y = f.positions[d * 3 + 1]
      const z = f.positions[d * 3 + 2]
      const dx = x - eyeShow.x
      const dz = z - eyeShow.z
      const az = H + (Math.atan2(dx, -dz) * 180) / Math.PI
      const el = (Math.atan2(y - eyeShow.y, Math.hypot(dx, dz)) * 180) / Math.PI
      if (skyVisibility(pv, az, el) > 0) shown++
    }
    console.log(`  HELLO hold: ${shown} of ${lit} lit drones show, ${lit - shown} hidden behind the gap palms and rooftops`)
    check("HELLO: most of the word shows, the palm crowns hide part of it", shown > lit * 0.5 && shown < lit, `${shown}/${lit}`)
  }
}

section("Logos: client SVGs, checked like any scene (L1)")
{
  clearRegisteredLogos()
  const doc = (name: string): string => readFileSync(new URL(`../docs/prototype/logos/${name}`, import.meta.url), "utf8")
  const peaksSvg = doc("peaks.svg")
  const badgeSvg = doc("badge.svg")
  check("LEAF fixture copies = docs/prototype/logos (peaks, badge)", LOGO_PEAKS_SVG === peaksSvg && LOGO_BADGE_SVG === badgeSvg)
  check("LEAF fixtures list both files, oldest first (the library sorts)",
    LOGO_FIXTURE_FILES.map((f) => f.name).join(",") === "badge.svg,peaks.svg" && LOGO_FIXTURE_FILES[0].createdAt < LOGO_FIXTURE_FILES[1].createdAt)
  check("test logos are original: no brand words, no text elements", !/<text|font|®|™/i.test(peaksSvg + badgeSvg))

  // Valid paths: the client-style mark.
  const peaks = parseSvgLogo(peaksSvg)
  check("peaks.svg is accepted", peaks.ok && peaks.reason === "" && peaks.logo !== null, peaks.detail)
  const pl = peaks.logo!
  check("peaks.svg: 3 path elements, 4 subpaths, the root viewBox read",
    pl.pathElements === 3 && pl.paths.length === 3 && JSON.stringify(pl.viewBox) === "[0,10,200,140]", `${pl.pathElements} ${pl.paths.length} ${pl.viewBox}`)
  const allPts = pl.paths.flatMap((p) => p.pts)
  const bx = [Math.min(...allPts.map((q) => q.x)), Math.max(...allPts.map((q) => q.x))]
  const by = [Math.min(...allPts.map((q) => q.y)), Math.max(...allPts.map((q) => q.y))]
  check("normalized: centered on its box, largest side 1, z 0",
    Math.abs(bx[0] + bx[1]) < 1e-9 && Math.abs(by[0] + by[1]) < 1e-9 && Math.abs(Math.max(bx[1] - bx[0], by[1] - by[0]) - 1) < 1e-9 &&
      allPts.every((q) => q.z === 0), `${bx} ${by}`)
  check("normalized: proportions kept (aspect 180 / 114)", Math.abs((bx[1] - bx[0]) / (by[1] - by[0]) - 180 / 114) < 1e-9 && Math.abs(pl.aspect - 180 / 114) < 1e-9,
    `${pl.aspect}`)
  // The sun is at the top right in SVG (y 20..50, x 130..160): after the y flip it is in the upper right quadrant.
  const sun = pl.paths[1].pts
  check("normalized: SVG y flipped to point up (the sun stays at the top right)", sun.every((q) => q.x > 0 && q.y > 0))
  check("relative commands = absolute (the sun's relative curves close on its start: closed, gap under one curve step)",
    pl.paths[1].closed && Math.hypot(sun[sun.length - 1].x - sun[0].x, sun[sun.length - 1].y - sun[0].y) < 0.01)

  // Normalization = the built-in mark's frame: the mark's own SVG through this parser flies exactly like the mark.
  const markSvg = readFileSync(new URL("../Assets/_Prototype/Logo/skycue-mark.svg", import.meta.url), "utf8")
  const mark = parseSvgLogo(markSvg)
  check("the SKYCUE mark's own SVG passes the strict parser", mark.ok, mark.detail)
  registerLogo("mark.svg", mark.logo!)
  let sameAsMark = true
  for (const sizeM of [20, 50, 77, 80]) {
    const a = buildFormation({shape: "logo", sizeM, spacingM: 2, minSeparationM: 1.5, maxPoints: 300, seed: 7})
    const b = buildFormation({shape: "logo", logoId: "mark.svg", sizeM, spacingM: 2, minSeparationM: 1.5, maxPoints: 300, seed: 7})
    sameAsMark = sameAsMark && a.points.length === b.points.length && a.points.every((p, i) =>
      Math.abs(p.x - b.points[i].x) < 1e-9 && Math.abs(p.y - b.points[i].y) < 1e-9 && Math.abs(p.z - b.points[i].z) < 1e-9)
  }
  check("normalization: the mark loaded as a client logo = the built-in mark, point for point (20, 50, 77, 80 m)", sameAsMark)
  check("normalization: the viewBox never changes the drawing",
    JSON.stringify(parseSvgLogo(peaksSvg.replace('viewBox="0 10 200 140"', 'viewBox="-500 -500 9000 50"')).logo!.paths) === JSON.stringify(pl.paths))

  // Every rejection reason, with the short copy shown on the card.
  const svg = (inner: string, root = 'viewBox="0 0 100 100"'): string => `<svg xmlns="http://www.w3.org/2000/svg" ${root}>${inner}</svg>`
  const P = '<path d="M10 10 L90 90"/>'
  const curves = "M0 0 " + Array.from({length: 260}, (_, i) => `C${i} 1 ${i} 2 ${i + 1} 0`).join(" ")
  const rejects: Array<[string, unknown, string]> = [
    ["not text", 42, LogoReject.notSvg],
    ["plain text", "hello", LogoReject.notSvg],
    ["an HTML root", "<html><path d='M0 0 L1 1'/></html>", LogoReject.notSvg],
    ["no svg element", "<!-- nothing -->", LogoReject.notSvg],
    ["badge.svg (a transform on its ring)", badgeSvg, LogoReject.transform],
    ["a transform on the root", svg(P, 'viewBox="0 0 100 100" transform="scale(2)"'), LogoReject.transform],
    ["a script element", svg(P + "<script>alert(1)</script>"), LogoReject.script],
    ["an event handler", svg('<path d="M0 0 L9 9" onclick="x()"/>'), LogoReject.script],
    ["an onload on the root", svg(P, 'viewBox="0 0 100 100" onload="x()"'), LogoReject.script],
    ["an image", svg(P + '<image width="10" height="10"/>'), LogoReject.image],
    ["a text element", svg(P + "<text>HI</text>"), LogoReject.text],
    ["character data", svg(P + "HELLO"), LogoReject.text],
    ["CDATA", svg(P + "<![CDATA[x]]>"), LogoReject.text],
    ["an href", svg('<path d="M0 0 L9 9" href="https://example.com/x"/>'), LogoReject.external],
    ["an xlink:href", svg('<path d="M0 0 L9 9" xlink:href="#a"/>'), LogoReject.external],
    ["a url() value", svg('<path d="M0 0 L9 9" style="stroke:url(#g)"/>'), LogoReject.external],
    ["a use element", svg(P + '<use href="#a"/>'), LogoReject.external],
    ["a style element", svg("<style>path{}</style>" + P), LogoReject.external],
    ["a stylesheet instruction", '<?xml-stylesheet href="a.css"?>' + svg(P), LogoReject.external],
    ["a DOCTYPE with an entity", '<!DOCTYPE svg [<!ENTITY x "y">]>' + svg(P), LogoReject.doctype],
    ["a group", svg("<g>" + P + "</g>"), LogoReject.element("g")],
    ["a circle", svg('<circle r="5"/>'), LogoReject.element("circle")],
    ["something inside a path", svg('<path d="M0 0 L9 9"><animate/></path>'), LogoReject.element("animate")],
    ["no path", svg(""), LogoReject.noPath],
    ["a path without d", svg("<path/>"), LogoReject.pathNoData],
    ["an empty d", svg('<path d="  "/>'), LogoReject.pathNoData],
    ["an arc", svg('<path d="M10 10 A5 5 0 0 1 20 20"/>'), LogoReject.arcs],
    ["a relative arc", svg('<path d="M10 10 a5 5 0 0 1 20 20"/>'), LogoReject.arcs],
    ["a missing number", svg('<path d="M10 10 L20"/>'), LogoReject.badPath],
    ["path data not starting with M", svg('<path d="L10 10"/>'), LogoReject.badPath],
    ["a zero viewBox", svg(P, 'viewBox="0 0 0 100"'), LogoReject.viewBox],
    ["a viewBox of words", svg(P, 'viewBox="a b c d"'), LogoReject.viewBox],
    ["three viewBox numbers", svg(P, 'viewBox="0 0 100"'), LogoReject.viewBox],
    ["too much detail (260 curves)", svg(`<path d="${curves}"/>`), LogoReject.tooComplex],
    ["a path that draws nothing", svg('<path d="M10 10"/>'), LogoReject.empty],
    ["a zero-size path", svg('<path d="M10 10 L10 10"/>'), LogoReject.empty],
    ["an unclosed root", '<svg viewBox="0 0 9 9"><path d="M0 0 L9 9"/>', LogoReject.malformed],
    ["an unquoted attribute", "<svg viewBox=0><path d='M0 0 L9 9'/></svg>", LogoReject.malformed],
    ["a duplicate attribute", svg('<path d="M0 0 L9 9" d="M1 1 L2 2"/>'), LogoReject.malformed],
    ["a stray end tag", svg(P + "</g>"), LogoReject.malformed],
    ["an element after the root", svg(P) + P, LogoReject.malformed],
    ["an entity reference", svg('<path d="M0 0 L9 9" stroke="&amp;"/>'), LogoReject.malformed],
  ]
  const reasonsSeen = new Set<string>()
  for (const [what, input, reason] of rejects) {
    const r = parseSvgLogo(input)
    reasonsSeen.add(reason)
    check(`rejected: ${what} -> "${reason}"`, !r.ok && r.logo === null && r.reason === reason, `${r.ok} "${r.reason}" (${r.detail})`)
  }
  const fixedReasons = Object.values(LogoReject).filter((v) => typeof v === "string") as string[]
  check("every file rejection reason is covered by a case (over 64 KB below; cannot be flown is not a file check)", fixedReasons.every((r) => r === LogoReject.tooLarge || r === LogoReject.cannotFly || reasonsSeen.has(r)),
    fixedReasons.filter((r) => !reasonsSeen.has(r) && r !== LogoReject.tooLarge && r !== LogoReject.cannotFly).join(", "))

  // Size limit: 64 KB counted as UTF-8 bytes; exactly 64 KB passes, one byte more is rejected.
  const pad = (target: number, filler = "x"): string => {
    const base = svg(P)
    const shell = "<!--" + "-->"
    const n = target - utf8Bytes(base) - utf8Bytes(shell)
    return `<!--${filler.repeat(Math.floor(n / utf8Bytes(filler)))}${"x".repeat(n % utf8Bytes(filler))}-->` + base
  }
  const at = pad(LOGO_MAX_BYTES)
  const over = pad(LOGO_MAX_BYTES + 1)
  check("size: exactly 64 KB is accepted", utf8Bytes(at) === LOGO_MAX_BYTES && parseSvgLogo(at).ok, `${utf8Bytes(at)}`)
  check("size: 64 KB + 1 byte is rejected (over 64 KB)", utf8Bytes(over) === LOGO_MAX_BYTES + 1 && parseSvgLogo(over).reason === LogoReject.tooLarge)
  const wide = pad(LOGO_MAX_BYTES + 3, "é")
  check("size: counted in UTF-8 bytes, not characters", wide.length <= LOGO_MAX_BYTES && parseSvgLogo(wide).reason === LogoReject.tooLarge,
    `${wide.length} chars, ${utf8Bytes(wide)} bytes`)
  check("utf8Bytes: 1, 2, 3 and 4-byte characters", utf8Bytes("a") === 1 && utf8Bytes("é") === 2 && utf8Bytes("…") === 3 && utf8Bytes("😀") === 4)
  check("size: the test logos are well under the limit", utf8Bytes(peaksSvg) < 2048 && utf8Bytes(badgeSvg) < 2048)

  // The card: "Logo rejected" headline, the reason as the detail line on one line of the 14 cm card at the label size.
  const cardCap = 98 * Math.tan((0.68 * Math.PI) / 180)
  const consoleCap = 96.3 * Math.tan((0.68 * Math.PI) / 180)
  const allReasons = fixedReasons.concat([LogoReject.element("foreignobject"), "download failed"])
  check("card copy: Logo rejected · <reason>, split at its separator",
    Copy.cardLines(Copy.logoRejected(LogoReject.transform)).join("|") === "Logo rejected|has a transform")
  // UI polish geometry: card inner width 23 - 2 x 1.2 = 20.6 cm, console content 24 - 2 x 1.2 = 21.6 cm.
  const cardInner = Layout.cardWidthCm - 2 * Layout.paddingCm
  const consoleInner = Layout.consoleWidthCm - 2 * Layout.paddingCm
  const tileW = (cardInner - Layout.gridCm) / 2
  check("geometry: card inner 20.6 cm, console content 21.6 cm, tiles 10.05 cm",
    Math.abs(cardInner - 20.6) < 1e-9 && Math.abs(consoleInner - 21.6) < 1e-9 && Math.abs(tileW - 10.05) < 1e-9)
  check("card copy: every reason fits one meta line of the card", allReasons.every((r) => labelWidthCm(r, cardCap) <= cardInner),
    allReasons.filter((r) => labelWidthCm(r, cardCap) > cardInner).join(", "))
  const tileReasonW = tileW - 0.8
  const tileLabels = allReasons.map((r) => tileReason(r))
  check("tile: 19 rejection reasons (17 fixed, has <tag>, download failed), each with its own short label",
    allReasons.length === 19 && new Set(tileLabels).size === 19 && tileLabels.every((l) => l.length > 0), tileLabels.join(" | "))
  check("tile: examples transform / too large / bad path",
    tileReason(LogoReject.transform) === "transform" && tileReason(LogoReject.tooLarge) === "too large" && tileReason(LogoReject.badPath) === "bad path" &&
      tileReason(DOWNLOAD_FAILED) === "download" && tileReason(LogoReject.element("circle")) === tileReason(LogoReject.element("foreignobject")))
  check("tile: every label is no longer than its reason, no …, and fits the tile's 9.25 cm whole at the label size",
    tileLabels.every((l, i) => !l.includes("…") && l.length <= allReasons[i].length && labelWidthCm(l, cardCap) <= tileReasonW),
    tileLabels.map((l) => `${l} ${labelWidthCm(l, cardCap).toFixed(1)}`).join(" | "))
  check("tile: an unknown reason shows as it is", tileReason("something new") === "something new")
  check("tile: the Rejected badge fits the tile with its padding", labelWidthCm(Copy.rejectedBadge, cardCap) + 0.9 <= tileReasonW)
  check("card copy: Logos unavailable", Copy.cardLines(Copy.logosUnavailable)[0] === "Logos unavailable" &&
    Copy.cardLines(Copy.logosUnavailable).every((l) => labelWidthCm(l, cardCap) <= cardInner))
  check("card copy: the Logos header (eyebrow and meta) fits beside Back, the empty note the card",
    trackedWidthCm(Copy.eyebrowLogos, cardCap, Typography.eyebrowTracking) <= cardInner - 3.5 &&
      labelWidthCm(Copy.logosSource, cardCap) <= cardInner - 3.5 && labelWidthCm(Copy.noLogos, cardCap) <= cardInner)
  const rowText = cardInner - 2 * 0.5 - Layout.iconCm - 0.5
  check("chooser: every row's title and muted line fit one line of the 17.6 cm text column",
    [Copy.sampleRow, Copy.yourIdea, Copy.yourIdeaLine, Copy.logos, Copy.logosLine].every((t) => labelWidthCm(t, cardCap) <= rowText),
    `${labelWidthCm(Copy.logosLine, cardCap).toFixed(2)} of ${rowText.toFixed(2)}`)
  // U2 geometry: console and cards 16 cm tall (inner 13.6); every two-line block centers its glyphs.
  const innerH = Layout.consoleHeightCm - 2 * Layout.paddingCm
  const cardGlyphs = cardCap * (1 + Typography.descenderCaps)
  const block = (up: number, down: number) => ({top: up + cardCap / 2, bottom: -down - cardCap / 2 - cardCap * Typography.descenderCaps})
  const two = block(Layout.twoLineUpCm, Layout.twoLineDownCm)
  check("geometry: console and cards 16 cm tall, inner 13.6 cm", Layout.consoleHeightCm === 16 && Math.abs(innerH - 13.6) < 1e-9)
  check("two-line block: glyphs (cap top to descender bottom) centered within 0.02 cm, lines 1.66 cm apart, no overlap",
    Math.abs(two.top + two.bottom) < 0.02 && Math.abs(Layout.twoLineUpCm + Layout.twoLineDownCm - 1.66) < 1e-9 &&
      Layout.twoLineUpCm + Layout.twoLineDownCm - cardCap - cardCap * Typography.descenderCaps > 0.1,
    `top ${two.top.toFixed(3)}, bottom ${two.bottom.toFixed(3)}, glyphs ${cardGlyphs.toFixed(3)}`)
  const rowsH = Layout.eyebrowRowCm + Layout.chooserTopGapCm + 3 * Layout.chooserRowCm + 2 * Layout.chooserRowGapCm
  check("chooser: the eyebrow and three equal rows fill the card's inner height", Math.abs(rowsH - innerH) < 1e-9, rowsH.toFixed(3))
  const rowClear = Layout.chooserRowCm / 2 - Math.max(two.top, -two.bottom)
  check("chooser: at least 0.3 cm between a row's border and its text, above and below", rowClear >= 0.3, `${rowClear.toFixed(3)} cm`)
  check("chooser: the first row starts at least 0.3 cm under the eyebrow's caps",
    Layout.eyebrowRowCm / 2 - cardCap / 2 + Layout.chooserTopGapCm >= 0.3, (Layout.eyebrowRowCm / 2 - cardCap / 2 + Layout.chooserTopGapCm).toFixed(3))
  const gridH = 2 * Layout.logoTileHeightCm + Layout.gridCm
  check("logos: the 2 x 2 grid fills the card from the 3 cm header and 0.5 cm gap to the inner bottom edge",
    Math.abs(Layout.iconButtonCm + Layout.gridCm + gridH - innerH) < 1e-9, gridH.toFixed(2))
  const previewH = Layout.logoTileHeightCm * Layout.logoPreviewShare
  const nameBand = Layout.logoTileHeightCm - previewH
  check("tile: the preview is at least 60 % of the tile; the name's glyphs fit the band below it with 0.15 cm each side",
    Layout.logoPreviewShare >= 0.6 && (nameBand - cardGlyphs) / 2 >= 0.15, `${previewH.toFixed(2)} cm preview, name band ${nameBand.toFixed(2)}, glyphs ${cardGlyphs.toFixed(2)}`)
  check("tile: the rejected badge (1.5 cm pill) and reason block fit the tile with 0.3 cm to spare",
    Layout.logoTileHeightCm / 2 - (Layout.twoLineUpCm + 0.75) >= 0.3 && Layout.logoTileHeightCm / 2 + two.bottom >= 0.3)
  const consoleRows = 1.5 + 2 + 3 + 1.5 + 2 + 0.5
  check("console: five rows fit 13.6 cm with three equal gaps of at least 0.9 cm", (innerH - consoleRows) / 3 >= 0.9, ((innerH - consoleRows) / 3).toFixed(3))
  check("primary buttons: cue fill brighter on hover, dimmer pressed; border strong",
    Intensity.primaryFillHover > Intensity.primaryFill && Intensity.primaryFillPressed < Intensity.primaryFill && Intensity.primaryBorder >= 0.8)
  check("safety card: the issue detail is one meta line; a long Fixed detail breaks at its separators",
    labelWidthCm(Copy.tooDense(0.1, 1.5), cardCap) <= cardInner && labelWidthCm(Copy.respaced(1.58, 69, 300, 1.5), cardCap) > cardInner &&
      Copy.cardLines(Copy.respaced(1.58, 69, 300, 1.5)).every((l) => labelWidthCm(l, cardCap) <= cardInner))
  // Console: eyebrow over title with the pill (dot 0.45 + gap 0.4 + padding 2 x 0.5 + text), 0.5 cm from the title.
  const headCap = 96.3 * Math.tan((Typography.headingCapDeg * Math.PI) / 180)
  const pillW = (t: string) => labelWidthCm(t, consoleCap) + 0.45 + 0.4 + 1.0
  check("pill copy: Safe · 1.52 m, issue counts, Checking…",
    Copy.pillSafe(1.5251, 1.5) === "Safe · 1.52 m" && Copy.pillSafe(2.14, 1.5) === "Safe · 2.1 m" &&
      Copy.pillIssues(1) === "1 issue" && Copy.pillIssues(3) === "3 issues" && Copy.checking === "Checking…")
  const presetTitles = [Copy.titleIdle, Copy.titleTakeoff, Copy.titleLanding, ...[OPENING, CELEBRATION].flatMap((s) => compileShow(s).scenes.map((sc) => sc.label))]
  const roomFor = (pill: string) => consoleInner - 0.5 - pillW(pill)
  check("title row: every preset title (SemiBold, +4 %) fits whole beside the Safe · 1.52 m and 3 issues pills",
    presetTitles.every((t) => 1.04 * labelWidthCm(t, headCap) <= Math.min(roomFor(Copy.pillSafe(1.5251, 1.5)), roomFor(Copy.pillIssues(3)))),
    presetTitles.map((t) => `${t} ${(1.04 * labelWidthCm(t, headCap)).toFixed(1)}`).join(" | ") + ` room ${roomFor(Copy.pillSafe(1.5251, 1.5)).toFixed(2)}`)
  check("title row: the old idle title 300 drones would not fit beside the pill (why idle says Ready)",
    1.04 * labelWidthCm("300 drones", headCap) > roomFor(Copy.pillSafe(1.5251, 1.5)))
  const eyebrows = [OPENING, CELEBRATION].flatMap((spec) => {
    const caps = spec.title.toUpperCase()
    return [Copy.eyebrow(caps, Copy.eyebrowScene(spec.scenes.length, spec.scenes.length)), Copy.eyebrow(caps, Copy.eyebrowReady), Copy.eyebrow(caps, Copy.eyebrowPad)]
  })
  check("eyebrow: every preset eyebrow fits the content width whole (caps, +12 %)",
    eyebrows.every((e) => trackedWidthCm(e, consoleCap, Typography.eyebrowTracking) <= consoleInner),
    eyebrows.map((e) => `${e} ${trackedWidthCm(e, consoleCap, Typography.eyebrowTracking).toFixed(1)}`).join(" | "))
  const aiTitle = "A VERY LONG AI SHOW TITLE ABOUT A WEDDING"
  const fitTitle = fitLabel(aiTitle, consoleInner, (x) => trackedWidthCm(`${x} · 3 OF 5`, consoleCap, Typography.eyebrowTracking))
  check("eyebrow: a long AI show title is cut with … and the row still fits",
    fitTitle.endsWith("…") && trackedWidthCm(Copy.eyebrow(fitTitle, "3 OF 5"), consoleCap, Typography.eyebrowTracking) <= consoleInner, fitTitle)
  check("eyebrow tracking: +12 % of the em is 0.12 / 1.302 of letterSpacing", Math.abs(Typography.eyebrowTracking / 1.302 - 0.0922) < 1e-3)
  check("motion: panels 220 ms, 0.96 -> 1; lists 30 ms apart; hover lift 0.3 cm",
    Motion.uiFadeMs === 220 && Motion.uiScaleFrom === 0.96 && Motion.uiStaggerMs === 30 && Motion.hoverLiftCm === 0.3)

  // Status row: "Logo · <name> · N drones" on the 21.6 cm row, never shrunk; the name gives way.
  check("status: peaks fits whole at 300 drones",
    fitLogoName("peaks.svg", (n) => Copy.logoStatus(n, 300), consoleInner, consoleCap) === "peaks" &&
      labelWidthCm(Copy.logoStatus("peaks", 300), consoleCap) <= consoleInner, labelWidthCm(Copy.logoStatus("peaks", 300), consoleCap).toFixed(2))
  const longName = fitLogoName("a-very-long-client-name.svg", (n) => Copy.logoStatus(n, 300), consoleInner, consoleCap)
  check("status: a long name is cut with … so the row fits at the label size",
    longName.endsWith("…") && labelWidthCm(Copy.logoStatus(longName, 300), consoleCap) <= consoleInner, longName)
  check("status: names lose folders, .svg and control characters", logoBaseName("a/b/Ring.SVG") === "Ring" && logoBaseName("x\u0007y.svg") === "xy" &&
    logoBaseName(".svg") === "logo")
  check("status: a name always keeps a character", fitLogoName("WWWWWWWWWW.svg", (n) => `${"W".repeat(40)}${n}`, 1, consoleCap) === "W…")
  const tileNameW = tileW - 0.8
  check("tile: peaks and badge fit the 9.25 cm name line under the preview whole",
    fitLogoName("peaks.svg", (n) => n, tileNameW, cardCap) === "peaks" && fitLogoName("badge.svg", (n) => n, tileNameW, cardCap) === "badge")
  check("label widths: the table is an upper bound of the measured font (Logo · summit · 106 drones = 20.12 cm at 96.3 cm)",
    Math.abs(labelWidthCm("Logo · summit · 106 drones", consoleCap) - 20.12) < 0.05, labelWidthCm("Logo · summit · 106 drones", consoleCap).toFixed(3))

  // ShowSpec: logoId kept for a logo picked on the Lens, dropped from the AI, ignored elsewhere.
  const one = (scene: Record<string, unknown>) => ({version: SHOW_SPEC_VERSION, title: "T", droneCount: 300,
    scenes: [{color: "gold", sizeM: 60, holdS: 5, transitionS: 8, ...scene}]})
  const kept = validateShowSpec(one({shape: "logo", logoId: "peaks.svg"}))
  check("logoId: kept on a logo scene, no change logged", kept.spec.scenes[0].logoId === "peaks.svg" && kept.changes.length === 0, kept.changes.join("; "))
  const ai = validateShowSpec(one({shape: "logo", logoId: "peaks.svg"}), {fromAi: true})
  check("logoId: dropped from an AI spec, logged", ai.spec.scenes[0].logoId === undefined && ai.changes.some((c) => c.includes("logoId: dropped")))
  const ring = validateShowSpec(one({shape: "ring", logoId: "peaks.svg"}))
  check("logoId: ignored on another shape, logged", ring.spec.scenes[0].logoId === undefined && ring.changes.some((c) => c.includes("ignored")))
  const bad = [42, "", "x".repeat(LOGO_ID_MAX_CHARS + 1)].map((v) => validateShowSpec(one({shape: "logo", logoId: v})))
  check("logoId: not a short string -> dropped, the mark", bad.every((r) => r.spec.scenes[0].logoId === undefined && r.changes.length === 1))
  check("logoId: control characters stripped", validateShowSpec(one({shape: "logo", logoId: "pe\u0000aks.svg"})).spec.scenes[0].logoId === "peaks.svg")

  // Compile: a loaded logo draws it; an unknown id draws the mark and says so.
  registerLogo("peaks.svg", pl)
  const withPeaks = compileShow(one({shape: "logo", logoId: "peaks.svg"}))
  const withMark = compileShow(one({shape: "logo"}))
  const unknown = compileShow(one({shape: "logo", logoId: "missing.svg"}))
  const expected = buildFormation({shape: "logo", logoId: "peaks.svg", sizeM: 60, spacingM: withPeaks.scenes[0].spacingM, minSeparationM: 1.5,
    maxPoints: 300, seed: withPeaks.seed}).points.length
  check("compile: the scene draws the client logo (its own drone count)",
    withPeaks.scenes[0].activeCount !== withMark.scenes[0].activeCount && withPeaks.scenes[0].spec.logoId === "peaks.svg",
    `${withPeaks.scenes[0].activeCount} vs mark ${withMark.scenes[0].activeCount}, formation ${expected}`)
  check("compile: an id that is not loaded draws the mark, logged once",
    unknown.scenes[0].activeCount === withMark.scenes[0].activeCount && unknown.log.filter((l) => l.includes('logo "missing.svg" is not loaded')).length === 1,
    unknown.log.join("; "))
  check("compile: a logo show is deterministic", sameShow(withPeaks, compileShow(one({shape: "logo", logoId: "peaks.svg"}))))
  check("compile: staged = sync for a logo show", sameShow(drainSteps(compileShowSteps(one({shape: "logo", logoId: "peaks.svg"}))), withPeaks))

  // applyLogo: replace the show's logo scene, or append one before landing.
  const op = applyLogo(OPENING, "peaks.svg")
  check("applyLogo: Opening's logo scene (4) is replaced, its color, size and timing kept",
    op.how === "replaced" && op.sceneIndex === 3 && op.spec.scenes.length === 4 && op.spec.scenes[3].logoId === "peaks.svg" &&
      op.spec.scenes[3].color === OPENING.scenes[3].color && op.spec.scenes[3].sizeM === OPENING.scenes[3].sizeM &&
      op.spec.scenes[3].holdS === OPENING.scenes[3].holdS && op.spec.scenes[3].transitionS === OPENING.scenes[3].transitionS, op.change)
  check("applyLogo: the input is not changed", OPENING.scenes[3].logoId === undefined && JSON.stringify(op.spec.scenes.slice(0, 3)) === JSON.stringify(OPENING.scenes.slice(0, 3)))
  const ce = applyLogo(CELEBRATION, "peaks.svg")
  check("applyLogo: Celebration (no logo scene) gets one before landing",
    ce.how === "appended" && ce.sceneIndex === 3 && ce.spec.scenes.length === 4 && ce.spec.scenes[3].shape === "logo" &&
      ce.spec.scenes[3].sizeM === LOGO_FINALE_SCENE.sizeM && ce.spec.scenes[3].color === LOGO_FINALE_SCENE.color, ce.change)
  const again = applyLogo(ce.spec, "mark.svg")
  check("applyLogo: a second logo replaces the first (no second logo scene)", again.how === "replaced" && again.spec.scenes.length === 4 &&
    again.spec.scenes[3].logoId === "mark.svg")
  const six = {...CELEBRATION, scenes: [0, 1, 2, 3, 4, 5].map((i) => ({...CELEBRATION.scenes[i % 3], drones: undefined}))}
  const sixed = applyLogo(six, "peaks.svg")
  check("applyLogo: a 6-scene show without a logo has its last scene replaced", sixed.how === "replaced last" && sixed.spec.scenes.length === 6 &&
    sixed.spec.scenes[5].logoId === "peaks.svg" && validateShowSpec(sixed.spec).changes.length === 0, validateShowSpec(sixed.spec).changes.join("; "))
  check("applyLogo: the result passes the validator unchanged", validateShowSpec(op.spec).changes.length === 0 && validateShowSpec(ce.spec).changes.length === 0,
    validateShowSpec(ce.spec).changes.join("; "))

  // Apply to each preset and AI fixture, then compile, check and prepare fixes as usual: Fixed or Partly fixed (or safe).
  const load = (name: string): unknown => JSON.parse(readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), "utf8"))
  const bases: Array<[string, ShowSpec]> = [
    ["Opening", OPENING],
    ["Celebration", CELEBRATION],
    ["AI prompt 1", validateShowSpec(load("ai-live2-prompt1"), {fromAi: true}).spec],
    ["AI live 3 prompt 2", validateShowSpec(load("ai-live3-prompt2"), {fromAi: true}).spec],
    ["AI prompt 3", validateShowSpec(load("ai-live2-prompt3"), {fromAi: true}).spec],
  ]
  for (const [name, base] of bases) {
    const applied = applyLogo(base, "peaks.svg")
    const show = compileShow(applied.spec)
    const scene = show.scenes[applied.sceneIndex]
    const report = checkShow(show)
    check(`${name} + peaks: compiles, the logo scene draws peaks`, scene.spec.logoId === "peaks.svg" && scene.activeCount > 20 &&
      !show.log.some((l) => l.includes("is not loaded")), `${scene.activeCount}`)
    check(`${name} + peaks: staged check = full check`, JSON.stringify(drainSteps(checkShowSteps(show))) === JSON.stringify(report))
    let verdict: string
    if (report.issues.length === 0) {
      verdict = Copy.safe(report.closestPassM, report.limits.minSeparationM)
      check(`${name} + peaks: safe, every move within limits`, report.closestPassM >= 1.5, verdict)
    } else {
      const prepared = prepareFixes(show, report)
      const button = fixButtonFor(report)
      const pf = prepared.find((p) => p.key === FIX_ALL_KEY) ?? prepared[0]
      check(`${name} + peaks: every issue has a fix, one prepared fix per button`, report.issues.every((i) => i.fix !== null) && pf !== undefined)
      const card = cardAfterFix(show, report.issues[0], pf.fix)
      check(`${name} + peaks: ${button.all ? `Fix all · ${button.groups}` : "the fix"} reaches Fixed or Partly fixed`,
        card.headline === Copy.fixedHeadline || card.headline === "Partly fixed", card.headline)
      check(`${name} + peaks: the fixed show keeps the logo`, pf.fix.show.scenes[applied.sceneIndex].spec.logoId === "peaks.svg")
      verdict = `${report.issues.length} issues (${button.all ? `Fix all · ${button.groups}` : "one group"}) -> ${card.headline}` +
        (pf.fix.report.issues.length > 0 ? `, ${pf.fix.report.issues.length} left` : `, closest ${pf.fix.report.closestPassM.toFixed(2)} m`)
    }
    console.log(`  ${name} + peaks: ${applied.how} scene ${applied.sceneIndex + 1}, ${scene.activeCount} drones, ${show.duration} s; ${verdict}`)
  }
  clearRegisteredLogos()
  check("registry: cleared for the tests after this one", registeredLogo("peaks.svg") === null)
}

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
