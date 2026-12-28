import { enlargeText } from "../support/text"

const sitemapPaths = () =>
  cy.request("/sitemap.xml").then((response) => Array.from((response.body as string).matchAll(/<loc>([^<]+)<\/loc>/g), ([, url]) => new URL(url).pathname))

const articlePaths = () =>
  sitemapPaths().then((listed) => {
    const articles = listed.filter((path) => path.startsWith("/posts/"))
    expect(articles, "articles in the sitemap").to.include.members(["/posts/devtools-declared", "/posts/software-craftsmanship"])
    return articles
  })

const sectionButtons = "article [aria-expanded]"

const openSections = () => {
  // A click does nothing until the page's code has started. React adds its keys to the button then.
  cy.get(sectionButtons)
    .should(($buttons) => {
      $buttons.each((_, button) => expect(Object.keys(button).join(), "keys React added").to.contain("__reactProps"))
    })
    .click({ multiple: true })
}

const expectToFit = (path: string, width: number) => {
  cy.contains("h1", "Andrew Smith")
  cy.document().then((page) => {
    const hasSections = page.querySelector(sectionButtons) !== null
    if (hasSections) openSections()

    cy.document().should(({ documentElement }) => {
      expect(documentElement.scrollWidth, `width ${path} scrolls to`).to.be.at.most(width)
    })

    // An open section cuts off what does not fit, and the page stays as wide as the screen. So its content is measured too.
    if (hasSections) {
      cy.get('article [role="region"] > *')
        .should("be.visible")
        .and(($contents) => {
          $contents.each((_, content) => expect(content.scrollWidth, `width of an open section on ${path}`).to.be.at.most(content.clientWidth))
        })
    }
  })
}

describe("pages on a 360px wide phone", () => {
  // Many Android phones are this wide.
  const width = 360

  it("fit the screen without scrolling sideways", () => {
    cy.viewport(width, 780)
    sitemapPaths().then((listed) => {
      expect(listed, "pages in the sitemap").to.include.members(["/", "/posts", "/recommendations"])

      // The sitemap leaves out /connect.
      listed.concat("/connect").forEach((path) => {
        cy.visit(path)
        expectToFit(path, width)
      })
    })
  })
})

describe("articles", () => {
  it("fit a 320px wide phone without scrolling sideways", () => {
    const width = 320
    cy.viewport(width, 780)
    articlePaths().then((articles) => {
      articles.forEach((path) => {
        cy.visit(path)
        expectToFit(path, width)
      })
    })
  })

  it("fit a 390px wide phone without scrolling sideways when text is enlarged to 200%", () => {
    const width = 390
    cy.viewport(width, 844)
    articlePaths().then((articles) => {
      articles.forEach((path) => {
        cy.visit(path)
        enlargeText()
        cy.get("article time").should("have.css", "font-size", "32px")
        expectToFit(path, width)
      })
    })
  })

  // Full size and whole words were chosen over smaller titles and over broken words. At double size "Craftsmanship" is wider than the text column and narrower than the screen.
  it("keep their title at full size and its words whole on a 390px wide phone when text is enlarged to 200%", () => {
    cy.viewport(390, 844)
    cy.visit("/posts/software-craftsmanship")
    enlargeText()
    cy.get("article header h2")
      .should("have.css", "font-size", "60px")
      .and(([title]) => {
        const text = title.firstChild as Text
        const word = title.ownerDocument.createRange()
        word.setStart(text, text.data.indexOf("Craftsmanship"))
        word.setEnd(text, text.data.indexOf("Craftsmanship") + "Craftsmanship".length)
        const lines = Array.from(word.getClientRects())
        expect(lines, "lines the word takes").to.have.length(1)
        expect(lines[0].left, "left edge of the word").to.be.at.least(0)
        expect(lines[0].right, "right edge of the word").to.be.at.most(390)
      })
  })
})
