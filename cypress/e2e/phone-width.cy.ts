// Many Android phones are this wide.
const phoneWidth = 360

describe("pages on a 360px wide phone", () => {
  it("fit the screen without scrolling sideways", () => {
    cy.viewport(phoneWidth, 780)
    cy.request("/sitemap.xml").then((response) => {
      const listed = Array.from((response.body as string).matchAll(/<loc>([^<]+)<\/loc>/g), ([, url]) => new URL(url).pathname)
      expect(listed, "pages in the sitemap").to.include.members(["/", "/posts", "/recommendations"])

      // The sitemap leaves out /connect.
      listed.concat("/connect").forEach((path) => {
        cy.visit(path)
        cy.contains("h1", "Andrew Smith").should(($name) => {
          expect($name[0].ownerDocument.documentElement.scrollWidth, `width ${path} scrolls to`).to.be.at.most(phoneWidth)
        })
      })
    })
  })
})
