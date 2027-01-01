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
  it("run on a local daemon, with no network and no log, a read-only disk and no added rights", () => {
    const folder = mkdtempSync(join(tmpdir(), "docker-"))
    withDocker("missing-image")
    vi.stubEnv("FAKE_DOCKER_LOG", join(folder, "log"))

    expect("texts" in readInContainer(clean)).toBe(true)
    const calls = readFileSync(join(folder, "log"), "utf8").split("\n")
    rmSync(folder, { recursive: true })

    // Every command after the one that asks for the daemon names it.
    const pinned = "--host unix:///var/run/docker.sock "
    expect(calls.filter(Boolean).slice(1).every((call) => call.startsWith(pinned))).toBe(true)
    // A missing image is built, then run.
    expect(calls.some((call) => call.startsWith(`${pinned}build --quiet --tag resume-readers:`))).toBe(true)
    const run = calls.find((call) => call.startsWith(`${pinned}run `))
    for (const limit of ["--network none", "--log-driver none", "--read-only", "--cap-drop ALL", "--security-opt no-new-privileges"]) expect(run).toContain(limit)
  })

  it.each(["tcp://192.0.2.1:2375", "ssh://user@example.invalid"])("send nothing to a daemon at %s", (host) => {
    const folder = mkdtempSync(join(tmpdir(), "docker-"))
    withDocker("")
    vi.stubEnv("FAKE_DOCKER_LOG", join(folder, "log"))
    vi.stubEnv("FAKE_DOCKER_HOST", host)

    expect(readInContainer(clean)).toEqual({ failure: "Docker is not set to a local socket, so the PDF was not sent to it" })
    expect(readFileSync(join(folder, "log"), "utf8").trim().split("\n")).toEqual(["context inspect --format {{.Endpoints.docker.Host}}"])
    rmSync(folder, { recursive: true })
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

    expect(findings).toEqual([`readers: ${failure}. Fix: start Docker on this computer, then run the check again.`])
  })

  it("refuse the PDF when Docker is not installed", () => {
    vi.stubEnv("PATH", "")

    expect(readInContainer(clean)).toEqual({ failure: "Docker is not available, so four of the five readers did not run" })
  })

  it("refuse the PDF when they do not finish in time", () => {
    withDocker("hang")

    expect(readInContainer(clean, 2000)).toEqual({ failure: "the other four readers did not finish in time" })
  })

  it("refuse a PDF with a font that Poppler does not find inside the file", async () => {
    const readings = recorded("clean")(clean)
    if ("failure" in readings) throw new Error("no recorded reading")
    const { findings } = await checkResumePdf(clean, facts, () => ({ ...readings, fonts: [{ embedded: false, unicode: true }] }))

    expect(findings.map((finding) => finding.split(". Fix: ")[0])).toEqual(["fonts: 1 font(s) are not inside the file"])
  })

  it("refuse a PDF with a font that has no Unicode map", async () => {
    const readings = recorded("clean")(clean)
    if ("failure" in readings) throw new Error("no recorded reading")
    const { findings } = await checkResumePdf(clean, facts, () => ({ ...readings, fonts: [{ embedded: true, unicode: false }] }))

    expect(findings.map((finding) => finding.split(". Fix: ")[0])).toEqual(["fonts: 1 font(s) have no Unicode map, so their text can be read wrongly"])
  })
})
