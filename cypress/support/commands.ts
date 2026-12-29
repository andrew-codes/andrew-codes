export {}

// Analytics starts in an effect of the root component, so this document's first
// answer shows that the effect has run. It is a checkpoint: work that starts
// after that effect is not seen here. Read from the document because a cy.wait()
// alias also matches requests left over from the page before it.
export const waitForStartup = () => {
  cy.window().should((page) => {
    const answered = page.performance.getEntriesByType("resource").filter(({ name }) => name.includes("/afph/"))
    expect(answered.length, "analytics requests answered").to.be.greaterThan(0)
  })
}
