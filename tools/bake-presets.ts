// Bakes the presets into Assets/_Prototype/Scripts/Core/PresetsBaked.ts
// (spec v1, section 5). Run from the repo root:
//
//   npx tsx tools/bake-presets.ts
//
// First it regenerates Core/LogoMark.ts from Assets/_Prototype/Logo/skycue-mark.svg
// (P6), so a swapped mark is baked in the same run. Then it runs the same Core
// code the Lens would run (compile, round to 1 mm, safety check, prepared
// fixes) and writes the result with a hash of its inputs.

import {readFileSync, writeFileSync} from "node:fs"
import {LOGO_TS_FILE, readLogoMark, renderLogoMarkFile} from "./logo-common"

const logo = readLogoMark()
const logoText = renderLogoMarkFile(logo)
let previous = ""
try {
  previous = readFileSync(LOGO_TS_FILE, "utf8")
} catch {
  previous = ""
}
if (previous !== logoText) {
  writeFileSync(LOGO_TS_FILE, logoText)
}
console.log(`Logo: ${logo.paths.length} path element(s) from ${logo.source} -> ${LOGO_TS_FILE}${previous === logoText ? " (unchanged)" : ""}`)

async function main(): Promise<void> {
  // Imported after LogoMark.ts is written: the bake's Core modules read it at load time.
  const {BAKED_FILE, BAKED_SIZE_LIMIT_BYTES, bakeAll, renderBakedFile} = await import("./bake-common")

  const t0 = performance.now()
  const data = bakeAll()
  const text = renderBakedFile(data)
  writeFileSync(BAKED_FILE, text)
  const kb = Buffer.byteLength(text) / 1024
  console.log(`Baked ${data.entries.map((e) => e.id).join(", ")} in ${(performance.now() - t0).toFixed(0)} ms -> ${BAKED_FILE}`)
  console.log(`Size ${kb.toFixed(1)} KB (limit ${BAKED_SIZE_LIMIT_BYTES / 1024} KB), hash ${data.hash.slice(0, 16)}...`)
  if (Buffer.byteLength(text) > BAKED_SIZE_LIMIT_BYTES) {
    console.log("ERROR: the baked file is over the size limit")
    process.exit(1)
  }
}

void main()
