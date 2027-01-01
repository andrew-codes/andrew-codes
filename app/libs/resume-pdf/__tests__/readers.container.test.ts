// The readers' own container has to keep reading the clean test PDF as it was
// recorded, which is what the other tests assume. Needs Docker, so it runs in
// the Resume PDF check job, or with RESUME_READERS=1.
import { createHash } from "node:crypto"
import { readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"
import { readInContainer } from "../readers"
import { recorded } from "./recorded"

describe.runIf(process.env.RESUME_READERS)("the readers' container", () => {
  it("reads the clean test PDF exactly as recorded", { timeout: 15 * 60_000 }, () => {
    const bytes = new Uint8Array(readFileSync(new URL("./fixtures/clean.pdf", import.meta.url)))
    const { sha256, ...expected } = recorded("clean")(bytes) as unknown as { sha256: string }

    // The recording is of this file, not of one it has since replaced.
    expect(sha256).toBe(createHash("sha256").update(bytes).digest("hex"))
    expect(readInContainer(bytes)).toEqual(expected)
  })
})
