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

export const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.0 Mobile/15E148 Safari/604.1"
export const ANDROID = "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/155.0.0.0 Mobile Safari/537.36"

export const visitAs = (path: string, userAgent: string, onBeforeLoad?: (window: Cypress.AUTWindow) => void) =>
  cy.visit(path, {
    onBeforeLoad: (window) => {
      Object.defineProperty(window.navigator, "userAgent", { value: userAgent })
      onBeforeLoad?.(window)
    },
  })
