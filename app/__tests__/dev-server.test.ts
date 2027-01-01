import { execFile } from "node:child_process"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { promisify } from "node:util"
import { expect, it, onTestFinished } from "vitest"

// Prints the page the dev server sends. Its cache is its own, because Vite replaces the one that a running dev server uses.
const printConnectPage = `
  import { createRequestHandler } from "react-router"
  import { createServer } from "vite"
  const server = await createServer({
    cacheDir: process.argv[1],
    logLevel: "error",
    optimizeDeps: { noDiscovery: true },
    server: { middlewareMode: true, ws: false, watch: null },
  })
  try {
    const build = await server.ssrLoadModule("virtual:react-router/server-build")
    const response = await createRequestHandler(build, "development")(new Request("http://localhost/connect"))
    process.stdout.write(await response.text())
  } finally {
    await server.close()
  }
`

// The dev server once loaded two copies of Emotion. The styles it sent missed
// the site's theme, so React found other class names in the browser and logged
// a hydration mismatch on every page. This runs in a Node process of its own:
// in Vitest's, Node and Vite pick the same copy, and the fault does not show.
it("styles the connect page on the dev server with the site's theme", async () => {
  const cacheDir = await mkdtemp(join(tmpdir(), "dev-server-test-"))
  onTestFinished(() => rm(cacheDir, { recursive: true, force: true }))

  const { stdout: html } = await promisify(execFile)(process.execPath, ["--input-type=module", "--eval", printConnectPage, cacheDir], {
    env: { ...process.env, NODE_ENV: "development" },
    maxBuffer: 10 * 1024 * 1024,
    // Shorter than the limit of the test, which would leave this process running.
    timeout: 90_000,
    killSignal: "SIGKILL",
  })

  const heading = html.match(/<style data-emotion="css [^"]*JoyTypography-root">([^<]*)/)?.[1]
  expect(heading).toContain("var(--joy-fontFamily-display, Lato-Bold, sans-serif)")
}, 100_000)
