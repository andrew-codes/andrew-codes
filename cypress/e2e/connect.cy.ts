import { showScrollbar } from "../support/scrollbar"
import { setBrowserTextSize } from "../support/text"
import { ANDROID, expectNoSpaceFor, IPHONE, visitAs, waitForStartup } from "../support/commands"

describe("connect page", () => {
  const labels = ["Save my contact", "LinkedIn", "GitHub", "Resume", "Menu"]
  const buttons = () => cy.get("h1").parent().find(".MuiButton-root")
  const boxes = ($buttons: JQuery<HTMLElement>) => Array.from($buttons, (button) => button.getBoundingClientRect())

  // Intent: the whole card, QR code included, is on one phone screen: the
  // contact button across it, then two rows of two equal buttons, then Apple's
  // Wallet badge, which only iPhones are shown.
  it("fits the card on an iPhone screen without scrolling, with the Wallet badge", () => {
    cy.viewport(393, 690)
    visitAs("/connect", IPHONE)

    cy.contains("h1", "Andrew Smith").should("be.visible")
    cy.contains("Principal Software Engineer").should("be.visible")
    cy.get('[role="img"][aria-label*="QR code"]').should("be.visible").find("svg").should("exist")
    buttons().should(($buttons) => {
      expect(Array.from($buttons, (button) => button.innerText)).to.deep.eq(labels)
      const [save, linkedin, github, resume, menu] = boxes($buttons)
      for (const box of boxes($buttons)) expect(box.height).to.be.at.least(44)
      for (const [left, right] of [
        [linkedin, github],
        [resume, menu],
      ]) {
        expect(right.top, "the pair shares a row").to.eq(left.top)
        expect(right.width).to.be.closeTo(left.width, 1)
        expect(right.left - left.right, "gap in a row").to.be.closeTo(12, 1)
        expect(left.left).to.be.closeTo(save.left, 1)
        expect(right.right).to.be.closeTo(save.right, 1)
      }
      expect(linkedin.top - save.bottom, "gap between rows").to.be.closeTo(12, 1)
      expect(resume.top - linkedin.bottom, "gap between rows").to.be.closeTo(12, 1)
    })
    buttons().each(($button) => cy.wrap($button).should("have.css", "font-size", "16px"))
    cy.get('[aria-label="Add to Apple Wallet"] svg').should("be.visible")
    cy.document().should(({ documentElement }) => {
      expect(documentElement.scrollHeight).to.be.at.most(690)
      expect(documentElement.scrollWidth).to.be.at.most(393)
    })
  })

  const expectPairsInOneRow = () => {
    buttons().should(($buttons) => {
      for (const button of $buttons) expect(button.scrollWidth, button.innerText).to.be.at.most(button.clientWidth)
      const [, linkedin, github, resume, menu] = boxes($buttons)
      expect(github.top, "the profiles share a row").to.eq(linkedin.top)
      expect(menu.top, "the resume and Menu share a row").to.eq(resume.top)
      for (const box of boxes($buttons)) expect(box.height, "one line of text").to.eq(44)
    })
    cy.document().should(({ documentElement }) => {
      expect(documentElement.scrollWidth).to.be.at.most(documentElement.clientWidth)
    })
  }

  it("keeps each pair in one row on a 320px wide phone without scrolling sideways", () => {
    cy.viewport(320, 690)
    cy.visit("/connect")

    expectPairsInOneRow()
  })

  describe("in Chromium", { browser: { family: "chromium" } }, () => {
    const setTouch = (enabled: boolean) => cy.then(() => Cypress.automation("remote:debugger:protocol", { command: "Emulation.setTouchEmulationEnabled", params: { enabled } }))

    afterEach(() => {
      setBrowserTextSize(16)
      setTouch(false)
    })

    // Measures the link's area by what is under each row of pixels, and presses
    // nothing. A few points would also pass on a shorter area, or on one that
    // reaches what is above the link.
    it("gives the Privacy link an area of 44px from its top down in touch mode, and of its text alone in mouse mode", () => {
      const expectRowsFromTheTop = (count: number) =>
        cy.contains("a", "Privacy").should(([link]) => {
          const { left, top, width } = link.getBoundingClientRect()
          const rows = Array.from({ length: 120 }, (_, row) => row - 40).filter((row) => link.contains(link.ownerDocument.elementFromPoint(left + width / 2, Math.round(top) + row)))
          expect(rows, "rows with the link under them, from its top").to.deep.eq(Array.from({ length: count }, (_, row) => row))
        })
      cy.viewport(393, 690)
      visitAs("/connect", IPHONE)
      waitForStartup()
      // A row that is only partly the link's counts too, so the link is moved to start on a whole one.
      cy.contains("a", "Privacy").then(([link]) => {
        const { top } = link.getBoundingClientRect()
        link.parentElement!.style.transform = `translateY(${Math.ceil(top) - top}px)`
      })

      expectRowsFromTheTop(21)
      setTouch(true)
      expectRowsFromTheTop(44)
    })

    // A scrollbar that takes up width squeezes the pairs. One is forced, since a
    // browser may lay its own over the page. 17px is the widest of the common ones.
    it("keeps each pair in one row at 320px wide beside a scrollbar", () => {
      cy.viewport(320, 690)
      cy.visit("/connect")
      showScrollbar(17)

      cy.document().should(({ documentElement }) => {
        expect(documentElement.clientWidth, "the scrollbar takes space").to.eq(303)
      })
      expectPairsInOneRow()
    })

    // Intent: two pairs, at any text size that leaves room for a pair.
    it("keeps two pairs when the browser's text is 48px", () => {
      setBrowserTextSize(48)
      cy.viewport(1150, 690)
      cy.visit("/connect")

      cy.get("html").should("have.css", "font-size", "48px")
      buttons().should(($buttons) => {
        const [, linkedin, github, resume, menu] = boxes($buttons)
        expect(github.top, "the profiles share a row").to.eq(linkedin.top)
        expect(menu.top, "the resume and Menu share a row").to.eq(resume.top)
        expect(resume.top, "the second pair is below the first").to.be.greaterThan(linkedin.top)
      })
    })
  })

  // Intent: pressing a button leaves the card open for the next one. The contact
  // button is left out: the browser saves its file from this tab. Each link is
  // sent to a local page first, so no press leaves the site under test: a link
  // that lost its new tab would take the card there.
  it("keeps the card open after each profile and resume button is pressed", () => {
    cy.visit("/connect")

    buttons().should("have.length", labels.length)
    labels.slice(1, -1).forEach((label) => {
      cy.contains("a", label).invoke("attr", "href", "/robots.txt").click()
      // A navigation in this tab would have started by now.
      cy.location("pathname").should("match", /^\/connect\/?$/)
      cy.contains("h1", "Andrew Smith").should("be.visible")
    })
  })

  // Intent: Menu takes the old posts button's place, and what it leads to opens
  // in a new tab too.
  it("opens the menu from the card, with every page in a new tab", () => {
    cy.visit("/connect")

    buttons().contains("Menu").click()
    cy.get("#command-palette").should("be.visible")
    // The download saves a file and leaves the page where it is.
    cy.get('#command-palette [role="option"][href]:not([download])').should(($links) => {
      expect(Array.from($links, (link) => link.getAttribute("target"))).to.deep.eq(Array($links.length).fill("_blank"))
    })
    cy.get('#command-palette [role="option"]').contains("Posts").invoke("attr", "href", "/robots.txt")
    cy.get('#command-palette [role="option"]').contains("Posts").click()
    cy.get("#command-palette").should("not.be.visible")
    cy.location("pathname").should("match", /^\/connect\/?$/)
  })

  it("links to a resume PDF that exists", () => {
    cy.visit("/connect")

    cy.contains("a", "Resume")
      .invoke("attr", "href")
      .then((href) => cy.request(href!))
      .its("headers.content-type")
      .should("contain", "application/pdf")
  })

  // Intent: someone who adds the card to Apple Wallet can read, from here, what
  // the site keeps for it, and what it keeps about visits.
  it("links to a page that says what the site keeps", () => {
    cy.viewport(393, 690)
    cy.visit("/connect")

    cy.contains("a", "Privacy").should(($link) => {
      const [link] = $link.toArray().map((element) => element.getBoundingClientRect())
      const [label] = $link
        .prev()
        .toArray()
        .map((element) => element.getBoundingClientRect())
      expect(link.top, "the link shares a row with the words before it").to.eq(label.top)
      expect(link.left - label.right, "gap before the link").to.be.at.least(16)
    })
    cy.contains("a", "Privacy")
      .invoke("attr", "href")
      .then((href) => cy.visit(href!))
    cy.get("h1").should("have.text", "Privacy")
    cy.contains("h2", "My card in Apple Wallet").should("be.visible")
    cy.contains("h2", "Visits to this site").should("be.visible")
  })

  it("offers no Wallet card on Android", () => {
    visitAs("/connect", ANDROID)

    waitForStartup()
    expectNoSpaceFor('a[href$=".pkpass"]')
  })

  it("offers no Wallet card on a desktop", () => {
    cy.visit("/connect")

    waitForStartup()
    expectNoSpaceFor('a[href$=".pkpass"]')
  })

  // The unit tests check the committed card's words and signature, so the badge
  // has to serve those exact bytes.
  it("serves the signed card file the badge links to", () => {
    visitAs("/connect", IPHONE)

    cy.get('[aria-label="Add to Apple Wallet"]')
      .parent("a")
      .invoke("attr", "href")
      .then((href) => {
        cy.readFile(`app/public${href}`, "binary").then((committed) => {
          // Compared to a boolean: a mismatch of two archives this size would print both.
          cy.request({ url: href!, encoding: "binary" }).then(({ body }) => expect(body === committed, "the served bytes are the committed card's").to.eq(true))
        })
      })
  })

  it("serves the contact file its button links to", () => {
    cy.visit("/connect")

    cy.contains("a", "Save my contact")
      .invoke("attr", "href")
      .then((href) => cy.request(href!))
      .its("body")
      .should("contain", "FN:Andrew Smith")
  })
})
