// Intent: no page this suite opens reports to the live analytics service.
describe("analytics during a test run", () => {
  it("is answered by the suite and never by the site", () => {
    cy.visit("/")

    cy.window().should(({ performance }) => {
      const requests = (performance.getEntriesByType("resource") as PerformanceResourceTiming[]).filter(({ name }) => name.includes("/afph/"))
      expect(
        requests.map(({ name }) => new URL(name).pathname),
        "analytics requests answered",
      ).to.include("/afph/flags/")
      const answeredElsewhere = requests.filter(({ serverTiming }) => !serverTiming.some(({ name }) => name === "cypress"))
      expect(
        answeredElsewhere.map(({ name }) => name),
        "analytics requests answered by a server",
      ).to.deep.eq([])
    })
  })
})

export {}
