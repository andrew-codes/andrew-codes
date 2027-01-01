import { renderToStaticMarkup } from "react-dom/server"
import { MemoryRouter, Route, Routes } from "react-router"
import { describe, expect, it, vi } from "vitest"
import { profile } from "../../data/profile"
import { renderHomeMarkdown } from "../../libs/agent/markdown-twins"
import { getSiteGraph } from "../../libs/agent/site-graph.server"
import HomeRoute, { loader } from "../_index"

vi.mock("react-router", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react-router")>()
  return {
    ...actual,
    useLoaderData: () => ({
      featured: [],
      posts: [
        {
          code: "",
          slug: "my-post",
          frontmatter: { title: "My Post", description: "A description", category: "engineering", date: "2024-01-01" },
        },
      ],
    }),
  }
})

// Four featured posts, read from disk in an order that is not the site's: "c" and "d" share a date, on the edge of the latest three.
vi.mock("../../libs/mdx.server", () => {
  const items = ["d", "a", "c", "b"].map((slug) => ({ slug, frontmatter: { title: slug, category: "engineering", featured: true, date: { a: "2026-03-01", b: "2026-02-01", c: "2026-01-01", d: "2026-01-01" }[slug] } }))
  return { getMdxListItems: async () => items, getMdxPostSources: async () => items.map((listItem) => ({ slug: listItem.slug, listItem })) }
})

const renderPage = () =>
  renderToStaticMarkup(
    <MemoryRouter initialEntries={["/"]}>
      <Routes>
        <Route path="/" element={<HomeRoute />} />
      </Routes>
    </MemoryRouter>,
  )

describe("home route", () => {
  it("renders without throwing, including the header and latest posts", () => {
    const html = renderPage()

    expect(html).toContain("Andrew Smith")
    expect(html).toContain("Latest Posts")
    expect(html).toContain("My Post")
  })

  // Source: the ask for a Featured Posts section. With no post to list there is none.
  it("has no Featured Posts section when no post is eligible", () => {
    expect(renderPage()).not.toContain("Featured Posts")
  })

  // Source: the ask that home's markdown version lists the posts the section picks from.
  it("splits posts where its markdown version does when dates tie", async () => {
    const { posts, featured } = await loader({ request: new Request("https://andrew.codes/") } as Parameters<typeof loader>[0])
    const [, latest, eligible] = renderHomeMarkdown(await getSiteGraph()).split(/## (?:Latest|Featured) posts/)
    const slugs = (markdown: string) => [...markdown.matchAll(/posts\/(\w+)\.md/g)].map(([, slug]) => slug)

    expect(posts.map((post) => post.slug)).toEqual(slugs(latest))
    expect(featured.map((post) => post.slug)).toEqual(slugs(eligible))
    expect(slugs(eligible)).toEqual(["d"])
  })

  // Source: the ask to take the profile picture off the top of the home page,
  // because it takes up too much height.
  it("does not show the profile picture in its header", () => {
    const [header] = renderPage().match(/<header.*?<\/header>/s)!

    expect(header).not.toContain(profile.image)
  })
})
