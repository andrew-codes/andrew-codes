// Rule: the search file holds only text that a public page shows. Every string
// in the built file is looked for on the built pages.
import type { SearchFile } from "../../app/libs/palette/types"

describe("search file", () => {
  // Letters and digits only, so that markup, spacing and punctuation do not count.
  const plain = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "")

  const pageAt = (path: string) =>
    cy.request(path).then(({ body }: { body: string }) => {
      const page = new DOMParser().parseFromString(body, "text/html")
      page.querySelectorAll("script, style").forEach((element) => element.remove())
      return page
    })

  const expectLines = (lines: readonly string[], shown: string, where: string) => {
    const page = plain(shown)
    expect(
      lines.flatMap((line) => line.split("\n")).filter((line) => !page.includes(plain(line))),
      `lines that ${where} does not show`,
    ).to.deep.eq([])
  }

  const keys = (value: object) => Object.keys(value).sort()

  const metaOf = (page: Document, name: string) => page.querySelector(`meta[name="${name}"], meta[property="${name}"]`)?.getAttribute("content")

  const expectPost = (post: SearchFile["posts"][number]) => {
    expect(keys(post)).to.deep.eq(["body", "category", "date", "description", "readingMinutes", "slug", "tags", "title", "topics"])
    const path = `/posts/${post.slug}`
    pageAt(path).then((page) => {
      const article = page.querySelector("article")!
      expect(post.title, path).to.eq(article.querySelector("h2")!.textContent)
      expect(post.description, path).to.eq(metaOf(page, "description"))
      expect(post.category, path).to.eq(metaOf(page, "article:section"))
      expect(post.date, path).to.eq(article.querySelector("time")!.getAttribute("datetime"))
      const header = Array.from(article.querySelectorAll("header *"), (element) => element.textContent)
      expect(header, path).to.include(`${post.readingMinutes} min read`)
      expect(post.tags, path).to.deep.eq(Array.from(page.querySelectorAll('meta[property="article:tag"]'), (tag) => tag.getAttribute("content")))
      expectLines([post.body], article.textContent!, path)
    })
    for (const topic of post.topics) {
      pageAt(`/tags/${topic}`).then((page) => expect(page.querySelector(`a[href="${path}"]`), `${path} on /tags/${topic}`).to.not.eq(null))
    }
  }

  // The file's resume entries, as the published resume words them.
  const resumeEntries = (document: string) => {
    const section = (name: string) => document.split(`\n## ${name}\n`)[1].split("\n## ")[0].trim()
    const items = (name: string) =>
      section(name)
        .split("\n")
        .map((line) => line.replace(/^- /, ""))
    const summary = section("Summary")
    return [
      { title: "Summary", detail: summary, keywords: "", body: summary },
      ...section("Professional experience")
        .split(/^### /m)
        .filter(Boolean)
        .map((job) => {
          const [title, period, ...rest] = job.split("\n").filter(Boolean)
          const about = rest.find((line) => !line.startsWith("Technologies: ") && !line.startsWith("- ")) ?? ""
          const keywords = rest.find((line) => line.startsWith("Technologies: "))?.replace("Technologies: ", "") ?? ""
          const highlights = rest.filter((line) => line.startsWith("- ")).map((line) => line.slice(2))
          return { title, detail: [period, about || keywords].filter(Boolean).join(". "), keywords, body: [about, ...highlights].filter(Boolean).join("\n") }
        }),
      ...items("Community and open source").map((line) => {
        const label = line.replace(/^\[(.+)\]\(.+\)$/, "$1")
        return { title: label, detail: "", keywords: "", body: label }
      }),
      ...items("Technical skills").map((line) => {
        const [, title, list] = line.match(/^\*\*(.+?):\*\* (.+)$/)!
        return { title, detail: list, keywords: list, body: list }
      }),
      ...items("Education").map((line) => {
        const [, degree, school, location] = line.match(/^(.+?), (.+?), (.+)$/)!
        return { title: school, detail: `${degree}, ${location}`, keywords: "", body: `${degree}, ${location}` }
      }),
    ]
  }

  const recommendationEntries = (document: string) =>
    document
      .split(/^## /m)
      .slice(1)
      .map((block) => {
        const lines = block.split("\n").filter(Boolean)
        const quoted = lines.filter((line) => line.startsWith("> ")).map((line) => line.slice(2))
        const byline = lines.find((line) => !/^(!|>)/.test(line) && line !== lines[0])
        return { name: lines[0], byline, paragraphs: quoted }
      })

  it("has no text that the site's pages do not show", () => {
    cy.request<SearchFile>("/search-index.json").then(({ body: file }) => {
      expect(keys(file)).to.deep.eq(["posts", "privacy", "recommendations", "resume", "topics"])

      file.posts.forEach(expectPost)

      for (const topic of file.topics) {
        expect(keys(topic)).to.deep.eq(["label", "slug"])
        pageAt(`/tags/${topic.slug}`).then((page) => {
          const headings = Array.from(page.querySelectorAll("h1, h2, h3"), (heading) => heading.textContent)
          expect(headings, topic.slug).to.include(`Posts tagged ${topic.label}`)
        })
      }

      cy.request("/recommendations.md").then(({ body }) => {
        const published = recommendationEntries(body)
        const listed = file.recommendations.map(({ id, name, title, company, paragraphs, ...rest }) => {
          expect(rest, id).to.deep.eq({})
          return { name, byline: `${title}, ${company}`, paragraphs }
        })
        expect(listed).to.have.deep.members(published)
      })

      // A result's address is its id, which names the card on the page.
      pageAt("/recommendations").then((page) => {
        for (const { id, name, company } of file.recommendations) {
          const card = page.getElementById(id)?.textContent
          expect(card, id).to.include(name)
          expect(card, id).to.include(company)
        }
      })

      cy.request("/resume.md").then(({ body }) => expect(file.resume.map(({ id: _id, ...shown }) => shown)).to.deep.eq(resumeEntries(body)))
      pageAt("/resume").then((page) => {
        // Each result's own entry, and not only some place on the page. The summary's entry has no title of its own.
        for (const { id, title, body } of file.resume) expectLines([id === "summary" ? body : title], page.getElementById(id)?.textContent ?? "", `/resume#${id}`)
      })

      pageAt("/privacy").then((page) => expectLines([file.privacy], page.body.textContent!, "/privacy"))
    })
  })

  it("is fetched only once someone reaches for Menu, and tried again after a failure", () => {
    let requests = 0
    let fail = true
    cy.intercept("/search-index.json", (request) => {
      requests++
      if (fail) request.reply({ statusCode: 500 })
    }).as("file")

    cy.visit("/")
    cy.get("[data-page-menu]").should("be.visible")
    cy.wait(500)
    cy.then(() => expect(requests, "requests before Menu").to.eq(0))

    cy.get("[data-page-menu]").click()
    cy.wait("@file")
    cy.get("#command-palette input").type("codekata")
    cy.get("#command-palette").should("contain.text", "Search could not load")
    cy.then(() => (fail = false))
    // A real key press: a key leaves the focus on the button, which a mouse press does not.
    cy.get("#command-palette").contains("button", "Try again").focus()
    cy.press(Cypress.Keyboard.Keys.SPACE)
    cy.get("#command-palette input").should("be.focused")
    cy.get('#command-palette [role="option"]').should("contain.text", "Software Craftsmanship")
    cy.then(() => expect(requests).to.eq(2))
  })
})
