// Records what the other readers give for the test PDFs of the resume check,
// which the unit tests use in place of Docker. Run it after remaking a PDF:
//   node scripts/record-resume-readings.ts
// The test PDFs carry a made-up phone number and email. Never point this at the
// real resume.

import { createHash } from "node:crypto"
import { readdirSync, readFileSync, writeFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { readInContainer } from "../app/libs/resume-pdf/readers.ts"

const folder = fileURLToPath(new URL("../app/libs/resume-pdf/__tests__/fixtures", import.meta.url))
const recorded: Record<string, unknown> = {}

for (const file of readdirSync(folder)
  .filter((name) => name.endsWith(".pdf"))
  .sort()) {
  // The check stops before the readers at a PDF that needs a password or, as a
  // scan does, has a page without text.
  if (file === "password.pdf" || file === "scan.pdf") continue
  const bytes = readFileSync(`${folder}/${file}`)
  const readings = readInContainer(bytes)
  if ("failure" in readings) throw new Error(`${file}: ${readings.failure}`)
  recorded[file.replace(/\.pdf$/, "")] = { sha256: createHash("sha256").update(bytes).digest("hex"), ...readings }
}

writeFileSync(`${folder}/readings.json`, `${JSON.stringify(recorded, null, 1)}\n`)
