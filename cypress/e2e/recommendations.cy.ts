import { recommendations } from "../../app/data/recommendations"
import { placeColumns, watchColumns, type Watched } from "../../app/libs/recommendations/columns"
import { namesOf } from "../support/accessibility"
import { showScrollbar } from "../support/scrollbar"
import { enlargeText, textLines } from "../support/text"

// Reading the cards in code order: each lies directly under the one before on its side.
const expectColumns = (columns: number) =>
  cy.get(".MuiCard-root[data-recommendation]").should(($cards) => {
    const list = $cards[0].parentElement!.getBoundingClientRect()
    const boxes = $cards.toArray().map((card) => card.getBoundingClientRect())
    const bottoms = [0, 0].map(() => list.top - 16)
    boxes.forEach((box, index) => {
      const wide = columns === 1 || (index === boxes.length - 1 && boxes.length % 2 === 1)
      const side = wide ? 0 : index % 2
      const under = wide ? Math.max(...bottoms) : bottoms[side]
      expect(box.top, `top of card ${index + 1}`).to.be.closeTo(under + 16, 1)
      expect(box.left, `left of card ${index + 1}`).to.be.closeTo(side === 0 ? list.left : list.left + (list.width + 16) / 2, 1)
      expect(box.width, `width of card ${index + 1}`).to.be.closeTo(wide ? list.width : (list.width - 16) / 2, 1)
      for (const taken of wide ? [0, 1] : [side]) bottoms[taken] = box.bottom
    })
    expect(list.bottom, "bottom of the list").to.be.closeTo(Math.max(...bottoms), 1)
  })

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

  it("shows every paragraph of every recommendation, with nothing to press for more", () => {
    cy.visit("/recommendations")

    recommendations.forEach(({ id, paragraphs }) => {
      paragraphs.forEach((paragraph) => cy.get(`[id="${id}"]`).should("contain.text", paragraph))
    })
    cy.get(".MuiCard-root button").should("not.exist")
  })

  // Text that a style cuts off or hides is still in the page, so its box is measured too.
  ;[
    { path: "/", listed: recommendations.filter((recommendation) => recommendation.featured), width: 1440 },
    { path: "/", listed: recommendations.filter((recommendation) => recommendation.featured), width: 390 },
    { path: "/recommendations", listed: recommendations, width: 1440 },
    { path: "/recommendations", listed: recommendations, width: 390 },
  ].forEach(({ path, listed, width }) => {
    it(`draws the whole text of every card of ${path} in a ${width}px window, none of it cut off`, () => {
      cy.viewport(width, 900)
      cy.visit(path)

      listed.forEach(({ id, paragraphs }) => {
        cy.get(`[id="${id}"] .MuiTypography-body-md`).should(($paragraphs) => {
          expect($paragraphs.toArray().map((paragraph) => paragraph.textContent)).to.deep.equal(paragraphs)
          $paragraphs.each((_, paragraph) => {
            expect(Cypress.dom.isVisible(paragraph), "visible").to.equal(true)
            for (let box: HTMLElement | null = paragraph; box && !box.matches("main"); box = box.parentElement) {
              expect(box.scrollHeight, `height of the text of ${id} beside its box`).to.be.at.most(box.clientHeight + 1)
            }
          })
        })
      })
    })
  })

  // Asked for: two close columns, odd cards left and even cards right, each
  // directly under the last, one column on a narrow window.
  ;[
    { path: "/recommendations", width: 1440, columns: 2 },
    { path: "/recommendations?priority=featured", width: 768, columns: 2 },
    { path: "/", width: 1440, columns: 2 },
    { path: "/recommendations", width: 700, columns: 1 },
    { path: "/", width: 390, columns: 1 },
  ].forEach(({ path, width, columns }) => {
    it(`lays the cards of ${path} in ${columns} column(s) in a ${width}px window`, () => {
      cy.viewport(width, 900)
      cy.visit(path)
      expectColumns(columns)
    })
  })

  it("places the cards again when the window narrows and widens", () => {
    cy.viewport(1440, 900)
    cy.visit("/recommendations")
    expectColumns(2)
    cy.viewport(500, 900)
    expectColumns(1)
    cy.viewport(1000, 900)
    expectColumns(2)
  })

  // Asked for: two columns from a 768px window, also where the scrollbar takes part of it.
  it("changes columns at 768px beside a scrollbar that takes up space", { browser: { family: "chromium" } }, () => {
    cy.viewport(768, 900)
    cy.visit("/recommendations")
    showScrollbar(15)
    cy.document().should((page) => expect(page.documentElement.clientWidth).to.equal(753))
    expectColumns(2)
    cy.viewport(767, 900)
    expectColumns(1)
    cy.viewport(768, 900)
    expectColumns(2)
  })

  for (const width of [1440, 390]) {
    it(`keeps the place of a reader who scrolled on from a featured link, through a reload, at ${width}px`, () => {
      cy.viewport(width, 844)
      const settled = () => {
        cy.get(".MuiCard-root h3").first().should("have.text", "Denise Architetto")
        cy.document().its("fonts.status").should("equal", "loaded")
      }
      cy.visit("/recommendations?priority=featured#walker-smith")
      settled()
      cy.get("[data-linked]").should(([card]) => expect(card.getBoundingClientRect().top).to.be.within(63, 65))
      cy.window().then((page) => page.scrollTo({ top: 600, behavior: "instant" }))
      cy.window()
        .its("scrollY")
        .then((left) => {
          cy.reload()
          settled()
          // The page has time to move before it is read.
          cy.wait(500)
          cy.window().its("scrollY").should("be.closeTo", left, 2)
        })
    })
  }

  it("does not bring back a reader who scrolled on when the window narrows", () => {
    cy.viewport(1440, 900)
    cy.visit("/recommendations#walker-smith")
    expectColumns(2)
    cy.window().then((page) => page.scrollBy({ top: 600, behavior: "instant" }))
    cy.viewport(768, 900)
    expectColumns(2)
    cy.wait(500)
    cy.get("#walker-smith").should(([card]) => expect(card.getBoundingClientRect().top).to.be.lessThan(0))
  })

  // The featured order is set after the browser has found the card in the prerendered order.
  it("ends at the card of a shared featured-order link on a phone", () => {
    cy.viewport(390, 844)
    for (const id of ["walker-smith", "maxine-quan", "rick-cabrera"]) {
      cy.visit("/privacy")
      cy.visit(`/recommendations?priority=featured#${id}`, { onBeforeLoad: (page) => page.sessionStorage.clear() })
      cy.get(".MuiCard-root h3").first().should("have.text", "Denise Architetto")
      cy.document().its("fonts.status").should("equal", "loaded")
      cy.wait(500)
      cy.get(`#${id}`).should(([card]) => expect(card.getBoundingClientRect().top).to.be.within(63, 65))
    }
  })

  // Runs `read` on the next page load, before the app's scripts have hydrated it.
  // Registered in the command queue, so that it does not catch an earlier visit.
  const beforeHydration = (read: (page: Window) => void) => cy.then(() => void cy.once("window:before:load", (page) => page.document.addEventListener("DOMContentLoaded", () => read(page))))

  // The browser keeps its own restoration everywhere but where it loses the reader's place.
  // One test for each address: a hosted preview redirects to a trailing slash, and
  // from there Cypress waits forever on a visit that differs only in its anchor.
  for (const [address, expected] of [
    ["/recommendations?priority=featured#walker-smith", "manual"],
    ["/recommendations?priority=featured#nobody", "auto"],
    ["/recommendations?priority=featured-old#walker-smith", "auto"],
    ["/recommendations#walker-smith", "auto"],
    ["/?priority=featured#walker-smith", "auto"],
  ]) {
    it(`leaves the browser's own restoration at ${expected} when ${address} is reloaded`, () => {
      cy.viewport(1440, 900)
      cy.visit(address)
      cy.get(".MuiCard-root h3").should("exist")
      cy.document().its("fonts.status").should("equal", "loaded")
      // Only a hydrated page records its scroll position as it is left.
      cy.wait(500)
      let found = ""
      beforeHydration((page) => (found = page.history.scrollRestoration))
      cy.reload()
      cy.get(".MuiCard-root h3").should(() => expect(found).to.equal(expected))
    })
  }

  it("does not move a reader back who scrolls while a featured link reloads", () => {
    cy.viewport(1440, 900)
    const settled = () => cy.get(".MuiCard-root h3").first().should("have.text", "Denise Architetto")
    cy.visit("/recommendations?priority=featured#walker-smith")
    settled()
    cy.window().then((page) => page.scrollTo({ top: 600, behavior: "instant" }))
    beforeHydration((page) => page.scrollTo({ top: 1500, behavior: "instant" }))
    cy.reload()
    settled()
    cy.wait(500)
    // The new order can carry the place along with the cards, but never back.
    cy.window().its("scrollY").should("not.be.closeTo", 600, 100)
  })

  // Asked for: every published address reaches its own card, which gets a ring.
  it("rings the card that the address names, below the sticky header", () => {
    cy.viewport(1440, 900)
    for (const order of ["", "?priority=featured"]) {
      recommendations.forEach(({ id }) => {
        // Each address is opened as a shared link is: from another page, with no scroll position saved.
        cy.visit("/privacy")
        cy.visit(`/recommendations${order}#${id}`, { onBeforeLoad: (page) => page.sessionStorage.clear() })
        expectColumns(2)
        cy.get("[data-linked]").should("have.length", 1).and("have.attr", "id", id).and("have.css", "outline-style", "solid")
        cy.get("[data-linked]").should(([card]) => {
          const page = card.ownerDocument.documentElement
          const { top, bottom } = card.getBoundingClientRect()
          // The last cards cannot be scrolled up that far.
          if (card.ownerDocument.defaultView!.scrollY + page.clientHeight < page.scrollHeight - 2) expect(top).to.be.within(63, 65)
          else expect(bottom).to.be.at.most(page.clientHeight)
        })
      })
    }
  })

  it("ends at the card of a shared link, and of an old link that opened it", () => {
    cy.viewport(1440, 900)
    for (const address of ["/recommendations#maxine-quan", "/recommendations?open=arun-arivarasan#arun-arivarasan"]) {
      cy.visit(address)
      cy.document().its("fonts.status").should("equal", "loaded")
      cy.get("[data-linked]").should("have.attr", "id", address.split("#")[1])
      cy.get("[data-linked]").should(([card]) => expect(card.getBoundingClientRect().top).to.be.within(63, 65))
      cy.get('[role="dialog"]').should("not.exist")
    }
  })

  // Firefox goes to the card while the page still loads, with the cards in rows. No browser here does, so the test does it.
  it("stays at the card of a link that was reached before the cards were placed", () => {
    cy.viewport(1280, 900)
    cy.visit("/recommendations#denise-architetto")
    expectColumns(2)
    cy.document().its("fonts.status").should("equal", "loaded")
    cy.get(".MuiCard-root[data-recommendation]").then(([first]) => {
      const list: Watched = first.parentElement!
      const card = list.querySelector("#denise-architetto")!
      list.stopColumns!()
      delete list.stopColumns
      list.removeAttribute("data-placed")
      card.scrollIntoView({ behavior: "instant" })
      expect(card.getBoundingClientRect().top, "in rows").to.be.within(63, 65)

      watchColumns(list, placeColumns)
      expect(list.dataset).to.have.property("placed")
      expect(card.getBoundingClientRect().top, "in columns").to.be.within(63, 65)

      // The watcher before had seen the reader leave the link. A new order then put the card where the reader is.
      list.stopColumns!()
      list.stopColumns = () => ({ there: false, back: 100 })
      watchColumns(list, placeColumns)
      expect(card.getBoundingClientRect().top, "after a new order").to.be.within(63, 65)
    })
  })

  it("keeps the author below the sticky header while their text scrolls, unless the window is low", () => {
    const authorTop = (expected: (top: number) => void) => cy.get('[id="darnell-brown"] [data-author]').should(([author]) => expected(author.getBoundingClientRect().top))
    for (const { height, stays } of [
      { height: 700, stays: true },
      { height: 400, stays: false },
    ]) {
      cy.viewport(390, height)
      cy.visit("/recommendations")
      cy.get('[id="darnell-brown"]').then(([card]) => {
        card.ownerDocument.defaultView!.scrollBy({ top: card.getBoundingClientRect().top + 300, behavior: "instant" })
      })
      authorTop((top) => (stays ? expect(top).to.be.within(55, 57) : expect(top).to.be.lessThan(0)))
    }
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

// Asked for: on the home page, a press anywhere on a card opens that
// recommendation on its page, and Back returns.
describe("a recommendation card on the home page", () => {
  const featured = recommendations.filter((recommendation) => recommendation.featured)

  ;[
    { device: "computer", width: 1440 },
    { device: "phone", width: 390 },
  ].forEach(({ device, width }) => {
    // A point of the card, from its top left corner.
    const places: Record<string, (card: HTMLElement) => { x: number; y: number }> = {
      "the name": (card) => middleOf(card, card.querySelector("h3")!),
      "the text": (card) => middleOf(card, card.querySelector(".MuiTypography-body-md")!),
      "the padding": (card) => ({ x: 6, y: card.getBoundingClientRect().height - 6 }),
    }
    const middleOf = (card: HTMLElement, part: Element) => {
      const [box, outer] = [part.getBoundingClientRect(), card.getBoundingClientRect()]
      return { x: box.left - outer.left + Math.min(box.width, 40), y: box.top - outer.top + box.height / 2 }
    }

    ;[...Object.keys(places), "the keyboard"].forEach((way) => {
      it(`opens its own card by ${way} at a ${device}'s width, and Back returns`, () => {
        cy.viewport(width, 2000)
        cy.visit("/")
        // Before React loads, the link loads a page as any link does, and the focus stays at its start. The list's script goes once it has.
        cy.get("[data-recommendation]").parent().siblings("script").should("not.exist")
        featured.forEach(({ id, author }) => {
          if (way === "the keyboard") {
            cy.get(`[id="${id}"] [data-card-link]`).focus()
            cy.press(Cypress.Keyboard.Keys.ENTER)
          } else {
            cy.get(`[id="${id}"]`).then(([card]) => {
              card.scrollIntoView({ behavior: "instant" })
              const { x, y } = places[way](card)
              cy.wrap(card).click(x, y, { scrollBehavior: false })
            })
          }

          cy.location("pathname").should("equal", "/recommendations")
          cy.location("hash").should("equal", `#${id}`)
          cy.get("[data-linked]").should("have.attr", "id", id).and("have.css", "outline-style", "solid")
          cy.focused().should("have.text", author.name).and("match", "h3")
          cy.get("[data-card-link]").should("not.exist")

          cy.go("back")
          cy.location("pathname").should("equal", "/")
          cy.get("[data-card-link]").should("have.length", featured.length)
        })
      })
    })
  })

  it("is reached by Tab, card by card, before its author's LinkedIn link, and shows the focus on the name", () => {
    cy.viewport(1440, 900)
    cy.visit("/")
    cy.contains("section", "Recommendations").contains("a", "View All").focus()
    featured.forEach(({ id, author }) => {
      cy.press(Cypress.Keyboard.Keys.TAB)
      cy.focused().should("have.text", `${author.name}’s recommendation`)
      cy.get(`[id="${id}"] h3`).should("have.css", "outline-style", "solid")
      cy.press(Cypress.Keyboard.Keys.TAB)
      cy.focused().should("have.attr", "aria-label", `${author.name} on LinkedIn (opens in a new tab)`)
    })
  })

  it("leaves a press on the author's LinkedIn link to that link", () => {
    cy.viewport(1440, 900)
    cy.visit("/")
    featured.forEach(({ id }) => {
      cy.get(`[id="${id}"] a[href*="linkedin.com/in/"]`)
        .scrollIntoView()
        .should(([link]) => {
          const box = link.getBoundingClientRect()
          const pressed = link.ownerDocument.elementFromPoint((box.left + box.right) / 2, (box.top + box.bottom) / 2)
          expect(link.contains(pressed)).to.equal(true)
        })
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
        // A home card is a link too.
        const cardLink = path === "/" ? [`${author.name}’s recommendation`] : []
        namesOf("link", `[id="${id}"]`).should("deep.equal", [...cardLink, `${author.name} on LinkedIn (opens in a new tab)`])
      })
    })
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
    ;[
      { width: 280, large: false },
      { width: 320, large: false },
      { width: 390, large: false },
      { width: 390, large: true },
    ].forEach(({ width, large }) => {
      it(`can be pressed anywhere in a 44px square, away from the text, at ${width}px${large ? " with large text" : ""}`, () => {
        cy.viewport(width, 844)
        cy.visit("/recommendations")
        if (large) enlargeText()
        cy.window().should((win) => expect(win.matchMedia("(pointer: coarse)").matches, "touch screen").to.equal(true))

        profiled.forEach(({ id, author }) => {
          namesOf("link", `[id="${id}"]`).should("deep.equal", [`${author.name} on LinkedIn (opens in a new tab)`])
          cy.get(`[id="${id}"]`)
            // As a link to the card does, which leaves the author's line where it rests. Cypress's own command puts the card under the header.
            // Newer browsers return a promise from scrollIntoView, and its result would take the card's place in the next step.
            .then(([card]) => void card.scrollIntoView({ behavior: "instant" }))
            .should(($card) => {
              const [link] = $card.find(profileLink)
              const box = link.getBoundingClientRect()
              expect(box.width, `width of the link of ${id}`).to.be.at.least(44)
              expect(box.height, `height of the link of ${id}`).to.be.at.least(44)
              const middle = { x: (box.left + box.right) / 2, y: (box.top + box.bottom) / 2 }
              // Just inside each edge of the square, because a point on the edge itself can belong to what is next to it.
              for (const [x, y] of [
                [0, 0],
                [-21, -21],
                [21, -21],
                [-21, 21],
                [21, 21],
              ]) {
                const pressed = link.ownerDocument.elementFromPoint(middle.x + x, middle.y + y)
                expect(link.contains(pressed), `${x}, ${y} from the middle of the link of ${id} presses the link`).to.equal(true)
              }
              // The square is as far as it can be pressed, so no words may lie under it.
              for (const words of $card.find("h3, .MuiChip-root, .MuiTypography-body-sm, .MuiTypography-body-md")) {
                for (const line of textLines(words)) {
                  const under = line.left < box.right && line.right > box.left && line.top < box.bottom && line.bottom > box.top
                  expect(under, `"${words.textContent!.slice(0, 20)}" under the link of ${id}`).to.equal(false)
                }
              }
            })
        })
      })
    })

    // Asked for: on a phone the link must not push the recommendation down.
    it("leaves a recommendation as tall, and its text as high up, as one without a link", () => {
      const [{ id }] = profiled
      const layoutWith = (links: number) => {
        // The prerendered page holds the links, so React would not match it once they are gone. A page opened from another one has nothing to match.
        cy.visit("/posts")
        cy.get("[data-page-menu]").click()
        cy.contains('[role="option"]', "Recommendations").click()
        cy.get(".MuiCard-root h3").should("have.length", recommendations.length)
        cy.get(`.MuiCard-root ${profileLink}`).should("have.length", links)
        cy.document().its("fonts.status").should("equal", "loaded")
        cy.get(`[id="${id}"]`).should("be.visible")
        return cy.get<HTMLElement>(".MuiCard-root").then(($boxes) =>
          $boxes.toArray().map((box) => {
            const { top, height } = box.getBoundingClientRect()
            const title = box.querySelector(".MuiTypography-body-sm")!.getBoundingClientRect()
            return `card of ${box.querySelector("h3")!.textContent}: ${height}px tall, title ${title.width}px by ${title.height}px, text at ${box.querySelector(".MuiTypography-body-md")!.getBoundingClientRect().top - top}px`
          }),
        )
      }

      // A cached script never reaches cy.intercept.
      setCacheDisabled(true)
      layoutWith(profiled.length).then((linked) => {
        cy.intercept("/assets/recommendations-*.js", (request) => {
          // With the cache off, Chromium can still ask whether its copy is current. The answer then has no script to change.
          delete request.headers["if-none-match"]
          request.continue((response) => {
            response.body = response.body.replace(/"https:\/\/www\.linkedin\.com\/in\/[^"]+"/g, '""')
          })
        })
        layoutWith(0).then((unlinked) => expect(linked).to.deep.equal(unlinked))
      })
    })
  })
})
