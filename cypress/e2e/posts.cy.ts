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

  // A screen reader calls the dialog by the element its label points at. The button shows only an icon, so its label is all a screen reader has.
  it("names an enlarged picture by its description and names the button that closes it", () => {
    // Pictures open from 1024 pixels up.
    cy.viewport(1280, 900)
    cy.visit("/posts/devtools-declared")

    // The cursor changes once the page's code has started and the picture can open.
    cy.get('article img[alt="Ansible versus Nix flow diagram"]').should("have.css", "cursor", "zoom-in").click()
    cy.get('[role="dialog"]')
      .invoke("attr", "aria-labelledby")
      .then((id) => cy.get(`[id="${id}"]`).should("have.attr", "alt", "Ansible versus Nix flow diagram"))

    cy.get('[role="dialog"] button[aria-label="Close"]').click()
    cy.get('[role="dialog"]').should("not.exist")
  })
})
