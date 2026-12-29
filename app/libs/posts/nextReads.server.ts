import type { MdxListItem } from "../../types"
import { getSiteGraph } from "../agent/site-graph.server"
import { getMdxListItems } from "../mdx.server"

// The posts a post's page recommends, in order, as the post cards draw them.
const getNextReads = async (slug: string): Promise<MdxListItem[]> => {
  const [graph, items] = await Promise.all([getSiteGraph(), getMdxListItems()])
  const picks = graph.posts.find((post) => post.slug === slug)?.nextReads ?? []

  return picks.flatMap((pick) => items.filter((item) => item.slug === pick))
}

export { getNextReads }
