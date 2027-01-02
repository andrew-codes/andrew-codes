import { setBrowserTextSize } from "../support/text"

// Intent: "a share action that can copy the link, share to linkedin and other
// social platforms", "triggered with a share button in the header of the article".
describe("sharing a post", () => {
  const post = "/posts/devtools-declared"
  const address = "https://andrew.codes/posts/devtools-declared/"
  const palette = () => cy.get("#command-palette")
  const box = () => palette().find('input[role="combobox"]')
  const chip = () => palette().find('button[aria-label="Leave Share"]')
  const button = () => cy.get("[data-share-post]")
  const titles = () =>
    palette()
      .find('[role="option"]')
      .then(($rows) => Array.from($rows, (row) => row.querySelector("span > span")!.textContent))
  const places = ["LinkedIn", "Bluesky", "Facebook", "Hacker News", "Mastodon", "Reddit", "Threads", "X", "Email"]

  it("opens Share from the header's button, with the way back to Menu, and returns the focus", () => {
    cy.visit(post)
    button().should("have.text", "Share").and("have.attr", "aria-label", "Share this post").click()

    chip().should("be.visible")
    titles().should("deep.eq", ["Copy link", ...places])
    palette()
      .contains("a", "LinkedIn")
      .should("have.attr", "href", `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(address)}`)
      .and("have.attr", "target", "_blank")
      .and("have.attr", "rel", "noopener noreferrer")
    palette().contains("a", "Email").should("not.have.attr", "target")
    box().type("{backspace}")
    chip().should("not.exist")
    titles().should("include", "Share this post…")
    box().type("{esc}")
    palette().should("not.be.visible")
    button().should("be.focused")
  })

  it("copies the canonical link from Menu's row", () => {
    cy.visit(post)
    cy.window().then((page) => cy.stub(page.navigator.clipboard, "writeText").as("copied").resolves())
    cy.get("[data-page-menu]").click()
    palette().contains('[role="option"]', "Share this post…").click()
    palette().contains('[role="option"]', "Copy link").click()

    cy.get("@copied").should("have.been.calledOnceWith", address)
    palette().should("not.be.visible")
    cy.get("[data-palette-message]").should("have.text", "Copied andrew.codes/posts/devtools-declared/")
  })

  // More apps is for a touch screen with a share sheet, which is stood in for here.
  for (const { name, message } of [
    { name: "AbortError", message: "" },
    { name: "NotAllowedError", message: "Could not share. Try Copy link or another place" },
  ]) {
    it(`says ${message ? "what to try" : "nothing"} when the share sheet ends in ${name}`, () => {
      cy.visit(post, {
        onBeforeLoad: (page) => {
          const match = page.matchMedia.bind(page)
          page.matchMedia = (query) => (query === "(pointer: coarse)" ? ({ matches: true, addEventListener() {}, removeEventListener() {} } as unknown as MediaQueryList) : match(query))
          Object.defineProperty(page.navigator, "share", { value: () => Promise.reject(new page.DOMException("", name)) })
        },
      })
      button().click()
      palette().contains('[role="option"]', "More apps…").click()

      palette().should("not.be.visible")
      // Long enough for the refusal to arrive, well inside the 3 seconds the message stays.
      cy.wait(300)
      // Read once: a retry would wait until a wrong message had gone.
      cy.get("[data-palette-message]").then(($message) => expect($message.text()).to.equal(message))
    })
  }

  describe("in Chromium", { browser: { family: "chromium" } }, () => {
    afterEach(() => {
      setBrowserTextSize(16)
    })

    it("puts the button under the title when a computer's text is doubled", () => {
      cy.viewport(1280, 800)
      setBrowserTextSize(32)
      cy.visit(post)

      cy.get("html").should("have.css", "font-size", "32px")
      button().should(([share]) => {
        const title = share.closest("header")!.querySelector("h2")!
        expect(share.getBoundingClientRect().top).to.be.at.least(title.getBoundingClientRect().bottom)
      })
    })
  })

  it("lists the places first in the plain Menu while the scripts have not loaded", () => {
    cy.intercept("**/*.js", { statusCode: 404 })
    cy.visit(post)
    button().click()

    palette()
      .find("li a")
      .then(($links) => Array.from($links, (link) => link.querySelector(":scope > span")!.textContent))
      .should("deep.eq", [...places, "Home", "Posts", "Recommendations", "Resume", "Connect with me"])
  })
})
