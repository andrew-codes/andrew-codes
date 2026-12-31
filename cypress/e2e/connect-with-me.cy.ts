import { setBrowserTextSize } from "../support/text"
import { ANDROID, IPHONE, visitAs, waitForStartup } from "../support/commands"

describe("connect with me page", () => {
  it("is reachable from the Connect / Resume button on the home page", () => {
    cy.visit("/")

    cy.contains("a", "Connect / Resume").should("have.attr", "href", "/connect-with-me")
    cy.contains("a", "Connect / Resume").click()
    // Cloudflare adds the slash when the browser loads the page itself, as it
    // does for a click that comes before the home page has started.
    cy.location("pathname", { timeout: 20000 }).should("match", /^\/connect-with-me\/?$/)
    cy.contains("h2", "Connect with Me").should("be.visible")
  })

  it("links to LinkedIn and GitHub and offers the resume instead of a connect link", () => {
    cy.visit("/connect-with-me")

    cy.contains("a", "Connect on LinkedIn").should("have.attr", "href", "https://linkedin.com/in/JamesAndrewSmith")
    cy.contains("a", "Follow on GitHub").should("have.attr", "href", "https://github.com/andrew-codes")
    cy.contains("a", "Download Resume").should("not.exist")
    cy.contains("a", "View Resume").should("be.visible").and("have.attr", "target", "_blank")
    cy.contains("a", "View Recommendations").should("have.attr", "href", "/recommendations?priority=featured")
    cy.contains("Connect / Resume").should("not.exist")
  })

  it("does not expose an email, phone, or address", () => {
    cy.visit("/connect-with-me")

    cy.get('a[href^="mailto:"], a[href^="tel:"], address').should("not.exist")
  })

  it("leaves the conference /connect page untouched", () => {
    cy.visit("/connect")

    cy.get('[role="img"][aria-label*="QR code"]').should("be.visible")
    cy.contains("Connect / Resume").should("not.exist")
  })

  // Intent: "Andrew codes connect page should include adding my card to users'
  // wallets", on both connect pages, on iPhones only.
  it("offers the same Wallet card as /connect to an iPhone, at phone width", () => {
    cy.viewport(393, 690)
    visitAs("/connect-with-me", IPHONE)

    cy.get('img[alt="Add to Apple Wallet"]')
      .scrollIntoView()
      .should("be.visible")
      .and(([badge]) => expect((badge as HTMLImageElement).naturalWidth).to.be.greaterThan(0))
      .parent("a")
      .should(([link]) => {
        expect(link.getAttribute("href")).to.eq("/andrew-smith.pkpass")
        expect(link.getBoundingClientRect().width, "only the badge is pressable").to.be.closeTo(link.querySelector("img")!.getBoundingClientRect().width, 1)
      })
    cy.get('img[alt="Add to Apple Wallet"]').should(([badge]) => {
      const image = badge.getBoundingClientRect()
      const list = badge.closest("section")!.querySelector("ul")!.getBoundingClientRect()
      expect(image.top - list.bottom, "clear of the last card").to.be.at.least(12)
      expect((image.left + image.right) / 2, "centered under the cards").to.be.closeTo((list.left + list.right) / 2, 1)
    })
    cy.document().should(({ documentElement }) => {
      expect(documentElement.scrollWidth).to.be.at.most(393)
    })
  })

  // Intent: someone who adds the card from here can read what the site keeps
  // for it, as they can on /connect.
  it("links an iPhone from under the Wallet badge to what the site keeps", () => {
    cy.viewport(393, 690)
    visitAs("/connect-with-me", IPHONE)

    cy.get('a[href$=".pkpass"]')
      .next("a")
      .should("have.text", "Privacy")
      .and("have.attr", "href", "/privacy/")
      .and("have.attr", "target", "_blank")
      .and(([link]) => {
        const privacy = link.getBoundingClientRect()
        const badge = link.previousElementSibling!.getBoundingClientRect()
        expect(privacy.top, "under the badge").to.be.at.least(badge.bottom)
        expect((privacy.left + privacy.right) / 2, "centered with the badge").to.be.closeTo((badge.left + badge.right) / 2, 1)
      })
  })

  for (const [device, userAgent] of [["Android", ANDROID], ["a desktop", undefined]] as const) {
    it(`offers no Wallet card on ${device}`, () => {
      if (userAgent) visitAs("/connect-with-me", userAgent)
      else cy.visit("/connect-with-me")

      // The badge is added once the page has started, so its absence means
      // nothing before that.
      waitForStartup()
      cy.get('a[href$=".pkpass"]').should("not.exist")
      cy.contains("a", "Privacy").should("not.exist")
    })
  }

  // Intent: the badge is readable and reachable whole on a narrow phone with
  // enlarged text, on both pages that show it.
  describe("in Chromium", { browser: { family: "chromium" } }, () => {
    afterEach(() => {
      setBrowserTextSize(16)
    })

    for (const path of ["/connect", "/connect-with-me"]) {
      it(`keeps the Wallet badge on a 320px screen at 48px text on ${path}`, () => {
        setBrowserTextSize(48)
        cy.viewport(320, 690)
        visitAs(path, IPHONE)

        cy.get("html").should("have.css", "font-size", "48px")
        cy.get('img[alt="Add to Apple Wallet"]').should(([badge]) => {
          const { left, right, width, height } = badge.getBoundingClientRect()
          expect(left).to.be.at.least(0)
          expect(right).to.be.at.most(320)
          const artwork = badge as HTMLImageElement
          expect(width / height, "Apple's proportions").to.be.closeTo(artwork.naturalWidth / artwork.naturalHeight, 0.05)
        })
      })
    }
  })
})
