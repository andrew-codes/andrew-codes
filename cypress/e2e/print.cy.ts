import { backdrop, printedContrast } from "../support/contrast"
import { sitePages } from "../support/pages"
import { openSections } from "../support/sections"
import { drawnTexts } from "../support/text"

// Intent: a printed page is dark text on white paper, whichever color scheme the reader has and whether or not their browser prints backgrounds.
// Only Chromium can be told to render as it prints.
describe("a printed page", { browser: { family: "chromium" } }, () => {
  const media = (value: string) => cy.then(() => Cypress.automation("remote:debugger:protocol", { command: "Emulation.setEmulatedMedia", params: { media: value } }))

  // Also after a failure, or the tests that follow would run with the print styles.
  afterEach(() => {
    media("")
  })

  const withSection = "/posts/voice-assistant"
  const openPanel = 'article [role="region"] > *'

  for (const scheme of ["light", "dark"]) {
    it(`is dark text on white paper in the ${scheme} color scheme`, () => {
      sitePages().then((listed) => {
        // Topic pages differ only in which post cards they list.
        const oneTopic = listed.find((path) => path.startsWith("/tags/"))
        const paths = listed.filter((path) => !path.startsWith("/tags/") || path === oneTopic)
        expect(paths.filter((path) => path.startsWith("/posts/")).length, "posts").to.be.greaterThan(10)
        expect(paths, "pages").to.include(withSection)

        for (const path of paths) {
          cy.visit(path, { onBeforeLoad: (page) => page.localStorage.setItem("joy-mode", scheme) })
          cy.get("html").should("have.attr", "data-joy-color-scheme", scheme)
          openSections()
          media("print")
          // A closed section keeps its text in the page, so the text is also measured while nobody can see it.
          if (path === withSection) cy.get(openPanel).should("be.visible")
          cy.get("body").should(([body]) => {
            const texts = drawnTexts(body).map(({ text }) => ({ text: text.data.trim(), contrast: printedContrast(text.parentElement!), inPanel: text.parentElement!.closest(openPanel) !== null }))
            const markers = Array.from(body.querySelectorAll("li"), (item) => ({ text: `marker of "${item.textContent}"`, contrast: printedContrast(item, getComputedStyle(item, "::marker").color) }))
            expect(texts.length, `texts on ${path}`).to.be.greaterThan(5)
            if (path === withSection) expect(texts.filter(({ text, inPanel }) => inPanel && text !== "").length, "texts read in the open section").to.be.greaterThan(0)
            expect(
              [...texts, ...markers].filter(({ contrast }) => contrast < 4.5),
              `faint texts on ${path}`,
            ).to.deep.equal([])

            expect(backdrop(body), `paper of ${path}`).to.deep.equal([255, 255, 255])
            // In the dark scheme the browser would fill the paper's margins.
            expect(getComputedStyle(body.parentElement!).colorScheme, `color scheme of ${path}`).to.equal("light")
          })
          media("")
        }
      })
    })
  }
})
