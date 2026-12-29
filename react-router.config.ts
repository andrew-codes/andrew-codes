import type { Config } from "@react-router/dev/config"
import { join } from "node:path"
import { writeContactCard } from "./app/libs/contact-card/write-contact-card.server"
import { getPrerenderPaths, getSiteGraph } from "./app/libs/agent/site-graph.server"

export default {
  ssr: false,
  prerender: async () => getPrerenderPaths(await getSiteGraph()),
  // Not a resource route: prerendering one also writes its body to a .data
  // file, which would put the contact's email in a second place.
  buildEnd: async ({ reactRouterConfig }) => {
    await writeContactCard(join(reactRouterConfig.buildDirectory, "client"))
  },
} satisfies Config
