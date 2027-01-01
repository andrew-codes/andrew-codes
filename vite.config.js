import { reactRouter } from "@react-router/dev/vite"
import { defineConfig } from "vite"

export default defineConfig({
  publicDir: "app/public",
  server: {
    hmr: {
      overlay: false,
    },
  },
  plugins: [
    reactRouter(),
  ],
  ssr: {
    noExternal: [
      "@mui/*", // fix material-ui ES modules imported error.
      // In development, Vite and Node each pick a different build of Emotion. With two of them, the server's styles miss the theme and its class names differ from the browser's.
      "@emotion/*",
      "posthog-js",
    ],
  },
  optimizeDeps: {
    include: ["@mui/*"],
  },
})
