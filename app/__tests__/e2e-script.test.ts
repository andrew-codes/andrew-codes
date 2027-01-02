import { spawnSync } from "node:child_process"
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { delimiter, join } from "node:path"
import { afterEach, beforeEach, describe, expect, it } from "vitest"

const script = join(__dirname, "../../scripts/e2e.sh")

// Stands in for the yarn launcher: like the real one, it runs the server in a
// child process, and a kill of the launcher stops there. The server takes a
// moment to stop, so a script that does not wait for it returns too early.
const fakeYarn = `#!/bin/sh
case "$1" in
  e2e:serve)
    node -e '
      require("fs").writeFileSync(process.env.SERVER_PID_FILE, String(process.pid))
      require("http").createServer((_, res) => res.end("ok")).listen(process.env.PORT)
      process.on("SIGTERM", () => setTimeout(() => process.exit(), 300))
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

  // 0 when no server wrote its number. process.kill(0) would stop the test
  // runner's own process group.
  const serverPid = () => (existsSync(pidFile) && Number(readFileSync(pidFile, "utf8"))) || 0

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "e2e-script-"))
    pidFile = join(dir, "server.pid")
    writeFileSync(join(dir, "yarn"), fakeYarn, { mode: 0o755 })
  })

  afterEach(() => {
    const pid = serverPid()
    if (pid > 0 && isRunning(pid)) process.kill(pid)
    rmSync(dir, { recursive: true })
  })

  it.each([
    ["pass", 0],
    ["fail", 7],
  ])(
    "stops its server and keeps the result when the tests %s",
    (_, exitCode) => {
      const { status } = spawnSync("bash", [script], {
        stdio: "ignore",
        timeout: 20_000,
        env: {
          ...process.env,
          PATH: `${dir}${delimiter}${process.env.PATH}`,
          SERVER_PID_FILE: pidFile,
          TESTS_EXIT_CODE: String(exitCode),
        },
      })

      expect(status).toBe(exitCode)
      expect(serverPid()).toBeGreaterThan(0)
      expect(isRunning(serverPid())).toBe(false)
    },
    30_000,
  )
})
