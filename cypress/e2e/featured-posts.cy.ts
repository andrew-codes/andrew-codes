const section = (heading: string) => cy.contains("h2", heading).closest("section")

const shownTitles = () =>
  section("Featured Posts")
    .find(".MuiCard-root:visible .MuiTypography-h3")
    .then(($titles) => [...$titles].map((title) => title.textContent ?? ""))

// The markdown version of home lists every post the section picks from, newest first.
const eligibleTitles = () =>
  cy.request("/index.md").then(({ body }) =>
    [
      ...String(body)
        .split("## Featured posts")[1]
        .matchAll(/^- \[(.+?)\]\(/gm),
    ].map(([, title]) => title),
  )

// Makes the first draw take the oldest post, which the prerendered page does not show.
const drawLast = { onBeforeLoad: (win: Cypress.AUTWindow) => cy.stub(win.Math, "random").returns(0.999) }

describe("featured posts on home", () => {
  it("shows three picked posts, newest first, and keeps them for Back", () => {
    eligibleTitles().then((eligible) => {
      cy.visit("/", drawLast)

      shownTitles().then((shown) => {
        expect(shown).to.have.length(Math.min(3, eligible.length))
        expect(shown).to.include(eligible[eligible.length - 1])
        expect(shown).to.deep.eq(eligible.filter((title) => shown.includes(title)))

        section("Latest Posts")
          .find(".MuiTypography-h3")
          .each(($title) => expect(shown).not.to.include($title.text()))

        section("Featured Posts").find(".MuiCard-root:visible a").first().click()
        cy.location("pathname").should("include", "/posts/")
        // A new draw would now take other posts.
        cy.window().then((win) => (win.Math.random as unknown as { returns: (value: number) => void }).returns(0))
        cy.go("back")
        cy.location("pathname").should("eq", "/")
        shownTitles().should("deep.eq", shown)
      })
    })
  })

  it("picks when home is reached from another page", () => {
    eligibleTitles().then((eligible) => {
      cy.visit("/posts", drawLast)
      // The bar with the link home shows once the page is scrolled.
      cy.scrollTo("bottom")
      cy.get("[data-sticky-header][data-shown] a[href='/']").click()
      cy.location("pathname").should("eq", "/")

      shownTitles()
        .should("have.length", Math.min(3, eligible.length))
        .and("include", eligible[eligible.length - 1])
    })
  })

  it("holds the newest three in the page for a visitor without scripts", () => {
    eligibleTitles().then((eligible) => {
      cy.request("/").then(({ body }) => {
        const page = new DOMParser().parseFromString(body, "text/html")
        const list = [...page.querySelectorAll("h2")].find((h2) => h2.textContent === "Featured Posts")!.closest("section")!
        const titles = [...list.querySelectorAll(".MuiCard-root:not([hidden]) .MuiTypography-h3")].map((title) => title.textContent)

        expect(titles).to.deep.eq(eligible.slice(0, 3))
      })
    })
  })
})

export {}
