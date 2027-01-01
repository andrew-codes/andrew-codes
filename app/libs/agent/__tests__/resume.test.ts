import { describe, expect, it } from "vitest"
import { profile } from "../../../data/profile"
import { resume } from "../../../data/resume"
import type { MdxListItem } from "../../../types"
import type { MdxPostSource } from "../../mdx.server"
import { buildExpertiseEvidence, buildPersonJsonLd, buildResumeDocument, renderResumeMarkdown } from "../resume"
import { buildSiteGraph } from "../site-graph.server"

const page = (slug: string, tags: string[]): MdxListItem => ({
  slug,
  frontmatter: { title: `Post ${slug}`, description: "", category: "engineering", date: "2026-01-01", tags },
  readTime: { text: "", minutes: 1, time: 60000, words: 0 },
})

const graph = buildSiteGraph([page("react-post", ["react", "javascript"]), page("nix-post", ["nix"]), page("jest-post", ["jest"])].map((item): MdxPostSource => ({ slug: item.slug, listItem: item })))

describe("buildResumeDocument", () => {
  it("carries the whole resume plus the public person fields", () => {
    const document = buildResumeDocument(graph)

    expect(document.person).toEqual({ name: "James Andrew Smith", headline: profile.headline, url: "https://andrew.codes", location: "Atlanta, GA" })
    expect(document.experience).toEqual(resume.experience)
    expect(document.education).toEqual(resume.education)
    expect(document.skills).toEqual(resume.skills)
  })
})

describe("buildExpertiseEvidence", () => {
  it("maps skills to the posts tagged with their topic, and drops skills no post backs", () => {
    const evidence = buildExpertiseEvidence(graph)

    expect(evidence).toEqual([
      { skill: "React.js", topic: "react", posts: [{ slug: "react-post", title: "Post react-post", path: "/posts/react-post" }] },
      { skill: "JavaScript", topic: "javascript", posts: [{ slug: "react-post", title: "Post react-post", path: "/posts/react-post" }] },
      { skill: "Jest", topic: "jest", posts: [{ slug: "jest-post", title: "Post jest-post", path: "/posts/jest-post" }] },
    ])
  })

  it("is empty when there are no posts", () => {
    expect(buildExpertiseEvidence(buildSiteGraph([]))).toEqual([])
  })
})

describe("renderResumeMarkdown", () => {
  const markdown = renderResumeMarkdown(buildResumeDocument(graph))

  it("renders every section", () => {
    for (const heading of ["# James Andrew Smith - Resume", "## Summary", "## Professional experience", "## Community and open source", "## Technical skills", "## Education"]) {
      expect(markdown).toContain(heading)
    }
  })

  // Source: the ask that the machine copies name the current title and employer.
  it("opens with the current title and employer", () => {
    expect(markdown).toContain(`# James Andrew Smith - Resume\n\n${profile.headline}, Atlanta, GA\n`)
  })

  it("renders each job with its company, title and formatted dates", () => {
    expect(markdown).toContain("### Principal Software Engineer, Atlassian\n\nNovember 2025 - Present, Atlanta, GA")
    expect(markdown).toContain("### Staff-level Software Engineer, Microsoft\n\nDecember 2020 - March 2025, Atlanta, GA")
  })

  // The machine copies say what the published resume PDF says.
  it("puts the community section between the roles and the skills", () => {
    const sections = markdown.split("\n").filter((line) => line.startsWith("## "))

    expect(sections.slice(0, 5)).toEqual(["## Summary", "## Professional experience", "## Community and open source", "## Technical skills", "## Education"])
    expect(markdown).toContain("- Co-founder of ReactATL, an Atlanta React meetup with over 4K members.")
    expect(markdown).toContain("- Bachelor of Science (BS) in Computer Science, Columbus State University, Columbus, GA")
  })

  it("renders a role without a description as its title, company and dates", () => {
    expect(markdown).toContain("### Senior Software Engineer, MModal\n\nSeptember 2012 - February 2013, Atlanta, GA\n\n### ")
    expect(markdown).not.toContain("undefined")
  })

  it("links the posts that back a skill with absolute URLs", () => {
    expect(markdown).toContain("- **React.js:** [Post react-post](https://andrew.codes/posts/react-post)")
  })
})

describe("buildPersonJsonLd", () => {
  const person = buildPersonJsonLd(graph)

  it("is a schema.org Person with a stable id", () => {
    expect(person).toMatchObject({ "@context": "https://schema.org", "@type": "Person", "@id": "https://andrew.codes/#me", name: "James Andrew Smith", jobTitle: profile.currentRole.title })
  })

  // Source: the ask that the structured data names the same job as /connect.
  // An earlier job from the resume stands in as the profile's, so reading the
  // resume's present job instead would fail.
  it("takes the job title and employer from the profile", () => {
    const earlier = { title: "Staff-level Software Engineer", company: "Microsoft" }
    const described = buildPersonJsonLd({ ...graph, profile: { ...graph.profile, currentRole: earlier } })

    expect(described.jobTitle).toBe(earlier.title)
    expect(described.worksFor).toEqual({ "@type": "Organization", name: earlier.company })
  })

  it("lists resume skills and profile expertise topics in knowsAbout without duplicates", () => {
    const knowsAbout = person.knowsAbout as string[]

    expect(knowsAbout).toContain("React.js")
    expect(knowsAbout).toContain("Kubernetes")
    expect(knowsAbout).toContain("Home Assistant")
    expect(new Set(knowsAbout).size).toBe(knowsAbout.length)
  })

  it("lists alma maters and social profiles, and never emits an address", () => {
    expect(person.alumniOf).toEqual([{ "@type": "EducationalOrganization", name: "Columbus State University" }])
    expect(person.sameAs).toEqual(["https://linkedin.com/in/JamesAndrewSmith", "https://github.com/andrew-codes"])
    expect(person).not.toHaveProperty("address")
    expect(person).not.toHaveProperty("email")
    expect(person).not.toHaveProperty("telephone")
  })
})
