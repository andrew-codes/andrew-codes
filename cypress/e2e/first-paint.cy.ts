import { ANDROID, IPHONE, visitAs, waitForStartup } from "../support/commands"

// Intent: "When I load the connect page the Apple wallet add button loads a
// little later and causes a layout jitter." On an iPhone the badge is in its
// place before any of the page's scripts run, and nothing moves when they do. No
// other device is shown it, not even for a moment.
describe("what the connect pages show before they start", () => {
  const badge = 'a[href$=".pkpass"]'

  // The page as it is drawn while its scripts are still on their way. They are
  // taken out of it, because cy.visit() would wait for scripts that are held.
  const visitWithoutScripts = (path: string, userAgent: string) => {
    let without = true
    let removed = 0
    cy.intercept(new RegExp(`${path}/?$`), (request) => {
      if (!without) return
      // A page the browser already has comes back with no body to change.
      delete request.headers["if-none-match"]
      request.continue((response) => {
        response.body = String(response.body).replace(/<script type="module"[^>]*>[^]*?<\/script>/g, () => {
          removed++
          return ""
        })
      })
    })
    visitAs(path, userAgent)
    cy.then(() => {
      expect(removed, "scripts taken out of the page").to.be.greaterThan(0)
      without = false
    })
  }

  const layout = () => {
    // Text is as wide as its final font only once that font has loaded.
    cy.document().should(({ fonts }) => expect(fonts.status, "fonts").to.eq("loaded"))
    return cy.document().then((page) => {
      const drawn = Array.from(page.querySelectorAll("body *"), (element) => ({ name: element.tagName, box: element.getBoundingClientRect() })).filter(({ box }) => box.width > 0 || box.height > 0)
      return [`page: ${page.documentElement.scrollHeight}px tall`, ...drawn.map(({ name, box }) => `${name}: ${box.width}x${box.height} at ${box.left},${box.top}`)]
    })
  }

  const expectSameLayoutOnceStarted = (path: string, userAgent: string) => {
    layout().then((drawnFirst) => {
      visitAs(path, userAgent)
      waitForStartup()
      layout().should("deep.eq", drawnFirst)
    })
  }

  for (const path of ["/connect", "/connect-with-me"]) {
    it(`has the Wallet badge in its place on an iPhone on ${path}`, () => {
      cy.viewport(393, 690)
      visitWithoutScripts(path, IPHONE)

      // Part of the page itself: an image could be drawn later than the page.
      cy.get(`${badge} svg`).should("be.visible")
      expectSameLayoutOnceStarted(path, IPHONE)
      cy.get(`${badge} svg`).should("be.visible")
    })

    it(`shows no Wallet badge and leaves no gap for it on Android on ${path}`, () => {
      cy.viewport(393, 690)
      visitWithoutScripts(path, ANDROID)

      cy.get(`${badge}:visible`).should("not.exist")
      expectSameLayoutOnceStarted(path, ANDROID)
      cy.get(`${badge}:visible`).should("not.exist")
    })
  }
})
