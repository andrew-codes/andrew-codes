import { execFile } from "node:child_process"
import { promisify } from "node:util"
import { expect, it } from "vitest"

// Prints the page the dev server sends. The optimizer only prepares files for a browser, and would share them with a running dev server.
const printConnectPage = `
  import { createRequestHandler } from "react-router"
  import { createServer } from "vite"
  const server = await createServer({
    logLevel: "error",
    optimizeDeps: { noDiscovery: true },
    server: { middlewareMode: true, ws: false, watch: null },
  })
  const build = await server.ssrLoadModule("virtual:react-router/server-build")
  const response = await createRequestHandler(build, "development")(new Request("http://localhost/connect"))
  process.stdout.write(await response.text())
  await server.close()
`

// The dev server once loaded two copies of Emotion. The styles it sent missed
// the site's theme, so React found other class names in the browser and logged
// a hydration mismatch on every page. This runs in a Node process of its own:
// in Vitest's, Node and Vite pick the same copy, and the fault does not show.
it("styles the connect page on the dev server with the site's theme", async () => {
  const { stdout: html } = await promisify(execFile)(process.execPath, ["--input-type=module", "--eval", printConnectPage], {
    env: { ...process.env, NODE_ENV: "development" },
    maxBuffer: 10 * 1024 * 1024,
  })

  const heading = html.match(/<style data-emotion="css [^"]*JoyTypography-root">([^<]*)/)?.[1]
  expect(heading).toContain("var(--joy-fontFamily-display, Lato-Bold, sans-serif)")
}, 60_000)
