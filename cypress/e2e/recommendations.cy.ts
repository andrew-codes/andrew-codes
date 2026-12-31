import { recommendations } from "../../app/data/recommendations"
import { namesOf } from "../support/accessibility"

describe("recommendations page", () => {
  it("lists all 10 recommendations, each with a photo, name, employer, title, and summary", () => {
    cy.visit("/recommendations")

    cy.contains("h2", "Recommendations")
      .closest("section")
      .find(".MuiCard-root")
      .should("have.length", 10)
      .each(($card) => {
        cy.wrap($card).within(() => {
          cy.get(".MuiAvatar-img").should("have.attr", "alt").and("not.be.empty")
          cy.get(".MuiTypography-h3").invoke("text").should("not.be.empty")
          cy.get(".MuiChip-label").invoke("text").should("not.be.empty")
          cy.get(".MuiTypography-body-sm").invoke("text").should("not.be.empty")
          cy.get(".MuiTypography-body-md").first().invoke("text").should("not.be.empty")
        })
      })
  })

  it("puts the featured recommendations last by default and first with ?priority=featured", () => {
    cy.visit("/recommendations")
    cy.get(".MuiCard-root h3").first().should("have.text", "Keith Gargano")
    cy.get(".MuiCard-root h3").last().should("have.text", "Darnell Brown")

    cy.visit("/recommendations?priority=featured")
    cy.get(".MuiCard-root h3").first().should("have.text", "Denise Architetto")
  })

  it("opens the full recommendation from Read more", () => {
    cy.visit("/recommendations")

    cy.contains(".MuiCard-root", "Russell Thatcher").contains("button", "Read more").click()
    cy.get('[role="dialog"]').should("contain.text", "Russell Thatcher").and("contain.text", "top tier consultant")
    namesOf("dialog").should("deep.equal", ["Russell Thatcher"])
  })

  // The button shows only an icon, so a screen reader has nothing else to call it by.
  it("names the button that closes a full recommendation", () => {
    cy.visit("/recommendations")

    cy.contains(".MuiCard-root", "Russell Thatcher").contains("button", "Read more").click()
    cy.get('[role="dialog"] button').should("be.visible")
    namesOf("button").should("deep.equal", ["Close"])
    cy.get('[role="dialog"] button').click()
    cy.get('[role="dialog"]').should("not.exist")
  })

  it("publishes one Review per recommendation as JSON-LD", () => {
    cy.visit("/recommendations")

    cy.get('script[type="application/ld+json"]')
      .first()
      .then(($script) => {
        const jsonLd = JSON.parse($script.text())
        expect(jsonLd["@graph"]).to.have.length(10)
        expect(jsonLd["@graph"][0]).to.include({ "@type": "Review", "@id": "https://andrew.codes/recommendations#denise-architetto" })
        expect(jsonLd["@graph"][0].author).to.include({ name: "Denise Architetto" })
        expect(jsonLd["@graph"][0].author.worksFor).to.include({ name: "Microsoft" })
      })
  })
})

// Asked for: each recommendation links to its author's LinkedIn profile, on every page that shows one.
describe("LinkedIn profile of each author", () => {
  const profileLink = 'a[href*="linkedin.com/in/"]'
  const profiled = recommendations.filter(({ author }) => author.linkedIn)
  const featured = profiled.filter((recommendation) => recommendation.featured)

  ;[
    { path: "/", listed: featured },
    { path: "/recommendations", listed: profiled },
    { path: "/recommendations?priority=featured", listed: profiled },
  ].forEach(({ path, listed }) => {
    it(`is linked from each card of ${path}, by a link that names the author`, () => {
      cy.visit(path)

      cy.get(`.MuiCard-root ${profileLink}`).should("have.length", listed.length)
      listed.forEach(({ id, author }) => {
        cy.get(`[id="${id}"] ${profileLink}`).should("have.length", 1).and("have.attr", "href", author.linkedIn).and("have.attr", "target", "_blank")
        namesOf("link", `[id="${id}"]`).should("deep.equal", [`${author.name} on LinkedIn (opens in a new tab)`])
      })
    })
  })

  it("is linked once from the full recommendation", () => {
    const [{ id, author }] = profiled
    cy.visit("/recommendations")

    cy.get(`[id="${id}"]`).contains("button", "Read more").click()
    cy.get(`[role="dialog"] ${profileLink}`).should("have.length", 1).and("be.visible").and("have.attr", "href", author.linkedIn)
    namesOf("link", '[role="dialog"]').should("deep.equal", [`${author.name} on LinkedIn (opens in a new tab)`])
  })

  describe("on a phone", () => {
    const setTouch = (enabled: boolean) => cy.then(() => Cypress.automation("remote:debugger:protocol", { command: "Emulation.setTouchEmulationEnabled", params: { enabled } }))
    const setCacheDisabled = (cacheDisabled: boolean) => cy.then(() => Cypress.automation("remote:debugger:protocol", { command: "Network.setCacheDisabled", params: { cacheDisabled } }))

    beforeEach(() => {
      cy.viewport(390, 844)
      setTouch(true)
    })
    afterEach(() => {
      setTouch(false)
      setCacheDisabled(false)
    })

    it("can be pressed anywhere in a 44px square, away from the text and Read more", () => {
      cy.visit("/recommendations")
      cy.window().should((win) => expect(win.matchMedia("(pointer: coarse)").matches, "touch screen").to.equal(true))

      profiled.forEach(({ id, author }) => {
        namesOf("link", `[id="${id}"]`).should("deep.equal", [`${author.name} on LinkedIn (opens in a new tab)`])
        cy.get(`[id="${id}"]`)
          .scrollIntoView()
          .should(($card) => {
            const [link] = $card.find<HTMLElement>(profileLink)
            const box = link.getBoundingClientRect()
            expect(box.width, `width of the link of ${id}`).to.be.at.least(44)
            expect(box.height, `height of the link of ${id}`).to.be.at.least(44)
            const middle = { x: (box.left + box.right) / 2, y: (box.top + box.bottom) / 2 }
            // Just inside each edge of the square, because a point on the edge itself can belong to what is next to it.
            for (const [x, y] of [[0, 0], [-21, -21], [21, -21], [-21, 21], [21, 21]]) {
              const pressed = link.ownerDocument.elementFromPoint(middle.x + x, middle.y + y)
              expect(link.contains(pressed), `${x}, ${y} from the middle of the link of ${id} presses the link`).to.equal(true)
            }
            // Chrome follows a link up to 16px away from the middle of a fingertip.
            for (const beside of $card.find<HTMLElement>('h3, .MuiTypography-body-sm, .MuiTypography-body-md, button:contains("Read more")')) {
              expect(beside.getBoundingClientRect().left - box.right, `gap between the link and "${beside.textContent!.slice(0, 20)}" of ${id}`).to.be.at.least(16)
            }
          })
      })
    })

    // Asked for: on a phone the link must not push the recommendation down.
    it("leaves a recommendation as tall, and its text as high up, as one without a link", () => {
      const [{ id }] = profiled
      const layoutWith = (links: number) => {
        // The prerendered page holds the links, so React would not match it once they are gone. A page opened from another one has nothing to match.
        cy.visit("/connect-with-me")
        cy.contains("button", "Menu").find("kbd").should("be.visible")
        cy.contains("button", "Menu").click()
        cy.contains('[role="option"]', "Recommendations").click()
        cy.get(".MuiCard-root h3").should("have.length", recommendations.length)
        cy.get(`.MuiCard-root ${profileLink}`).should("have.length", links)
        cy.document().its("fonts.status").should("equal", "loaded")
        cy.get(`[id="${id}"]`).contains("button", "Read more").click()
        cy.get('[role="dialog"]').should("be.visible")
        return cy.get<HTMLElement>('.MuiCard-root, [role="dialog"]').then(($boxes) =>
          $boxes.toArray().map((box) => {
            const { top, height } = box.getBoundingClientRect()
            return `${box.role ?? "card"} of ${box.querySelector("h3")!.textContent}: ${height}px tall, text at ${box.querySelector(".MuiTypography-body-md")!.getBoundingClientRect().top - top}px`
          }),
        )
      }

      // A cached script never reaches cy.intercept.
      setCacheDisabled(true)
      layoutWith(profiled.length).then((linked) => {
        cy.intercept("/assets/recommendations-*.js", (request) =>
          request.continue((response) => {
            response.body = response.body.replace(/"https:\/\/www\.linkedin\.com\/in\/[^"]+"/g, '""')
          }),
        )
        layoutWith(0).then((unlinked) => expect(linked).to.deep.equal(unlinked))
      })
    })
  })
})
