// Asked for: every post ends with "Read next" and one or two post cards, two in a row from 600px wide and stacked below, left out in print, with the same links in the post's markdown twin.

import { drawnTexts, enlargeText } from "../support/text"

const section = () => cy.get('section[aria-labelledby="read-next"]')

const boxes = () =>
  section()
    .find(".MuiCard-root")
    .then(($cards) => $cards.toArray().map((card) => card.getBoundingClientRect()))

const postPaths = () =>
  cy.request("/sitemap.xml").then((response) => {
    const paths = Array.from((response.body as string).matchAll(/<loc>([^<]+)<\/loc>/g), ([, url]) => new URL(url).pathname.replace(/\/$/, ""))
    const posts = paths.filter((path) => path.startsWith("/posts/"))
    expect(posts, "posts in the sitemap").to.include.members(["/posts/backroom", "/posts/guest-presence-detection"])
    return posts
  })

describe("the end of a post", () => {
  it("has one or two other posts to read next on every post, the same ones as its markdown twin", () => {
    postPaths().then((paths) => {
      paths.forEach((path) => {
        cy.request(`${path}.md`).then((response) => {
          // The last such heading: an article may have a "Read next" heading of its own. A description can run over several lines, so only the links are read.
          const body = response.body as string
          const list = body.slice(body.lastIndexOf("\n## Read next\n"))
          expect(list.endsWith("\n\n[All posts](https://andrew.codes/posts.md)\n"), `${path}.md ends with the footer`).to.equal(true)
          const twin = Array.from(list.matchAll(/^- \[[^\]]*\]\(https:\/\/andrew\.codes(\/posts\/[^)]+)\.md\)/gm), ([, target]) => target)
          expect(twin.length, `next reads in ${path}.md`).to.be.within(1, 2)
          expect(twin, `next reads of ${path}`).not.to.include(path)

          cy.visit(path)
          section().find("h2").should("have.text", "Read next")
          section()
            .find(".MuiCardContent-root a")
            .should(($links) => {
              expect($links.toArray().map((link) => link.getAttribute("href"))).to.deep.equal(twin)
            })
        })
      })
    })
  })

  // Posts end in a paragraph, a list, a table or a linked picture, and each brings a margin of its own.
  it("starts 48px below the end of every post", () => {
    postPaths().then((paths) => {
      paths.forEach((path) => {
        cy.visit(path)
        section().should(([next]) => {
          const body = next.parentElement!.querySelector("article header + div")!
          // A picture loads after the page, and the gap is measured below it.
          body.querySelectorAll("img").forEach((picture) => expect(picture.complete, `${picture.src} loaded`).to.equal(true))
          expect(next.getBoundingClientRect().top - body.lastElementChild!.getBoundingClientRect().bottom, `gap on ${path}`).to.be.closeTo(48, 0.5)
        })
      })
    })
  })

  it("opens the post on a card that is clicked, at its top, and lists all posts from its link", () => {
    cy.visit("/posts/devtools-declared")
    section()
      .find(".MuiCardContent-root a")
      .first()
      .then(([link]) => {
        const href = link.getAttribute("href")!
        const title = link.textContent!
        cy.wrap(link).click()
        cy.location("pathname").should("eq", href)
        cy.get("article header h2").should("have.text", title)
        cy.window().its("scrollY").should("eq", 0)
      })
    section().contains("a", "All posts").click()
    cy.location("pathname").should("eq", "/posts")
  })
  ;[
    { width: 390, columns: 1 },
    { width: 599, columns: 1 },
    { width: 600, columns: 2 },
    { width: 1280, columns: 2 },
  ].forEach(({ width, columns }) => {
    it(`shows two cards in ${columns} column${columns > 1 ? "s" : ""} on a ${width}px wide screen`, () => {
      cy.viewport(width, 844)
      cy.visit("/posts/devtools-declared")
      boxes().should((cards) => {
        expect(cards).to.have.length(2)
        expect(new Set(cards.map((card) => Math.round(card.left))).size).to.equal(columns)
        expect(new Set(cards.map((card) => Math.round(card.top))).size).to.equal(3 - columns)
        cards.forEach((card) => expect(card.width).to.be.closeTo(cards[0].width, 0.5))
      })
    })
  })

  it("gives a single card the full width of the text", () => {
    cy.viewport(1280, 844)
    cy.visit("/posts/guest-presence-detection")
    section().then(([next]) => {
      boxes().should((cards) => {
        expect(cards).to.have.length(1)
        expect(cards[0].width).to.be.closeTo(next.getBoundingClientRect().width, 0.5)
        expect(cards[0].width).to.equal(760)
      })
    })
  })

  // 600px is where the cards first share a row, so they are narrowest beside each other there.
  ;[390, 600].forEach((width) => {
    it(`keeps the text of every card inside it at 200% text on a ${width}px wide screen`, () => {
      cy.viewport(width, 844)
      postPaths().then((paths) => {
        paths.forEach((path) => {
          cy.visit(path)
          enlargeText()
          section()
            .find(".MuiCard-root")
            .should(($cards) => {
              $cards.each((_, card) => {
                const { left, right } = card.getBoundingClientRect()
                // Read more ends with the post's title, which is clipped on screen but which screen readers still read.
                const texts = drawnTexts(card).filter(({ text }) => getComputedStyle(text.parentElement!).clip !== "rect(0px, 0px, 0px, 0px)")
                expect(getComputedStyle(card.querySelector("time")!).fontSize, "enlarged text").to.equal("24px")
                texts.forEach((line) => {
                  expect(line.left, `left edge of "${line.text.data}" in a card on ${path}`).to.be.at.least(left - 0.5)
                  expect(line.right, `right edge of "${line.text.data}" in a card on ${path}`).to.be.at.most(right + 0.5)
                })
              })
              const page = $cards[0].ownerDocument.documentElement
              expect(page.scrollWidth, `width ${path} scrolls to`).to.be.at.most(width)
            })
        })
      })
    })
  })

  // Only Chromium can be told to render as it prints.
  describe("a printed post", { browser: { family: "chromium" } }, () => {
    // Also after a failure, or the tests that follow would run with the print styles.
    afterEach(() => {
      cy.then(() => Cypress.automation("remote:debugger:protocol", { command: "Emulation.setEmulatedMedia", params: { media: "" } }))
    })

    it("is left out of a printed post", () => {
      cy.visit("/posts/devtools-declared")
      section().should("be.visible")
      cy.then(() => Cypress.automation("remote:debugger:protocol", { command: "Emulation.setEmulatedMedia", params: { media: "print" } }))
      section().should("not.be.visible")
    })
  })
})
