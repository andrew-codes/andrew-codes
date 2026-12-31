import { getPostMarkdown } from "../libs/agent/post-markdown.server"
import { buildSearchFile } from "../libs/agent/search-file.server"
import { getSiteGraph } from "../libs/agent/site-graph.server"

const loader = async () => Response.json(await buildSearchFile(await getSiteGraph(), getPostMarkdown))

export { loader }
