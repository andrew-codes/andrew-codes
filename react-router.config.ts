import type { Config } from "@react-router/dev/config"
import { join } from "node:path"
import { getPrerenderPaths, getSiteGraph } from "./app/libs/agent/site-graph.server"
import { getMdxListItems } from "./app/libs/mdx.server"

export default {
  ssr: false,
  prerender: async () => getPrerenderPaths(await getSiteGraph()),
  // Not a resource route: prerendering one also writes its body to a .data
  // file, which would put the contact's email in a second place.
  buildEnd: async ({ reactRouterConfig }) => {
    // Imported here so that the dev server and type generation do not load sharp.
    const { writeContactCard } = await import("./app/libs/contact-card/write-contact-card.server")
    await writeContactCard(join(reactRouterConfig.buildDirectory, "client"))
    const { writePostPictures } = await import("./app/libs/post-picture/write-pictures.server")
    await writePostPictures(join(reactRouterConfig.buildDirectory, "client"), await getMdxListItems())
  },
} satisfies Config
