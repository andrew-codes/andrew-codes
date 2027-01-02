import { showScrollbar } from "../support/scrollbar"
import { setBrowserTextSize } from "../support/text"
import { ANDROID, IPHONE, visitAs, waitForStartup } from "../support/commands"

const WALLET = "Add my card to Apple Wallet"
const SUBS = { iphone: "Keeps my details and links on your phone", mac: "Your iPhone gets it through iCloud" }

const engine = "AppleWebKit/605.1.15 (KHTML, like Gecko)"
const onIPhoneAs = (browser: string) => `Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) ${engine} ${browser}`
const onMacAs = (browser: string) => `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) ${engine} ${browser}`
const MAC = onMacAs("Version/27.0 Safari/605.1.15")

const supported = [
  ["Safari on an iPhone", IPHONE, SUBS.iphone],
  ["Chrome on an iPhone", onIPhoneAs("CriOS/155.0.0.0 Mobile/15E148 Safari/604.1"), SUBS.iphone],
  ["Firefox on an iPhone", onIPhoneAs("FxiOS/150.0 Mobile/15E148 Safari/605.1.15"), SUBS.iphone],
  ["Safari on a Mac", MAC, SUBS.mac],
  ["Chrome on a Mac", onMacAs("Chrome/155.0.0.0 Safari/537.36"), SUBS.mac],
  ["Firefox on a Mac", "Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:150.0) Gecko/20100101 Firefox/150.0", SUBS.mac],
] as const

// Meta's apps name Safari, as real ones do, and are still not offered the card.
const metaApps = [
  ["Instagram on an iPhone", onIPhoneAs("Mobile/15E148 Instagram 400.0.0.0 (iPhone14,5; iOS 18_7) Safari/604.1 IABMV/1")],
  ["Facebook on an iPhone", onIPhoneAs("Mobile/15E148 [FBAN/FBIOS;FBAV/540.0.0] Safari/604.1 IABMV/1")],
] as const

// The last value is the engine's answer on -webkit-touch-callout, which only iOS and iPadOS know.
const unsupported = [
  ["an iPad as a computer", MAC, true],
  ["an iPad as a tablet", `Mozilla/5.0 (iPad; CPU OS 18_7 like Mac OS X) ${engine} Version/27.0 Mobile/15E148 Safari/604.1`, true],
  ["Android", ANDROID, false],
  ["Windows", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/155.0.0.0 Safari/537.36", false],
  ["Linux", "Mozilla/5.0 (X11; Linux x86_64; rv:150.0) Gecko/20100101 Firefox/150.0", false],
  ["an app's browser on an iPhone", onIPhoneAs("Mobile/15E148 LinkedInApp"), true],
  ...metaApps.map(([device, userAgent]) => [device, userAgent, true] as const),
] as const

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
  const rows = ["Read my resume", "Download resume", "LinkedIn", "GitHub", "Save my contact", WALLET, "Contact card"]
  const highlights = () => pane().find("[data-connect-highlights]")
  const HIGHLIGHTS = [
    ["2B+", "microsoft-2020-12"],
    ["6 teams", "atlassian-2025-11"],
    ["4K+", "community-1"],
  ] as const
  const status = () => palette().find('[role="status"]')
  const walletRow = () => palette().find('a[role="option"][href="/andrew-smith.pkpass"]')
  const walletNote = () => palette().contains("p", "Wallet then asks this site for changes to the card.")
  // The line shows exactly when the row does.
  const expectWallet = (listed: boolean) => {
    walletRow().should(listed ? "have.length" : "not.exist", listed ? 1 : undefined)
    if (listed) walletNote().should("exist")
    else palette().should("not.contain.text", "Wallet then asks")
    palette()
      .find('a[href="/privacy/"]')
      .should(listed ? "have.length" : "not.exist", listed ? 1 : undefined)
  }

  // The same device wherever the suite runs, and one the card can be added on.
  beforeEach(() => {
    cy.on("window:before:load", (page) => {
      if (!Object.getOwnPropertyDescriptor(page.navigator, "userAgent")) Object.defineProperty(page.navigator, "userAgent", { value: MAC, configurable: true })
    })
  })

  // PostHog sends JSON as it is, gzipped, or as a base64 form field. Cypress
  // parses the first where the request says it is JSON.
  const readEvents = async (body: unknown): Promise<string> => {
    if (typeof body === "string") return body.startsWith("data=") ? new TextDecoder().decode(Uint8Array.from(atob(decodeURIComponent(body.slice(5))), (char) => char.charCodeAt(0))) : body
    if (!(body instanceof ArrayBuffer)) return JSON.stringify(body)
    const bytes = new Uint8Array(body)
    if (bytes[0] !== 0x1f || bytes[1] !== 0x8b) return new TextDecoder().decode(bytes)
    return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"))).text()
  }

  const openStep = () => {
    cy.get("[data-page-menu]").click()
    palette().contains('[role="option"]', "Connect with me").click()
  }
  const openConnect = () => {
    cy.visit("/")
    openStep()
  }

  it("steps in from Menu's row, with the pane beside the rows, and back out three ways", () => {
    openConnect()
    cy.location("pathname").should("eq", "/")
    chip().should("be.visible")
    box().should("have.attr", "placeholder", "Filter links")
    titles().should("deep.eq", rows)
    palette().find('[role="status"]').should("have.text", "Connect, 7 choices")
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

  it("opens from Connect / Resume, and Tab reaches the pane's cards", () => {
    cy.visit("/")
    waitForStartup()
    cy.contains("a", "Connect / Resume").click()
    cy.location("pathname").should("eq", "/")
    chip().should("be.visible")

    // From the box: Close, the Privacy link under the list, then the first card of the pane. Enter on a link is the link's own.
    box().trigger("keydown", { key: "Tab", force: true })
    cy.focused().should("have.attr", "aria-label", "Close").trigger("keydown", { key: "Tab", force: true })
    cy.focused().should("have.attr", "href", "/privacy/")
    for (const [, entry] of HIGHLIGHTS) {
      cy.focused().trigger("keydown", { key: "Tab", force: true })
      cy.focused().should("have.attr", "href", `/resume#${entry}`)
    }
  })

  it("shows three career highlights under the picture, and no other links there", () => {
    openConnect()

    highlights().should("be.visible").and("contain.text", "Career highlights")
    highlights()
      .find("a")
      .should(($links) => expect(Array.from($links, (link) => link.getAttribute("href"))).to.deep.eq(HIGHLIGHTS.map(([, entry]) => `/resume#${entry}`)))
    pane().find("a").should("have.length", HIGHLIGHTS.length)
    // They stay while the list is filtered.
    box().type("git")
    highlights().should("be.visible")
  })

  for (const [figure, entry] of HIGHLIGHTS) {
    it(`opens the resume at the entry that holds ${figure}, in view`, () => {
      openConnect()
      highlights().contains("a", figure).click()

      palette().should("not.be.visible")
      cy.location("pathname").should("eq", "/resume")
      cy.location("hash").should("eq", `#${entry}`)
      cy.focused().should("have.attr", "id", entry)
      cy.get(`#${entry}`).should(([shown]) => {
        const { top } = shown.getBoundingClientRect()
        // The bars that stay in view: the header once it shows, and the resume's search and PDF.
        for (const bar of shown.ownerDocument.querySelectorAll("[data-sticky-header][data-shown], [data-resume-tools]")) {
          expect(top, "below the bars").to.be.at.least(bar.getBoundingClientRect().bottom - 1)
        }
        expect(top, "in the window").to.be.lessThan(shown.ownerDocument.defaultView!.innerHeight)
      })
    })
  }

  for (const [device, width, height] of [
    ["a phone", 390, 844],
    ["a narrow window", 700, 900],
  ] as const) {
    it(`leaves the career highlights out on ${device}`, () => {
      cy.viewport(width, height)
      openConnect()

      titles().should("deep.eq", rows)
      highlights().should("not.be.visible")
    })
  }

  describe("by touch, in Chromium", { browser: { family: "chromium" } }, () => {
    const touch = (enabled: boolean) => cy.then(() => Cypress.automation("remote:debugger:protocol", { command: "Emulation.setTouchEmulationEnabled", params: { enabled } }))

    afterEach(() => {
      touch(false)
    })

    for (const [device, width, height] of [
      ["a phone on its side", 844, 390],
      ["a large phone on its side", 829, 690],
    ] as const) {
      it(`leaves the career highlights out on ${device}`, () => {
        cy.viewport(width, height)
        touch(true)
        openConnect()

        pane().should("be.visible")
        highlights().should("not.be.visible")
      })
    }
  })

  // Intent: "the resume page should exclude the read my resume in the command
  // palette since you are already reading through my resume".
  it("leaves Read my resume out on the resume page, and starts on the download", () => {
    cy.visit("/resume#connect")

    titles().should("deep.eq", rows.slice(1))
    status().should("have.text", "Connect, 6 choices")
    palette().find('[role="group"]').first().find("p").should("have.text", "Resume")
    palette().find('[role="option"]').first().should("have.attr", "aria-selected", "true").and("have.attr", "download")
    box().type("read")
    palette().should("contain.text", "Nothing matches “read” here")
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

    palette().find('[role="status"]').should("have.text", "Connect, 7 choices")
    cy.wrap(said).should("deep.eq", ["", "Connect, 7 choices"])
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
    palette().contains('[role="option"]', "LinkedIn").should("have.attr", "target", "_blank")
    highlights().find("a").should("have.attr", "target", "_blank")
  })

  for (const name of ["GitHub", WALLET]) {
    it(`counts the opening and one press of ${name}, never the words typed`, () => {
      const sent: string[] = []
      cy.intercept("/afph/**", (request) => {
        return readEvents(request.body).then((events) => {
          sent.push(events)
          request.reply({ statusCode: 200, body: {}, headers: { "server-timing": "cypress" } })
        })
      })
      // PostHog sends nothing for a browser that says it is automated.
      visitAs("/", MAC, (page) => {
        Object.defineProperty(page.navigator, "webdriver", { value: false })
        page.open = () => null
      })
      waitForStartup()
      cy.contains("a", "Connect / Resume").click()
      box().type("zebra{selectall}{backspace}")
      // Kept on this page, so that the events are sent from it.
      palette()
        .find('[role="option"]')
        .contains(name)
        .then(([row]) => row.closest("a")!.addEventListener("click", (event) => event.preventDefault()))
      palette().find('[role="option"]').contains(name).click()

      const events = () => sent.join("\n")
      cy.wrap(null, { timeout: 20000 }).should(() => {
        expect(events().match(/"event":"connect_opened"/g), "openings").to.have.length(1)
        expect(events().match(/"event":"connect_link_used"/g), "links used").to.have.length(1)
        expect(events()).to.contain(`"link":"${name}"`)
      })
      cy.then(() => expect(events()).not.to.contain("zebra"))
    })
  }

  // Intent: "the connect command palette should have an item to add my business
  // card to your digital wallet, if on a supported platform to do so".
  for (const [device, userAgent, sub] of supported) {
    it(`lists the Wallet card once, with its line and no Apple button, in ${device}`, () => {
      visitAs("/#connect", userAgent)

      titles().should("deep.eq", rows)
      walletRow().should("contain.text", WALLET).and("contain.text", sub).and("not.have.attr", "target")
      walletRow().should("not.have.attr", "download")
      expectWallet(true)
      walletNote().find("a").should("have.text", "Privacy").and("have.attr", "target", "_blank")
      walletNote().find("a").invoke("outerHeight").should("be.at.least", 44)
      palette().find('[aria-label="Add to Apple Wallet"]').should("not.exist")
    })
  }

  for (const [device, userAgent, touchCallout] of unsupported) {
    it(`offers no Wallet card, line or space on ${device}`, () => {
      visitAs("/#connect", userAgent, (page) => {
        const supports = page.CSS.supports.bind(page.CSS)
        cy.stub(page.CSS, "supports").callsFake((property: string, value: string) => (property === "-webkit-touch-callout" ? touchCallout : supports(property, value)))
      })

      titles().should(
        "deep.eq",
        rows.filter((title) => title !== WALLET),
      )
      status().should("have.text", "Connect, 6 choices")
      expectWallet(false)
      palette().find('[aria-label="Add to Apple Wallet"]').should("not.exist")
      box().type("wallet")
      expectWallet(false)
      // And in Menu's search of the whole site.
      box().clear().type("{esc}")
      box().type("wallet")
      palette().contains('[role="option"]', "Privacy").should("exist")
      expectWallet(false)
    })
  }

  it("keeps the line with its row through a filter and through Menu's search", () => {
    openConnect()

    box().type("wallet")
    titles().should("deep.eq", [WALLET])
    status().should("have.text", "1 result")
    expectWallet(true)
    box().clear().type("git")
    titles().should("deep.eq", ["GitHub"])
    expectWallet(false)
    box().clear().type("{esc}")
    expectWallet(false)
    box().type("business card")
    palette().contains('[role="group"]', "Commands").should("contain.text", WALLET)
    expectWallet(true)
  })

  for (const path of ["/", "/connect"]) {
    it(`sends Enter's click to the Wallet row, set to open in the same tab, from ${path}`, () => {
      const opened: [string | null, string | null][] = []
      cy.visit(path)
      cy.get("[data-page-menu]").click()
      palette().contains('[role="option"]', "Connect with me").click()
      walletRow().then(([link]) =>
        link.addEventListener("click", (event) => {
          event.preventDefault()
          opened.push([link.getAttribute("href"), link.getAttribute("target")])
        }),
      )

      box().type("{downarrow}{downarrow}{downarrow}{downarrow}{downarrow}{enter}")
      cy.wrap(opened).should("deep.eq", [["/andrew-smith.pkpass", null]])
    })
  }

  describe("in Chromium", { browser: { family: "chromium" } }, () => {
    afterEach(() => {
      setBrowserTextSize(16)
    })

    // Seen first: hidden text can pass every measurement below.
    const expectWhole = (find: () => Cypress.Chainable<JQuery<HTMLElement>>) => {
      find().scrollIntoView()
      find()
        .should("be.visible")
        .and(([shown]) => {
          const { left, right, height } = shown.getBoundingClientRect()
          expect(height, "drawn").to.be.greaterThan(0)
          expect(left).to.be.at.least(0)
          expect(right).to.be.at.most(320)
          expect(shown.scrollWidth, "nothing cut off sideways").to.be.at.most(shown.clientWidth)
          expect(shown.scrollHeight, "nothing cut off below").to.be.at.most(shown.clientHeight)
        })
    }

    const close = () => palette().find('button[aria-label="Close"]')
    const expectCloseBeside = (find: () => Cypress.Chainable<JQuery<HTMLElement>>) =>
      find().then(([chip]) =>
        close()
          .should("be.visible")
          .and(([button]) => {
            const left = chip.getBoundingClientRect()
            const { top, bottom, left: start, right } = button.getBoundingClientRect()
            expect(start, "Close starts after the chip").to.be.at.least(left.right)
            expect(right, "Close ends inside the screen").to.be.at.most(320)
            expect((top + bottom) / 2, "Close is on the chip's line")
              .to.be.greaterThan(left.top)
              .and.lessThan(left.bottom)
          }),
      )

    // Intent: "the chip that leaves Connect and the Filter links placeholder can both be read".
    it("shows the chip and the box's placeholder whole on a 320px screen at 48px text", () => {
      setBrowserTextSize(48)
      cy.viewport(320, 690)
      visitAs("/#connect", IPHONE)

      cy.get("html").should("have.css", "font-size", "48px")
      chip().find("span").should("have.text", "Connect")
      expectWhole(() => chip().find("span"))
      expectCloseBeside(chip)
      box()
        .should("be.visible")
        .and("have.attr", "placeholder", "Filter links")
        .and(([shown]) => {
          const { font, paddingLeft, paddingRight } = shown.ownerDocument.defaultView!.getComputedStyle(shown)
          const { left, right, width } = shown.getBoundingClientRect()
          const pen = shown.ownerDocument.createElement("canvas").getContext("2d")!
          pen.font = font
          expect(left).to.be.at.least(0)
          expect(right).to.be.at.most(320)
          expect(pen.measureText("Filter links").width, "nothing cut off the placeholder").to.be.at.most(width - parseFloat(paddingLeft) - parseFloat(paddingRight))
        })
      // The longest of the other steps' chips.
      box().type("{esc}", { force: true })
      box().type("@", { force: true })
      const longest = () => palette().find('button[aria-label="Leave Recommendations"]')
      expectWhole(() => longest().find("span"))
      expectCloseBeside(longest)
    })

    it("keeps results and the line of keys in reach in a short window at 48px text, and moves the focus as drawn", () => {
      setBrowserTextSize(48)
      cy.viewport(320, 550)
      visitAs("/#connect", MAC)

      box().type("git")
      palette()
        .contains('[role="option"] span > span', "GitHub")
        .should(([title]) => {
          const { top, bottom, left } = title.getBoundingClientRect()
          for (const y of [top + 2, bottom - 2]) expect(title.contains(title.ownerDocument.elementFromPoint(left + 2, y)), `GitHub is in view at ${y}px`).to.equal(true)
        })
      palette().contains("span", "move focus").scrollIntoView()
      palette().contains("span", "move focus").should("be.visible")

      chip().focus()
      for (const next of ["Close", "Filter links"]) {
        cy.focused().trigger("keydown", { key: "Tab", force: true })
        cy.focused().should("have.attr", "aria-label", next)
      }
      cy.focused().trigger("keydown", { key: "Tab", shiftKey: true, force: true })
      cy.focused().should("have.attr", "aria-label", "Close")
    })

    it("keeps the chip, the box and Close on one line at 16px text on a 280px screen beside a scrollbar", () => {
      cy.viewport(280, 640)
      cy.visit("/")
      showScrollbar(17)
      openStep()
      palette().should(([dialog]) => expect(dialog.getBoundingClientRect().width, "the palette beside the scrollbar").to.equal(239))
      palette()
        .find('button[aria-label="Leave Connect"], input, button[aria-label="Close"]')
        .should(($parts) => {
          const centers = Array.from($parts, (part) => part.getBoundingClientRect()).map(({ top, bottom }) => (top + bottom) / 2)
          expect(centers).to.have.length(3)
          expect(Math.max(...centers) - Math.min(...centers), "between their middles").to.be.lessThan(1)
        })
    })

    it("shows every row's second line whole on a 320px screen at 48px text", () => {
      setBrowserTextSize(48)
      cy.viewport(320, 690)
      visitAs("/#connect", IPHONE)

      cy.get("html").should("have.css", "font-size", "48px")
      titles().should("deep.eq", rows)
      rows.forEach((_, index) => expectWhole(() => palette().find('[role="option"]').eq(index).find("small")))
    })

    it("keeps the Wallet row and its line on a 320px screen at 48px text", () => {
      setBrowserTextSize(48)
      cy.viewport(320, 690)
      visitAs("/#connect", IPHONE)

      cy.get("html").should("have.css", "font-size", "48px")
      const expectWalletWhole = () => [walletRow, () => walletRow().find("small"), walletNote].forEach(expectWhole)
      expectWalletWhole()
      // And as a result of Menu's search of the whole site.
      box().type("{esc}", { force: true })
      box().type("wallet", { force: true })
      palette().contains('[role="group"]', "Commands").should("exist")
      expectWalletWhole()
    })
  })
})
