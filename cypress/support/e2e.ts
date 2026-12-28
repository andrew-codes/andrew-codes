import "./commands"

// Cypress adds a space and its own script to the start of every page's <head>.
// React hydrates the whole document and reads that space as a mismatch, so it
// would throw error #418 and rebuild every page this suite visits, which no
// visitor's browser does. This runs inside Cypress's script, before any of the
// site's code, so the page React meets is the one that was prerendered and a
// real hydration mismatch still fails the spec.
Cypress.on("window:before:load", (win) => {
  const added = win.document.currentScript?.previousSibling
  if (added?.nodeName === "#text" && !added.textContent?.trim()) added.remove()
})

// A pull request's preview passes analytics on to the live PostHog, as the site
// does, so the suite answers these requests itself. The Worker is no place for
// this, because a person's visit to a preview has to count. The header marks the
// answer as the suite's own where the page can read it, since a server can answer
// with any status. The preview job runs the suite only when
// scripts/check-analytics-answer.ts finds this hook in the form it knows.
beforeEach(() => {
  cy.intercept("/afph/**", { statusCode: 404, headers: { "server-timing": "cypress" } })
})
