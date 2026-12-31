// Rule: the search file holds only text that a public page shows. Every string
// in the built file is looked for on the built pages.
import type { SearchFile } from "../../app/libs/palette/types"

describe("search file", () => {
  // Letters and digits only, so that markup, spacing and punctuation do not count.
  const plain = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "")
  const wordsOf = (text: string) => text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []

  // The text a visitor or a search engine reads on a page: its document for a
  // .md file, else what the page shows and says about itself.
  const textOf = (path: string) =>
    cy.request(path).then(({ body }: { body: string }) => {
      if (path.endsWith(".md")) return body
      const page = new DOMParser().parseFromString(body, "text/html")
      page.querySelectorAll("script, style").forEach((element) => element.remove())
      const described = Array.from(page.querySelectorAll("meta[content]"), (meta) => meta.getAttribute("content"))
      return [page.body.textContent, ...described].join("\n")
    })

  const expectLines = (lines: readonly string[], shown: string, where: string) => {
    const page = plain(shown)
    expect(
      lines.flatMap((line) => line.split("\n")).filter((line) => !page.includes(plain(line))),
      `lines that ${where} does not show`,
    ).to.deep.eq([])
  }

  // For text the file puts together from several parts of a page.
  const expectWords = (text: string, shown: string, where: string) => {
    const words = new Set(wordsOf(shown))
    expect(
      wordsOf(text).filter((word) => !words.has(word)),
      `words that ${where} does not show`,
    ).to.deep.eq([])
  }

  const keys = (value: object) => Object.keys(value).sort()

  it("has no text that the site's pages do not show", () => {
    cy.request<SearchFile>("/search-index.json").then(({ body: file }) => {
      expect(keys(file)).to.deep.eq(["posts", "privacy", "recommendations", "resume", "topics"])

      textOf("/posts").then((list) => {
        for (const post of file.posts) {
          expect(keys(post)).to.deep.eq(["body", "category", "date", "description", "readingMinutes", "slug", "tags", "title", "topics"])
          // A topic's address, which has a page of its own below.
          expect(
            file.topics.map(({ slug }) => slug),
            post.slug,
          ).to.include.members(post.topics)
          textOf(`/posts/${post.slug}`).then((page) => {
            expectLines([post.title, post.body], page, `/posts/${post.slug}`)
            expectLines([post.description], `${page}\n${list}`, `/posts/${post.slug} or /posts`)
            expectWords([...post.tags, post.category].join(" ").replace(/-/g, " "), `${page}\n${list}`.replace(/-/g, " "), `/posts/${post.slug} or /posts`)
          })
        }
      })

      for (const topic of file.topics) {
        textOf(`/tags/${topic.slug}`).then((page) => expectLines([topic.label], page, `/tags/${topic.slug}`))
      }

      textOf("/recommendations.md").then((shown) => {
        for (const { id, name, title, company, paragraphs, ...rest } of file.recommendations) {
          expect(rest, id).to.deep.eq({})
          expectLines([name, title, company], shown, "/recommendations.md")
          expectWords(paragraphs.join(" "), shown, "/recommendations.md")
        }
      })

      textOf("/resume.md").then((shown) => {
        for (const { title, detail, keywords, body, ...rest } of file.resume) {
          expect(rest, title).to.deep.eq({})
          // "2020 to 2025" says in other words what the resume writes with a dash.
          expectWords([title, detail.replace(/^(\d{4}) to (\d{4}|present)/, "$1 $2"), keywords, body].join(" "), shown, "/resume.md")
        }
      })

      textOf("/privacy").then((shown) => expectLines([file.privacy], shown, "/privacy"))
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
    cy.get("#command-palette").contains("button", "Try again").click()
    cy.get('#command-palette [role="option"]').should("contain.text", "Software Craftsmanship")
    cy.then(() => expect(requests).to.eq(2))
  })
})
