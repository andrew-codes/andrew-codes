import { sitePages } from "../support/pages"

// Intent: the name and Menu are always at hand. A page's own header holds them
// first; once it has scrolled away, a bar at the top does.
describe("sticky header", () => {
  const bar = () => cy.get("[data-sticky-header]")
  // The page reads where its Menu button is as it draws, so two frames are
  // waited for. Without them "the bar is hidden" holds before the page has looked.
  const scrollTo = (top: number) =>
    cy.window().then((page) => {
      page.scrollTo({ top, behavior: "instant" })
      return new Cypress.Promise<void>((done) => page.requestAnimationFrame(() => page.requestAnimationFrame(() => page.setTimeout(done))))
    })

  // Rule: once a page's own Menu button has scrolled off the top, the bar is on
  // screen. It is read at the top, on each side of the point where the button
  // leaves, at the page's end, from a jump there, and back at the top.
  const expectBarMatchesScroll = (path: string) => {
    cy.get("[data-page-menu]").then(($menu) => {
      cy.window().then((page) => {
        const leaves = Math.ceil($menu[0].getBoundingClientRect().bottom + page.scrollY)
        const end = page.document.documentElement.scrollHeight - page.innerHeight
        for (const top of [end, 0, leaves - 2, leaves + 1, end, 0]) {
          const reached = Math.max(0, Math.min(top, end))
          const gone = reached >= leaves
          scrollTo(reached)
          bar().should(($bar) => {
            expect($bar.is("[data-shown]"), `${path} scrolled to ${reached}, Menu leaves at ${leaves}`).to.eq(gone)
          })
          if (gone) {
            bar().should(($bar) => {
              const box = $bar[0].getBoundingClientRect()
              expect([box.top, box.height], `${path} bar`).to.deep.eq([0, 56])
            })
          } else {
            bar().should("not.be.visible")
          }
        }
      })
    })
  }

  for (const [width, height] of [
    [1440, 900],
    [390, 844],
    [320, 568],
  ]) {
    it(`is on screen on every page once its Menu button has scrolled away, at ${width}x${height}`, () => {
      cy.viewport(width, height)
      sitePages().then((paths) => {
        expect(paths.length).to.be.greaterThan(40)
        for (const path of paths) {
          cy.visit(path)
          expectBarMatchesScroll(path)
        }
      })
    })
  }

  it("shows the name on the left and Menu on the right, and moves nothing", () => {
    cy.viewport(1100, 700)
    cy.visit("/")
    cy.get("h1").then(($h1) => {
      const before = $h1[0].getBoundingClientRect().top
      scrollTo(600)
      bar().should("be.visible")
      bar().find("a").should("have.text", "Andrew Smith").and("have.attr", "href", "/")
      bar().find("button").should("contain.text", "Menu")
      bar()
        .find("a, button")
        .should(($both) => {
          const [name, menu] = Array.from($both, (element) => element.getBoundingClientRect())
          expect(name.right).to.be.lessThan(menu.left)
        })
      cy.get("h1").should(($after) => expect($after[0].getBoundingClientRect().top + 600).to.be.closeTo(before, 0.5))
    })
  })

  it("comes back after following a link to another page", () => {
    cy.viewport(1100, 700)
    cy.visit("/")
    scrollTo(600)
    bar().find("a").click()
    cy.get("[data-page-menu]").should("be.visible")
    cy.visit("/posts")
    scrollTo(600)
    bar().find("button").click()
    cy.get('#command-palette [role="option"]')
      .contains(/^Home$/)
      .click()
    cy.location("pathname").should("eq", "/")
    bar().should("not.be.visible")
    scrollTo(600)
    bar().should("be.visible")
  })

  // Intent: a link to a spot on a page stops below the bar, never under it.
  it("leaves the spot that a link names in view below it", () => {
    cy.viewport(1100, 700)
    // A card with enough page below it to be scrolled to the top.
    cy.visit("/recommendations#jamel-jenkins")
    bar().should("be.visible")
    // A plain link goes to the card and opens nothing over it.
    cy.get('[role="dialog"]').should("not.exist")
    cy.get('[id="jamel-jenkins"]').should(([card]) => expect(card.getBoundingClientRect().top).to.be.within(55.5, 58))
  })

  // Intent: with reduced motion the bar appears without sliding.
  describe("motion", () => {
    const motion = (value: string) => cy.then(() => Cypress.automation("remote:debugger:protocol", { command: "Emulation.setEmulatedMedia", params: { features: [{ name: "prefers-reduced-motion", value }] } }))

    // Also after a failure, so the tests that follow inherit neither reduced motion nor the no-preference set before it.
    afterEach(() => motion(""))

    it("slides in, unless motion is reduced", () => {
      motion("no-preference")
      cy.visit("/")
      scrollTo(600)
      bar().should("be.visible").and("have.css", "transition-duration", "0.18s, 0s")
      motion("reduce")
      bar().should("have.css", "transition-duration", "0s")
    })
  })

  describe("printing", () => {
    // Also after a failure, or the tests that follow would run with the print styles.
    afterEach(() => {
      cy.then(() => Cypress.automation("remote:debugger:protocol", { command: "Emulation.setEmulatedMedia", params: { media: "" } }))
    })

    it("is left out of print", () => {
      cy.visit("/")
      scrollTo(600)
      bar().should("be.visible")
      cy.then(() => Cypress.automation("remote:debugger:protocol", { command: "Emulation.setEmulatedMedia", params: { media: "print" } }))
      bar().should("have.css", "display", "none")
    })
  })
})
