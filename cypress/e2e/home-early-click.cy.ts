// Intent: a click on a home page link made right after the page loads always
// navigates, wherever the page's startup falls within that click.
describe("clicking a home page link while the page starts", () => {
  const links = 'a[href^="/"]:not([target]):not([download]):visible'

  // Startup is held at the script that hydrates the page until start() is called.
  let start = () => {}
  let started = Promise.resolve()

  // The browser itself presses and releases: it only fires a click when both
  // land on the same element, which cy.click() and cy.trigger() do not check.
  const mouse = (type: "mousePressed" | "mouseReleased", link: HTMLElement) =>
    cy.then(() => {
      const frame = window.top!.document.querySelector<HTMLIFrameElement>("iframe.aut-iframe")!
      const page = frame.getBoundingClientRect()
      const box = link.getBoundingClientRect()
      const scale = page.width / frame.offsetWidth
      return Cypress.automation("remote:debugger:protocol", {
        command: "Input.dispatchMouseEvent",
        params: {
          type,
          x: page.left + scale * (box.left + box.width / 2),
          y: page.top + scale * (box.top + box.height / 2),
          button: "left",
          clickCount: 1,
        },
      })
    })

  // Analytics starts in the last step of the page's startup, so once its first
  // request is answered nothing is left to run that could replace the page.
  const finishStartup = () => {
    cy.then(() => start())
    cy.wait("@analytics")
  }

  const clickEveryLink = (click: (link: HTMLElement) => void) => {
    const visitHome = () => {
      cy.then(() => {
        started = new Promise((resolve) => (start = resolve))
      })
      cy.intercept("/afph/array/**", { body: "" }).as("analytics")
      cy.visit("/")
    }

    visitHome()
    cy.get(links).then(($links) => {
      Cypress._.times($links.length, (index) => {
        visitHome()
        cy.get<HTMLAnchorElement>(links)
          .eq(index)
          .then(([link]) => {
            const { pathname, search, textContent } = link
            link.scrollIntoView({ block: "center", behavior: "instant" })
            click(link)
            cy.location().should((location) => {
              expect(location.pathname + location.search, `address after clicking "${textContent}"`).to.eq(pathname + search)
            })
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

  it("navigates when the click comes before startup", () => {
    clickEveryLink((link) => {
      mouse("mousePressed", link)
      mouse("mouseReleased", link)
      cy.then(() => start())
    })
  })

  it("navigates when startup happens between press and release", () => {
    clickEveryLink((link) => {
      mouse("mousePressed", link)
      finishStartup()
      mouse("mouseReleased", link)
    })
  })

  it("navigates when the click comes after startup", () => {
    clickEveryLink((link) => {
      finishStartup()
      mouse("mousePressed", link)
      mouse("mouseReleased", link)
    })
  })
})
