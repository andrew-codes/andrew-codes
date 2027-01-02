import react from "@vitejs/plugin-react"
import { defineConfig } from "vitest/config"
import { BaseSequencer, type TestSpecification } from "vitest/node"

// The Wallet signal tests take the longest. They start first, so that the run
// does not end with waiting for one of them. Vitest itself goes by how long each
// file took last time, which CI does not know, or by the size of the file.
class SlowestFirst extends BaseSequencer {
  async sort(files: TestSpecification[]) {
    const sorted = await super.sort(files)
    const isSlow = ({ moduleId }: TestSpecification) => moduleId.includes("/wallet-signal")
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
    sequence: { sequencer: SlowestFirst },
  },
})
