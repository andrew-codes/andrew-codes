import { removeTrailingSlash } from "../../app/libs/utils"

// Every path here can end in a slash: Cloudflare adds one when the browser loads
// a page itself, as it does for a click that comes before the page has started.
describe("primary navigation", () => {
  const chooseInMenu = (name: string) => {
    cy.get("header").contains("button", "Menu").click()
    cy.get('#command-palette [role="option"]')
      .contains(new RegExp(`^${name}$`))
      .click()
  }

  it("navigates from the home page to posts and back home", () => {
    cy.visit("/")

    // The forward transition triggers a fetch for /posts.data (plus its
    // lazy-loaded route chunk) before the page can render, and that fetch
    // can occasionally run longer than defaultCommandTimeout on a
    // resource-constrained CI runner. A cy.intercept/cy.wait pair was tried
    // here to synchronize on the request, but cy.wait races the request's
    // *start* against its own (tighter, 5s-default) requestTimeout, which
    // is a second flake source independent of the one below. Cypress
    // location/content assertions already retry until they time out, so
    // giving them a generous timeout directly - with no network
    // synchronization in between - removes both races.
    chooseInMenu("Posts")
    cy.location("pathname", { timeout: 20000 }).should("match", /^\/posts\/?$/)
    // /posts.data embeds every post's fully bundled MDX code, making it a
    // multi-megabyte payload - parsing and rendering it after the network
    // resolves can occasionally take longer than defaultCommandTimeout on a
    // CPU-constrained CI runner, so this assertion gets its own more
    // generous timeout instead of racing it.
    cy.contains("h2", "Featured", { timeout: 20000 }).should("be.visible")

    // The back transition triggers a fetch for /_root.data before the page
    // re-renders, same as the forward transition above - use the same
    // generous, retry-based assertion timeouts rather than an intercept.
    cy.go("back")
    cy.location("pathname", { timeout: 20000 }).should("eq", "/")
    cy.contains("h1", "Andrew Smith", { timeout: 20000 }).should("be.visible")
  })

  it("navigates from the home page to recommendations", () => {
    cy.visit("/")

    // Unlike /posts and /_root, /recommendations has no loader, so
    // react-router never prerenders a *.data file for it (see
    // build/client/recommendations - only index.html) and there's no
    // request to intercept and wait on. The transition still needs to
    // fetch and evaluate the route's lazy-loaded JS chunk, which can take
    // longer than defaultCommandTimeout against a live, remote deployment
    // than it does against localhost, so this assertion gets the same
    // more generous timeout used for other heavy post-transition loads.
    chooseInMenu("Recommendations")
    cy.location("pathname", { timeout: 20000 }).should("match", /^\/recommendations\/?$/)
    cy.contains("h2", "Recommendations").should("be.visible")
  })

  it("navigates from an article to a different article via a shared tag, then back to the first article", () => {
    cy.visit("/")

    // The link covers its whole card, so a press on the title lands on the link and not on the title's own element.
    cy.contains("h2", "Latest Posts").closest("section").find("a[href^='/posts/']").first().click()

    cy.location("pathname").should("match", /^\/posts\/.+/)
    cy.get("article h2")
      .invoke("text")
      .then((firstArticleTitle) => {
        cy.location("pathname").then((pathname) => {
          const firstArticlePath = removeTrailingSlash(pathname)
          cy.get("a[href^='/tags/']").first().click()
          cy.location("pathname").should("match", /^\/tags\/.+/)

          cy.get('a[href^="/posts/"]').not(`[href="${firstArticlePath}"]`).first().click()

          cy.location("pathname").should((path) => {
            expect(path).to.match(/^\/posts\/.+/)
            expect(removeTrailingSlash(path)).to.not.eq(firstArticlePath)
          })
          cy.get("article h2").invoke("text").should("not.eq", firstArticleTitle)

          cy.go("back")
          cy.location("pathname").should("match", /^\/tags\/.+/)

          cy.go("back")
          cy.location("pathname").should((path) => expect(removeTrailingSlash(path)).to.eq(firstArticlePath))
          cy.get("article h2").invoke("text").should("eq", firstArticleTitle)
        })
      })
  })
})
