import { setBrowserTextSize } from "../support/text"
import { ANDROID, expectNoSpaceFor, IPHONE, visitAs, waitForStartup } from "../support/commands"

// Intent: "replace the connect with me page with the command capabilities of the
// menu", laid out with "a right side pane with a profile picture, a short blurb".
describe("Connect in Menu", () => {
  const palette = () => cy.get("#command-palette")
  const box = () => palette().find('input[role="combobox"]')
  const chip = () => palette().find('button[aria-label="Leave Connect"]')
  const pane = () => palette().find("[data-connect-pane]")
  const intro = () => palette().find("[data-connect-intro]")
  const titles = () =>
    palette()
      .find('[role="option"]')
      .then(($rows) => Array.from($rows, (row) => row.querySelector("span > span")!.textContent))
  const rows = ["LinkedIn", "GitHub", "Save my contact", "Download resume", "Read the resume", "Contact card"]

  // PostHog sends JSON as it is, gzipped, or as a base64 form field. Cypress
  // parses the first where the request says it is JSON.
  const readEvents = async (body: unknown): Promise<string> => {
    if (typeof body === "string") return body.startsWith("data=") ? new TextDecoder().decode(Uint8Array.from(atob(decodeURIComponent(body.slice(5))), (char) => char.charCodeAt(0))) : body
    if (!(body instanceof ArrayBuffer)) return JSON.stringify(body)
    const bytes = new Uint8Array(body)
    if (bytes[0] !== 0x1f || bytes[1] !== 0x8b) return new TextDecoder().decode(bytes)
    return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"))).text()
  }

  const openConnect = () => {
    cy.visit("/")
    cy.get("[data-page-menu]").click()
    palette().contains('[role="option"]', "Connect with me").click()
  }

  it("steps in from Menu's row, with the pane beside the rows, and back out three ways", () => {
    openConnect()
    cy.location("pathname").should("eq", "/")
    chip().should("be.visible")
    box().should("have.attr", "placeholder", "Filter links")
    titles().should("deep.eq", rows)
    palette().find('[role="status"]').should("have.text", "Connect, 6 choices")
    pane().should("be.visible").and("contain.text", "Andrew Smith").and("contain.text", "Principal Software Engineer")
    pane().find('img[src="/images/andrew-smith.webp"]').should("be.visible")
    intro().should("not.be.visible")

    box().type("{esc}")
    chip().should("not.exist")
    // From Home, the first row, four down to Connect with me.
    box().type("{downarrow}{downarrow}{downarrow}{downarrow}{enter}")
    box().type("{backspace}")
    chip().should("not.exist")
    box().trigger("keydown", { key: "Tab", force: true })
    chip().click()
    chip().should("not.exist")
    palette().should("be.visible")
  })

  it("opens from Connect / Resume, and Tab reaches the pane's links", () => {
    cy.visit("/")
    cy.contains("a", "Connect / Resume").click()
    cy.location("pathname").should("eq", "/")
    chip().should("be.visible")

    // From the box: Close, then the first link of the pane. Enter on a link is the link's own.
    box().trigger("keydown", { key: "Tab", force: true })
    cy.focused().should("have.attr", "aria-label", "Close").trigger("keydown", { key: "Tab", force: true })
    cy.focused().should("have.attr", "href", "https://linkedin.com/in/JamesAndrewSmith")
  })

  it("puts the picture and blurb above the rows on a phone, until words are typed", () => {
    cy.viewport(390, 844)
    openConnect()

    pane().should("not.be.visible")
    intro().should("be.visible").and("contain.text", "I create robust, scalable applications")
    box().type("git")
    intro().should("not.exist")
    titles().should("deep.eq", ["GitHub"])
    box().clear()
    intro().should("be.visible")
  })

  it("opens for #connect on any page, and forgets it on close", () => {
    cy.visit("/posts/devtools#connect")

    chip().should("be.visible")
    palette().find('button[aria-label="Close"]').click()
    palette().should("not.be.visible")
    cy.location("hash").should("eq", "")
    cy.window().then((page) => (page.location.hash = "connect"))
    chip().should("be.visible")
  })

  it("starts the status empty on opening straight into Connect, and fills it once mounted", () => {
    const said: string[] = []
    cy.visit("/#connect", {
      onBeforeLoad: (page) => {
        new page.MutationObserver(() => {
          const status = page.document.querySelector('#command-palette [role="status"]')
          if (status && said.at(-1) !== status.textContent) said.push(status.textContent!)
        }).observe(page.document, { subtree: true, childList: true, characterData: true })
      },
    })

    palette().find('[role="status"]').should("have.text", "Connect, 6 choices")
    cy.wrap(said).should("deep.eq", ["", "Connect, 6 choices"])
  })

  it("steps into Connect when #connect is asked for while Menu is open", () => {
    cy.visit("/")
    cy.get("[data-page-menu]").click()
    palette().should("be.visible")
    cy.window().then((page) => (page.location.hash = "connect"))

    chip().should("be.visible")
    box().type("{esc}")
    chip().should("not.exist")
    palette().should("be.visible")
  })

  it("does not ask for Connect again on going back from a page chosen in it", () => {
    cy.visit("/#connect")
    palette().contains('[role="option"]', "Contact card").click()

    palette().should("not.be.visible")
    cy.location("pathname").should("eq", "/connect")
    // The page's own history: Cypress stalls the next test after cy.go here.
    cy.window().then((page) => page.history.back())
    cy.location("pathname").should("eq", "/")
    cy.location("hash").should("eq", "")
    palette().should("not.be.visible")
  })

  it("filters its links when the site search cannot load", () => {
    cy.intercept("/search-index.json", { statusCode: 500 })
    openConnect()
    box().type("git")

    titles().should("deep.eq", ["GitHub"])
    palette().should("not.contain.text", "Loading search").and("not.contain.text", "Search could not load")
  })

  it("leads to /connect while the scripts have not loaded", () => {
    cy.intercept("**/*.js", { statusCode: 404 })
    cy.visit("/")

    cy.contains("a", "Connect / Resume").should("have.attr", "href", "/connect")
    cy.get("[data-page-menu]").click()
    palette().contains("a", "Connect with me").should("have.attr", "href", "/connect")
  })

  it("opens its links in a new tab on the card page, but for the two files", () => {
    cy.visit("/connect")
    cy.get("[data-page-menu]").click()
    palette().contains('[role="option"]', "Connect with me").click()

    palette().contains('[role="option"]', "Contact card").should("have.attr", "target", "_blank")
    palette().contains('[role="option"]', "Save my contact").should("not.have.attr", "target")
    palette().contains('[role="option"]', "Download resume").should("have.attr", "download")
    pane().contains("a", "Save my contact").should("not.have.attr", "target")
    pane().contains("a", "Connect on LinkedIn").should("have.attr", "target", "_blank")
  })

  it("counts each opening and each link used, never the words typed", () => {
    const sent: string[] = []
    cy.intercept("/afph/**", (request) => {
      return readEvents(request.body).then((events) => {
        sent.push(events)
        request.reply({ statusCode: 200, body: {}, headers: { "server-timing": "cypress" } })
      })
    })
    // PostHog sends nothing for a browser that says it is automated.
    visitAs("/", IPHONE.replace("iPhone; CPU iPhone OS", "Macintosh; Intel Mac OS X"), (page) => {
      Object.defineProperty(page.navigator, "webdriver", { value: false })
      page.open = () => null
    })
    cy.contains("a", "Connect / Resume").click()
    box().type("zebra{selectall}{backspace}")
    // Kept on this page, so that the events are sent from it.
    palette()
      .find('[role="option"]')
      .contains("GitHub")
      .then(([row]) => row.closest("a")!.addEventListener("click", (event) => event.preventDefault()))
    palette().find('[role="option"]').contains("GitHub").click()

    const events = () => sent.join("\n")
    cy.wrap(null, { timeout: 20000 }).should(() => {
      expect(events().match(/"event":"connect_opened"/g), "openings").to.have.length(1)
      expect(events().match(/"event":"connect_link_used"/g), "links used").to.have.length(1)
      expect(events()).to.contain('"link":"GitHub"')
    })
    cy.then(() => expect(events()).not.to.contain("zebra"))
  })

  // Intent: "Andrew codes connect page should include adding my card to users'
  // wallets", on iPhones only, where Connect ends.
  it("ends the list with the Wallet card and what the site keeps, on an iPhone", () => {
    cy.viewport(393, 690)
    visitAs("/#connect", IPHONE)

    palette().find('a[href$=".pkpass"]').scrollIntoView().should("be.visible").next("a").should("have.text", "Privacy").and("have.attr", "href", "/privacy/").and("have.attr", "target", "_blank")
    palette()
      .find('a[href$=".pkpass"]')
      .should(([link]) => {
        const last = Array.from(link.closest("#command-palette")!.querySelectorAll('[role="option"]')).at(-1)!
        expect(link.getBoundingClientRect().top, "after the last row").to.be.at.least(last.getBoundingClientRect().bottom)
      })
  })

  for (const [device, userAgent] of [
    ["Android", ANDROID],
    ["a desktop", undefined],
  ] as const) {
    it(`offers no Wallet card on ${device}`, () => {
      if (userAgent) visitAs("/#connect", userAgent)
      else cy.visit("/#connect")

      waitForStartup()
      chip().should("be.visible")
      expectNoSpaceFor('#command-palette a[href$=".pkpass"]')
      expectNoSpaceFor('#command-palette a[href="/privacy/"]')
    })
  }

  describe("in Chromium", { browser: { family: "chromium" } }, () => {
    afterEach(() => {
      setBrowserTextSize(16)
    })

    it("keeps the Wallet badge on a 320px screen at 48px text", () => {
      setBrowserTextSize(48)
      cy.viewport(320, 690)
      visitAs("/#connect", IPHONE)

      cy.get("html").should("have.css", "font-size", "48px")
      cy.get<SVGSVGElement>('#command-palette [aria-label="Add to Apple Wallet"] svg').should(([badge]) => {
        const { left, right, width, height } = badge.getBoundingClientRect()
        expect(left).to.be.at.least(0)
        expect(right).to.be.at.most(320)
        const artwork = badge.viewBox.baseVal
        expect(width / height, "Apple's proportions").to.be.closeTo(artwork.width / artwork.height, 0.05)
      })
    })
  })
})
