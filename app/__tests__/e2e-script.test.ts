import { spawnSync } from "node:child_process"
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { delimiter, join } from "node:path"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const script = join(__dirname, "../../scripts/e2e.sh")

// Stands in for yarn: like the real one, it runs the server in a child process
// and does not pass a kill on to it.
const fakeYarn = `#!/bin/sh
case "$1" in
  e2e:serve)
    node -e '
      require("fs").writeFileSync(process.env.SERVER_PID_FILE, String(process.pid))
      require("http").createServer((_, res) => res.end("ok")).listen(process.env.PORT)
    '
    exit $?
    ;;
  cy:run) exit "$TESTS_EXIT_CODE" ;;
esac
`

const isRunning = (pid: number) => {
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

describe("scripts/e2e.sh", () => {
  let dir: string
  let pidFile: string

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "e2e-script-"))
    pidFile = join(dir, "server.pid")
    writeFileSync(join(dir, "yarn"), fakeYarn, { mode: 0o755 })
  })

  afterEach(() => {
    const pid = Number(readFileSync(pidFile, "utf8"))
    if (isRunning(pid)) process.kill(pid)
    rmSync(dir, { recursive: true })
  })

  it.each([
    ["pass", 0],
    ["fail", 7],
  ])(
    "stops its server and keeps the result when the tests %s",
    async (_, exitCode) => {
      const { status } = spawnSync("bash", [script], {
        stdio: "ignore",
        env: {
          ...process.env,
          PATH: `${dir}${delimiter}${process.env.PATH}`,
          SERVER_PID_FILE: pidFile,
          TESTS_EXIT_CODE: String(exitCode),
        },
      })

      expect(status).toBe(exitCode)
      const pid = Number(readFileSync(pidFile, "utf8"))
      await vi.waitFor(() => expect(isRunning(pid)).toBe(false), { timeout: 5_000 })
    },
    30_000,
  )
})
