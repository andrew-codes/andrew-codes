// Asked for: every post ends with "Read next" and one or two post cards, two in a row from 600px wide and stacked below, left out in print, with the same links in the post's markdown twin.

const section = () => cy.get('section[aria-labelledby="read-next"]')

const boxes = () => section().find(".MuiCard-root").then(($cards) => $cards.toArray().map((card) => card.getBoundingClientRect()))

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
          const [, list = ""] = (response.body as string).split("\n## Read next\n")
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

  it("starts 48px below the last line", () => {
    cy.visit("/posts/devtools-declared")
    cy.contains("article p", "That is the next post.").then(([line]) => {
      section().should(([next]) => {
        expect(next.getBoundingClientRect().top - line.getBoundingClientRect().bottom).to.be.closeTo(48, 0.5)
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

  // Only Chromium can be told to render as it prints.
  it("is left out of a printed post", { browser: { family: "chromium" } }, () => {
    cy.visit("/posts/devtools-declared")
    section().should("be.visible")
    cy.then(() => Cypress.automation("remote:debugger:protocol", { command: "Emulation.setEmulatedMedia", params: { media: "print" } }))
    section().should("not.be.visible")
    cy.then(() => Cypress.automation("remote:debugger:protocol", { command: "Emulation.setEmulatedMedia", params: { media: "" } }))
  })
})
