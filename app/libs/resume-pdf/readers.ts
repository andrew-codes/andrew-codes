// Runs scripts/resume-readers, the four readers that are not pdf.js, in a
// container with no network. The PDF goes in on standard input and stays on
// this computer. Neither what the container prints on failure nor Docker's own
// errors are passed on, because both can quote the PDF.

import { spawnSync } from "node:child_process"
import { createHash, randomUUID } from "node:crypto"
import { readdirSync, readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"

type OtherReadings = { texts: Record<string, string>; fonts: { embedded: boolean; unicode: boolean }[] }
type ReadOthers = (bytes: Uint8Array) => OtherReadings | { failure: string }

const READERS = ["Poppler, file order", "Poppler, reading order", "pdfminer.six", "pypdf"]
const FOLDER = fileURLToPath(new URL("../../../scripts/resume-readers", import.meta.url))
const BUILD_MS = 10 * 60_000
const RUN_MS = 60_000

// The image is named by what is in its folder, so a change to it builds anew.
const imageName = () => {
  const hash = createHash("sha256")
  for (const file of readdirSync(FOLDER).sort()) hash.update(`${file}\0`).update(readFileSync(`${FOLDER}/${file}`))
  return `resume-readers:${hash.digest("hex").slice(0, 16)}`
}

const docker = (args: string[], timeout: number, input?: Uint8Array) => spawnSync("docker", args, { input, timeout, encoding: "utf8", maxBuffer: 20 * 1024 * 1024, stdio: ["pipe", "pipe", "ignore"] })

const readInContainer = (bytes: Uint8Array, runMs = RUN_MS): ReturnType<ReadOthers> => {
  const image = imageName()
  if (docker(["image", "inspect", image], RUN_MS).status !== 0) {
    if (docker(["version"], RUN_MS).status !== 0) return { failure: "Docker is not available, so four of the five readers did not run" }
    if (docker(["build", "--quiet", "--tag", image, FOLDER], BUILD_MS).status !== 0) return { failure: "the image of the other four readers could not be built" }
  }

  const name = `resume-readers-${randomUUID()}`
  const limits = ["--network", "none", "--read-only", "--tmpfs", "/tmp", "--cap-drop", "ALL", "--security-opt", "no-new-privileges", "--memory", "512m", "--pids-limit", "64", "--init"]
  const run = docker(["run", "--rm", "--interactive", "--name", name, ...limits, image], runMs, bytes)
  if (run.error) {
    // Stopping the docker command does not stop the container it started.
    docker(["rm", "--force", name], RUN_MS)
    return { failure: "the other four readers did not finish in time" }
  }
  if (run.status !== 0) return { failure: "the other four readers failed" }

  try {
    const { texts, fonts } = JSON.parse(run.stdout) as OtherReadings
    if (READERS.every((reader) => texts[reader]?.trim()) && Array.isArray(fonts)) return { texts, fonts }
  } catch {
    // The parser's message would quote the output.
  }
  return { failure: "a reader returned no text" }
}

export { readInContainer }
export type { OtherReadings, ReadOthers }
