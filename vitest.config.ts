import react from "@vitejs/plugin-react"
import { defineConfig } from "vitest/config"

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
  },
})
