// The two AI shows from P4 live test 2 (Dec 3, 2026), as test fixtures. Dev only.
//
// Rebuilt from the `ai-live` log lines of that run (title, shapes, text,
// colors, sizes, holds and transitions; the scene notes were not logged and
// do not affect the compile). They reproduce the logged verdicts exactly:
// prompt 1 compiles to 75 s with speed issues 6.58 and 5.17 m/s; prompt 3 to
// 80 s with speed 6.18, 22.94, 10.86 m/s and density 1.42, 1.48, 1.48 m.
//
// The JSON copies in tools/fixtures/ are what the core tests use; a core test
// requires these objects to equal them, so the Lens and Node never drift.
// LEAF loads them through the same staged compile as a live AI show, with no
// network call.

export const AI_LIVE2_PROMPT1 = {
  version: "skycue.show.v1",
  title: "Calm Wedding Opening",
  droneCount: 300,
  scenes: [
    {shape: "ring", color: "gold", sizeM: 30, holdS: 5, transitionS: 6},
    {shape: "heart", color: "rose", sizeM: 40, holdS: 6, transitionS: 6},
    {shape: "text", text: "LOVE", color: "warm", sizeM: 50, holdS: 8, transitionS: 5},
  ],
}

export const AI_LIVE2_PROMPT3 = {
  version: "skycue.show.v1",
  title: "New Year 2027",
  droneCount: 300,
  scenes: [
    {shape: "text", text: "3", color: "gold", sizeM: 30, holdS: 3, transitionS: 4},
    {shape: "text", text: "2", color: "gold", sizeM: 30, holdS: 3, transitionS: 4},
    {shape: "text", text: "1", color: "gold", sizeM: 30, holdS: 3, transitionS: 4},
    {shape: "starburst", color: "white", sizeM: 60, holdS: 4, transitionS: 3},
    {shape: "text", text: "2027", color: "sky", sizeM: 50, holdS: 6, transitionS: 5},
  ],
}

/** By sample prompt number (spec section 8). */
export const AI_FIXTURES: Record<string, unknown> = {
  "1": AI_LIVE2_PROMPT1,
  "3": AI_LIVE2_PROMPT3,
}
