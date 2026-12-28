import { namesOf } from "../support/accessibility"

const enlargeFirstPicture = () => {
  // Pictures open from 1024 pixels up.
  cy.viewport(1280, 900)
  cy.visit("/posts/devtools-declared")
  // The cursor changes once the page's code has started and the picture can open.
  cy.get("article img").first().should("have.css", "cursor", "zoom-in").click()
  cy.get('[role="dialog"]').should("be.visible")
}

describe("posts", () => {
  it("renders the post list and opens a post's detail page", () => {
    cy.visit("/posts")

    cy.contains("h2", "All").should("be.visible")

    // Clicking "Read more" triggers a fetch for the post's .data file (plus
    // its lazy-loaded route chunk) before the detail page can render.
    // Against a live edge deployment, whether that fetch shows up as a
    // distinct network request cy.intercept can catch (vs. served from an
    // intermediate cache) isn't guaranteed the way it is on localhost, so
    // asserting on the rendered result directly - with headroom for a slow
    // fetch - is more reliable than waiting on the request (see the
    // equivalent reasoning in navigation.cy.ts).
    cy.get("a").contains("Read more").first().click()

    cy.location("pathname", { timeout: 20000 }).should("match", /^\/posts\/.+/)
    cy.get("article", { timeout: 20000 }).should("be.visible")
    cy.get("article h2").should("not.be.empty")
  })

  // A screen reader calls the open picture and its button by these names. The button shows only an icon.
  it("names an enlarged picture by its description and names the button that closes it", () => {
    enlargeFirstPicture()

    namesOf("dialog").should("deep.equal", ["Ansible versus Nix flow diagram"])
    namesOf("button").should("deep.equal", ["Close"])

    cy.get('[role="dialog"] button').click()
    cy.get('[role="dialog"]').should("not.exist")
  })

  // A post can leave a picture without a description, and the picture still opens.
  it("names an enlarged picture that has no description", () => {
    // Empties the description everywhere in the built page, as a post with ![](picture.png) is built.
    // Cloudflare redirects to the address with a slash at the end, and the local server does not.
    cy.intercept("GET", "/posts/devtools-declared{,/}", (req) => {
      // A 304 would have no page to change.
      delete req.headers["if-none-match"]
      req.continue((res) => {
        res.body = res.body.replaceAll("Ansible versus Nix flow diagram", "")
      })
    })
    enlargeFirstPicture()

    cy.get('[role="dialog"] img').should("have.attr", "alt", "")
    namesOf("dialog").should("deep.equal", ["Enlarged picture"])
  })
})
