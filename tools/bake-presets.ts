// Bakes the presets into Assets/_Prototype/Scripts/Core/PresetsBaked.ts
// (spec v1, section 5). Run from the repo root:
//
//   npx tsx tools/bake-presets.ts
//
// Runs the same Core code the Lens would run (compile, round to 1 mm, safety
// check, prepared fixes) and writes the result with a hash of its inputs.

import {writeFileSync} from "node:fs"
import {BAKED_FILE, BAKED_SIZE_LIMIT_BYTES, bakeAll, renderBakedFile} from "./bake-common"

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
