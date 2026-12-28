// Intent: a click on a home page link made right after the page loads always
// navigates, wherever the page's startup falls within that click. The posts page
// lost early clicks for the same reason, so its first Read more is here too.
describe("clicking a link while the page starts", () => {
  const homeLinks = 'a[href^="/"]:not([target]):not([download]):visible'

  // Startup is held at the script that hydrates the page until start() is called.
  let start = () => {}
  let started = Promise.resolve()

  type Point = { x: number; y: number }

  // Where the link is in the browser window, outside Cypress's scaled frame.
  const centerOf = (link: HTMLElement): Point => {
    const frame = window.top!.document.querySelector<HTMLIFrameElement>("iframe.aut-iframe")!
    const page = frame.getBoundingClientRect()
    const box = link.getBoundingClientRect()
    const scale = page.width / frame.offsetWidth
    return { x: page.left + scale * (box.left + box.width / 2), y: page.top + scale * (box.top + box.height / 2) }
  }

  // The browser itself presses and releases: it only fires a click when both
  // land on the same element, which cy.click() and cy.trigger() do not check.
  const mouse = (type: "mousePressed" | "mouseReleased", at: Point) =>
    cy.then(() => Cypress.automation("remote:debugger:protocol", { command: "Input.dispatchMouseEvent", params: { type, ...at, button: "left", clickCount: 1 } }))

  // Analytics starts in the last step of the page's startup, so once this
  // document has its first answer nothing is left to run that could replace the
  // page. Read from the document because a cy.wait() alias also matches requests
  // left over from the page before it.
  const waitForStartup = () => {
    cy.window().should((page) => {
      const answered = page.performance.getEntriesByType("resource").filter(({ name }) => name.includes("/afph/"))
      expect(answered.length, "analytics requests answered").to.be.greaterThan(0)
    })
  }

  const finishStartup = () => {
    cy.then(() => start())
    waitForStartup()
  }

  const clickEach = (path: string, links: string, click: (at: Point) => void) => {
    const visit = () => {
      cy.then(() => {
        started = new Promise((resolve) => (start = resolve))
      })
      cy.visit(path)
    }

    visit()
    cy.get(links).then(($links) => {
      // Cypress fails a test whose held request outlives its command timeout.
      start()
      Cypress._.times($links.length, (index) => {
        visit()
        cy.get(links)
          .eq(index)
          .then(($link) => {
            const link = $link[0] as HTMLAnchorElement
            const { pathname, search, textContent } = link
            link.scrollIntoView({ block: "center", behavior: "instant" })
            click(centerOf(link))
            cy.location().should((location) => {
              expect(location.pathname + location.search, `address after clicking "${textContent}"`).to.eq(pathname + search)
            })
            waitForStartup()
          })
      })
    })
  }

  beforeEach(() => {
    // A cached script never reaches cy.intercept, so it could not be held.
    cy.then(() => Cypress.automation("remote:debugger:protocol", { command: "Network.setCacheDisabled", params: { cacheDisabled: true } }))
    cy.intercept("/afph/**", { body: "" })
    cy.intercept("/assets/entry.client-*.js", () => started)
  })

  afterEach(() => {
    cy.then(() => Cypress.automation("remote:debugger:protocol", { command: "Network.setCacheDisabled", params: { cacheDisabled: false } }))
  })

  const clickAcrossStartup = (at: Point) => {
    mouse("mousePressed", at)
    finishStartup()
    mouse("mouseReleased", at)
  }

  it("follows every home page link when the click comes before startup", () => {
    clickEach("/", homeLinks, (at) => {
      mouse("mousePressed", at)
      mouse("mouseReleased", at)
      cy.then(() => start())
    })
  })

  it("follows every home page link when startup happens between press and release", () => {
    clickEach("/", homeLinks, clickAcrossStartup)
  })

  it("follows every home page link when the click comes after startup", () => {
    clickEach("/", homeLinks, (at) => {
      finishStartup()
      mouse("mousePressed", at)
      mouse("mouseReleased", at)
    })
  })

  it("follows Read more on the posts page when startup happens between press and release", () => {
    clickEach("/posts", 'a:contains("Read more"):first', clickAcrossStartup)
  })
})
