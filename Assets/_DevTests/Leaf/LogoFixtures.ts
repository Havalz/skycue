// Test logos for the LEAF scenario "logos" (L1, dev only).
//
// Exact copies of docs/prototype/logos/peaks.svg and badge.svg, so the
// scenario runs with a mocked library and no network. A core test
// (tools/core-tests.ts, "Logos") keeps them equal to the files.

/** An original client-style mark: two peaks, a sun disc and a base line. */
export const LOGO_PEAKS_SVG = "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<!-- SKYCUE test logo \"peaks\" (L1): an original client-style mark, made for testing only.\n     Two peaks, a sun disc and a base line, single strokes, no letters, no brand. -->\n<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"400\" height=\"280\" viewBox=\"0 10 200 140\" fill=\"none\" stroke=\"#FFC24D\" stroke-width=\"3\" stroke-linecap=\"round\" stroke-linejoin=\"round\">\n  <path d=\"M10 120 L70 40 L100 80 L125 55 L190 120\"/>\n  <path d=\"M145 20 C153.28 20 160 26.72 160 35 S153.28 50 145 50 C136.72 50 130 43.28 130 35 s6.72 -15 15 -15 Z\"/>\n  <path d=\"M10 134 h180\"/>\n</svg>\n"

/** Deliberately invalid: its ring is drawn with a transform ("Logo rejected · has a transform"). */
export const LOGO_BADGE_SVG = "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<!-- SKYCUE test logo \"badge\" (L1): deliberately invalid, made for testing only.\n     A ring and a check mark drawn with a transform, which the Lens rejects (\"has a transform\"). -->\n<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"200\" height=\"200\" viewBox=\"0 0 100 100\" fill=\"none\" stroke=\"#FFC24D\" stroke-width=\"3\">\n  <path transform=\"rotate(10 50 50)\" d=\"M50 10 C72.1 10 90 27.9 90 50 C90 72.1 72.1 90 50 90 C27.9 90 10 72.1 10 50 C10 27.9 27.9 10 50 10 Z\"/>\n  <path d=\"M32 52 L45 65 L70 38\"/>\n</svg>\n"

/** The mocked bucket listing, as LogoLibrary.devMock serves it (the library sorts newest first). */
export const LOGO_FIXTURE_FILES: ReadonlyArray<{name: string; createdAt: string; text: string}> = [
  {name: "badge.svg", createdAt: "2026-12-04T17:00:00.000Z", text: LOGO_BADGE_SVG},
  {name: "peaks.svg", createdAt: "2026-12-04T17:30:00.000Z", text: LOGO_PEAKS_SVG},
]
