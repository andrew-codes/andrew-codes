// From the accepted change: Docker missing or a reader failing refuses the PDF
// with one plain sentence, and nothing the container printed is passed on.
import { mkdtempSync, readFileSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { delimiter, join } from "node:path"
import { fileURLToPath } from "node:url"
import { afterEach, describe, expect, it, vi } from "vitest"
import { checkResumePdf } from "../check"
import { readInContainer } from "../readers"
import facts from "./fixtures/facts.json"
import { recorded } from "./recorded"

const clean = new Uint8Array(readFileSync(new URL("./fixtures/clean.pdf", import.meta.url)))
const fake = fileURLToPath(new URL("./fake-docker", import.meta.url))
const path = `${fake}${delimiter}${process.env.PATH}`

afterEach(() => vi.unstubAllEnvs())

const withDocker = (mode: string) => {
  vi.stubEnv("PATH", path)
  vi.stubEnv("FAKE_DOCKER", mode)
}

describe("the other readers", () => {
  it("run in a container with no network, a read-only disk and no added rights", () => {
    const folder = mkdtempSync(join(tmpdir(), "docker-"))
    withDocker("missing-image")
    vi.stubEnv("FAKE_DOCKER_LOG", join(folder, "log"))

    expect("texts" in readInContainer(clean)).toBe(true)
    const calls = readFileSync(join(folder, "log"), "utf8").split("\n")
    rmSync(folder, { recursive: true })

    // A missing image is built, then run.
    expect(calls.some((call) => call.startsWith("build --quiet --tag resume-readers:"))).toBe(true)
    const run = calls.find((call) => call.startsWith("run "))
    for (const limit of ["--network none", "--read-only", "--cap-drop ALL", "--security-opt no-new-privileges"]) expect(run).toContain(limit)
  })

  it.each([
    ["no-daemon", "Docker is not available, so four of the five readers did not run"],
    ["build", "the image of the other four readers could not be built"],
    ["crash", "the other four readers failed"],
    ["empty", "a reader returned no text"],
    ["garbled", "a reader returned no text"],
  ])("refuse the PDF when Docker fails: %s", async (mode, failure) => {
    withDocker(mode)
    const { findings } = await checkResumePdf(clean, facts)

    expect(findings).toEqual([`readers: ${failure}. Fix: start Docker, then run the check again.`])
  })

  it("refuse the PDF when Docker is not installed", () => {
    vi.stubEnv("PATH", "")

    expect(readInContainer(clean)).toEqual({ failure: "Docker is not available, so four of the five readers did not run" })
  })

  it("refuse the PDF when they do not finish in time", () => {
    withDocker("hang")

    expect(readInContainer(clean, 2000)).toEqual({ failure: "the other four readers did not finish in time" })
  })

  it("refuse a PDF with a font that has no Unicode map", async () => {
    const readings = recorded("clean")(clean)
    if ("failure" in readings) throw new Error("no recorded reading")
    const { findings } = await checkResumePdf(clean, facts, () => ({ ...readings, fonts: [{ embedded: true, unicode: false }] }))

    expect(findings.map((finding) => finding.split(". Fix: ")[0])).toEqual(["fonts: 1 font(s) have no Unicode map, so their text can be read wrongly"])
  })
})
