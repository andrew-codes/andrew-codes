// Intent: a run of this suite never reports to the live analytics service. The
// Worker passes these requests on only at the site's own address, so on a pull
// request's preview they end in a 404, as they do on the local static server.
// PostHog answers them with 200, so a preview that passes them on fails here.
describe("analytics during a test run", () => {
  it("stays off the live service", () => {
    cy.intercept("GET", "/afph/array/**").as("configuration")
    cy.intercept("POST", "/afph/flags/**").as("flags")

    cy.visit("/")

    for (const request of ["@configuration", "@flags"]) cy.wait(request).its("response.statusCode").should("eq", 404)
  })
})
