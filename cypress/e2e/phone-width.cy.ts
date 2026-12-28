import { enlargeText } from "../support/text"

const sitemapPaths = () =>
  cy.request("/sitemap.xml").then((response) => Array.from((response.body as string).matchAll(/<loc>([^<]+)<\/loc>/g), ([, url]) => new URL(url).pathname))

const articlePaths = () =>
  sitemapPaths().then((listed) => {
    const articles = listed.filter((path) => path.startsWith("/posts/"))
    expect(articles, "articles in the sitemap").to.include.members(["/posts/devtools-declared", "/posts/software-craftsmanship"])
    return articles
  })

const expectToFit = (path: string, width: number) => {
  cy.contains("h1", "Andrew Smith").should(($name) => {
    expect($name[0].ownerDocument.documentElement.scrollWidth, `width ${path} scrolls to`).to.be.at.most(width)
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
})
