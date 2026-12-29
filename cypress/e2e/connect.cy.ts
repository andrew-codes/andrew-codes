describe("connect page", () => {
  it("fits the card on an iPhone screen without scrolling", () => {
    cy.viewport(393, 690)
    cy.visit("/connect")

    cy.contains("h1", "Andrew Smith").should("be.visible")
    cy.contains("Principal Software Engineer").should("be.visible")
    for (const label of ["Save my contact", "Connect on LinkedIn", "Follow on GitHub"]) cy.contains("a", label).should("be.visible")
    cy.get('[role="img"][aria-label*="QR code"]').should("be.visible").find("svg").should("exist")
    cy.document().should(({ documentElement }) => {
      expect(documentElement.scrollHeight).to.be.at.most(690)
      expect(documentElement.scrollWidth).to.be.at.most(393)
    })
  })

  it("serves the contact file its button links to", () => {
    cy.visit("/connect")

    cy.contains("a", "Save my contact")
      .invoke("attr", "href")
      .then((href) => cy.request(href!))
      .its("body")
      .should("contain", "FN:Andrew Smith")
  })
})
