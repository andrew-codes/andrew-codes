import { resolve } from "node:path"
import react from "@vitejs/plugin-react"
import { defineConfig } from "vitest/config"
import { BaseSequencer, type TestSpecification } from "vitest/node"

// The test files that take the longest. CI starts them first, so that its run does
// not end with waiting for one of them. It keeps no times of earlier runs, and
// Vitest then goes by the size of a file, which is small for two of these.
const SLOWEST = ["wallet-signal", "wallet-signal-rules-with-repeats", "wallet-signal-rules-1-to-4"].map((name) => resolve(import.meta.dirname, `worker/src/__tests__/${name}.test.ts`))
class SlowestFirst extends BaseSequencer {
  async sort(files: TestSpecification[]) {
    const sorted = await super.sort(files)
    const isSlow = ({ moduleId }: TestSpecification) => SLOWEST.includes(moduleId)
    return [...sorted.filter(isSlow), ...sorted.filter((file) => !isSlow(file))]
  }
}

// Deliberately separate from vite.config.js: that config's `reactRouter()`
// plugin expects to run inside the React Router dev/build pipeline (virtual
// route modules, etc.), which isn't relevant for unit tests that import
// components directly.
export default defineConfig({
  // vitest bundles its own vite; @vitejs/plugin-react resolves the root vite, so their Plugin types differ.
  plugins: [react() as never],
  test: {
    environment: "node",
    include: ["app/**/*.test.{ts,tsx}", "worker/**/*.test.ts"],
    // A limit is here to stop a test that hangs. Vitest's own limits, 5 seconds
    // for a test and 10 for a hook, also fail sound tests on a busy computer.
    testTimeout: 120_000,
    hookTimeout: 120_000,
    // Elsewhere Vitest knows the last run, and starts with what failed then.
    sequence: process.env.CI ? { sequencer: SlowestFirst } : {},
  },
})
