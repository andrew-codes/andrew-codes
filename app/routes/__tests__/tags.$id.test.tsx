import { renderToStaticMarkup } from "react-dom/server"
import { createStaticHandler, createStaticRouter, StaticRouterProvider } from "react-router"
import { describe, expect, it, vi } from "vitest"
import type { MdxListItem } from "../../types"
import TagsRoute, { loader } from "../tags.$id"

const listItems = vi.hoisted(() => ({ current: [] as MdxListItem[] }))

vi.mock("../../libs/mdx.server", () => ({ getMdxListItems: async () => listItems.current }))

// Runs the route's own loader, so the page shows what the loader returned.
const renderTopicPage = async (id: string) => {
  const handler = createStaticHandler([{ path: "/tags/:id", loader, Component: TagsRoute }])
  const context = await handler.query(new Request(`http://localhost/tags/${id}`))
  if (context instanceof Response) throw context

  return renderToStaticMarkup(<StaticRouterProvider router={createStaticRouter(handler.dataRoutes, context)} context={context} hydrate={false} />)
}

const devtoolsPosts: MdxListItem[] = [
  {
    slug: "devtools-declared",
    frontmatter: { title: "My Developer Workbench, Declared", category: "engineering", date: "2026-08-10", featured: true, tags: ["devtools", "automation", "nix", "zsh", "ansible"] },
  },
  {
    slug: "devtools-revisited",
    frontmatter: { title: "My Developer Workbench, Revisited", category: "engineering", date: "2026-04-22", tags: ["devtools", "automation", "ansible"] },
  },
]

describe("tags route", () => {
  it("renders without throwing, listing the posts for that tag", async () => {
    listItems.current = devtoolsPosts

    const html = await renderTopicPage("devtools")

    expect(html).toContain("My Developer Workbench, Declared")
    expect(html).toContain("My Developer Workbench, Revisited")
  })

  // Bug: every topic page headed its list "Featured", including posts without the featured flag.
  it("heads the list with the topic's name, whether or not its posts are featured", async () => {
    listItems.current = devtoolsPosts

    const html = await renderTopicPage("devtools")
    const headings = [...html.matchAll(/<h2[^>]*>(.*?)<\/h2>/g)].map((match) => match[1])

    expect(headings).toEqual(["Posts tagged Developer tools"])
  })
})

describe("tags route loader", () => {
  const post = (slug: string, date: string, tags: string[]): MdxListItem => ({ slug, frontmatter: { title: slug, category: "engineering", date, tags } })
  const load = (id: string) => loader({ request: new Request("http://localhost/tags/x"), params: { id }, context: {} } as unknown as Parameters<typeof loader>[0])

  it("lists the posts of a topic, whichever tag spelling they use, newest first", async () => {
    listItems.current = [post("agents-post", "2026-01-01", ["agents"]), post("ai-post", "2026-06-01", ["ai"]), post("other", "2026-03-01", ["nix"])]

    const { posts, topic } = await load("ai")

    expect(posts.map((candidate) => candidate.slug)).toEqual(["ai-post", "agents-post"])
    expect(topic).toEqual({ slug: "ai", label: "AI" })
  })

  it("serves a topic derived from a tag that is not in the curated list", async () => {
    listItems.current = [post("one", "2026-01-01", ["Brand New Tag"])]

    const { posts, topic } = await load("brand-new-tag")

    expect(posts.map((candidate) => candidate.slug)).toEqual(["one"])
    expect(topic).toEqual({ slug: "brand-new-tag", label: "Brand New Tag" })
  })

  it("has no posts for an unknown topic, without failing", async () => {
    listItems.current = [post("one", "2026-01-01", ["nix"])]

    expect(await load("nope")).toEqual({ topic: { slug: "nope", label: "nope" }, posts: [] })
  })
})
