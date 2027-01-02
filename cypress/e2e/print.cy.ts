import { contrastOnWhite } from "../support/contrast"
import { sitePages } from "../support/pages"
import { drawnTexts } from "../support/text"

// Intent: a printed page is dark text on white paper, whichever color scheme the reader has and whether or not their browser prints backgrounds.
// Only Chromium can be told to render as it prints.
describe("a printed page", { browser: { family: "chromium" } }, () => {
  const media = (value: string) => cy.then(() => Cypress.automation("remote:debugger:protocol", { command: "Emulation.setEmulatedMedia", params: { media: value } }))

  // Also after a failure, or the tests that follow would run with the print styles.
  afterEach(() => {
    media("")
  })

  for (const scheme of ["light", "dark"]) {
    it(`is dark text on white paper in the ${scheme} color scheme`, () => {
      sitePages().then((listed) => {
        // Topic pages differ only in which post cards they list.
        const oneTopic = listed.find((path) => path.startsWith("/tags/"))
        const paths = listed.filter((path) => !path.startsWith("/tags/") || path === oneTopic)
        expect(paths.filter((path) => path.startsWith("/posts/")).length, "posts").to.be.greaterThan(10)

        for (const path of paths) {
          cy.visit(path, { onBeforeLoad: (page) => page.localStorage.setItem("joy-mode", scheme) })
          cy.get("html").should("have.attr", "data-joy-color-scheme", scheme)
          media("print")
          cy.get("body").should(([body]) => {
            const colors = drawnTexts(body).map(({ text }) => [text.data.trim(), getComputedStyle(text.parentElement!).color])
            const markers = Array.from(body.querySelectorAll("li"), (item) => [`marker of "${item.textContent}"`, getComputedStyle(item, "::marker").color])
            expect(colors.length, `texts on ${path}`).to.be.greaterThan(5)
            expect(
              [...colors, ...markers].filter(([, color]) => contrastOnWhite(color) < 4.5),
              `faint texts on ${path}`,
            ).to.deep.equal([])

            const filled = Array.from(body.querySelectorAll(":not(hr)")).filter((element) => element.getClientRects().length > 0 && getComputedStyle(element).backgroundColor !== "rgba(0, 0, 0, 0)")
            expect(filled, `filled surfaces on ${path}`).to.deep.equal([])
            // In the dark scheme the browser would fill the paper's margins.
            expect(getComputedStyle(body).colorScheme, `color scheme of ${path}`).to.equal("light")
          })
          media("")
        }
      })
    })
  }
})
