import { describe, expect, it } from "vitest"
import type { MdxListItem } from "../../../types"
import type { MdxPostSource } from "../../mdx.server"
import { renderHomeMarkdown, renderPostMarkdown, renderPostsIndexMarkdown, renderRecommendationsMarkdown, renderTagMarkdown } from "../markdown-twins"
import { getCompany } from "../../../data/companies"
import type { Recommendation } from "../../../data/recommendations"
import { profile } from "../../../data/profile"
import { buildSiteGraph } from "../site-graph.server"

const page = (slug: string, frontmatter: Partial<MdxListItem["frontmatter"]> = {}, minutes = 2.4): MdxPostSource => ({
  slug,
  listItem: {
    slug,
    frontmatter: { title: `Title of ${slug}`, description: `About ${slug}`, category: "engineering", ...frontmatter },
    readTime: { text: "", minutes, time: minutes * 60000, words: 0 },
  },
})

const graph = buildSiteGraph([
  page("old", { date: "2023-02-03", tags: ["home assistant"] }),
  page("new", { date: "2024-09-18", tags: ["home assistant", "nix"], featured: true }),
  page("undated", { description: "" }),
])
const post = (slug: string) => graph.posts.find((candidate) => candidate.slug === slug)!

describe("renderPostMarkdown", () => {
  const markdown = renderPostMarkdown(graph, post("new"), "Body paragraph.\n\n## A section")

  it("opens with the title, description and source page", () => {
    expect(markdown.startsWith("# Title of new\n\n> About new\n\n- Source: https://andrew.codes/posts/new/\n")).toBe(true)
  })

  it("lists the metadata an agent needs to cite the post", () => {
    expect(markdown).toContain("- Author: Andrew Smith (https://andrew.codes)")
    expect(markdown).toContain("- Published: 2024-09-18")
    expect(markdown).toContain("- Category: engineering")
    expect(markdown).toContain("- Reading time: 3 min")
  })

  it("lists the post's topics by their display label", () => {
    expect(markdown).toContain("- Topics: Home Assistant, Nix\n")
  })

  it("follows the metadata with the body", () => {
    expect(markdown).toContain("- Reading time: 3 min\n\nBody paragraph.\n\n## A section\n")
  })

  // Asked for: a markdown twin ends with the same next reads as its page.
  it("ends with the post's next reads and the link to all posts", () => {
    expect(markdown.endsWith("## A section\n\n## Read next\n\n- [Title of old](https://andrew.codes/posts/old.md): 2023-02-03 - About old\n\n[All posts](https://andrew.codes/posts.md)\n")).toBe(true)
  })

  // Asked for: a post with no earlier post ends with a later one, in the twin as on the page.
  it("ends the oldest post with the next later one", () => {
    expect(renderPostMarkdown(graph, post("old"), "Body.")).toContain("## Read next\n\n- [Title of new](https://andrew.codes/posts/new.md)")
  })

  it("omits what a post does not have instead of inventing it", () => {
    const bare = renderPostMarkdown(graph, post("undated"), "Body.")

    expect(bare).not.toContain("> ")
    expect(bare).not.toContain("Published:")
    expect(bare).not.toContain("Tags:")
  })
})

describe("renderPostsIndexMarkdown", () => {
  it("links every post's twin, newest first, with date and description", () => {
    const markdown = renderPostsIndexMarkdown(graph)

    expect(markdown).toContain("Source: https://andrew.codes/posts/")
    expect(markdown.indexOf("posts/new.md")).toBeLessThan(markdown.indexOf("posts/old.md"))
    expect(markdown).toContain("- [Title of new](https://andrew.codes/posts/new.md): 2024-09-18 - About new")
    expect(markdown).toContain("- [Title of undated](https://andrew.codes/posts/undated.md)\n")
  })
})

describe("renderTagMarkdown", () => {
  const markdown = renderTagMarkdown(graph, "home-assistant")

  it("lists only posts on the topic, and names the topic's source page", () => {
    expect(markdown).toContain("# Posts tagged \"Home Assistant\"")
    expect(markdown).toContain("Source: https://andrew.codes/tags/home-assistant/")
    expect(markdown).toContain("posts/old.md")
    expect(markdown).toContain("posts/new.md")
    expect(markdown).not.toContain("posts/undated.md")
  })

  it("groups posts whose different tags share a topic", () => {
    const merged = buildSiteGraph([page("a", { tags: ["ai"] }), page("b", { tags: ["agents"] })])
    const tagMarkdown = renderTagMarkdown(merged, "ai")

    expect(tagMarkdown).toContain("posts/a.md")
    expect(tagMarkdown).toContain("posts/b.md")
  })

  it("rejects a topic no post has", () => {
    expect(() => renderTagMarkdown(graph, "nope")).toThrow(/Unknown topic/)
  })
})

describe("renderRecommendationsMarkdown", () => {
  const recommendations: Recommendation[] = [
    {
      id: "ada-lovelace",
      author: { name: "Ada Lovelace", title: "Principal Engineer", company: getCompany("microsoft"), image: "/images/ada.jpeg" },
      featured: true,
      paragraphs: ["First paragraph.", "Second paragraph."],
    },
    {
      id: "grace-hopper",
      author: { name: "Grace Hopper", title: "Director", company: getCompany("calendly"), image: "/images/grace.jpeg", linkedIn: "https://www.linkedin.com/in/grace-hopper" },
      featured: false,
      paragraphs: ["Only paragraph."],
    },
  ]
  const markdown = renderRecommendationsMarkdown(graph, recommendations)

  it("gives each recommender name, photo, title and employer", () => {
    expect(markdown).toContain("## Ada Lovelace")
    expect(markdown).toContain("![Ada Lovelace](https://andrew.codes/images/ada.jpeg)")
    expect(markdown).toContain("Principal Engineer, Microsoft")
  })

  // Asked for: each recommendation links to its author's LinkedIn profile, and an author without one gets no link.
  it("links the LinkedIn profile of the recommender who has one", () => {
    expect(markdown.match(/^.*linkedin.*$/gim)).toEqual(["[Grace Hopper on LinkedIn](https://www.linkedin.com/in/grace-hopper)"])
  })

  it("quotes every paragraph as one blockquote", () => {
    expect(markdown).toContain("> First paragraph.\n>\n> Second paragraph.")
  })
})

describe("renderHomeMarkdown", () => {
  const markdown = renderHomeMarkdown(graph)

  it("introduces the person with headline, city, bio and profiles", () => {
    expect(markdown).toContain("# Andrew Smith")
    // Source: the ask that the machine copies name the current title and employer.
    expect(markdown).toContain(`${profile.headline}, Atlanta, GA`)
    expect(markdown).toContain("[GitHub](https://github.com/andrew-codes)")
  })

  it("links the other twins and the newest posts", () => {
    expect(markdown).toContain("[Resume](https://andrew.codes/resume.md)")
    expect(markdown).toContain("[All posts](https://andrew.codes/posts.md)")
    expect(markdown).toContain("posts/new.md")
  })
})

// Source: the ask for Featured Posts on home, whose markdown version lists every post the section picks from.
it("lists on home every featured post that is not among the latest three", () => {
  const dated = (slug: string, year: number, featured: boolean) => page(slug, { date: `${year}-01-01`, featured })
  const markdown = renderHomeMarkdown(buildSiteGraph([dated("a", 2026, true), dated("b", 2025, false), dated("c", 2024, false), dated("d", 2023, true), dated("e", 2022, false), dated("f", 2021, true)]))

  expect([...markdown.split("## Featured posts")[1].matchAll(/posts\/(\w+)\.md/g)].map(([, slug]) => slug)).toEqual(["d", "f"])
})
