import { pressTab } from "../support/accessibility"
import type { SearchFile } from "../../app/libs/palette/types"
import { setBrowserTextSize } from "../support/text"

// Intent: one palette holds the main pages and a search of the whole site, with
// commands that search one kind, and works by keyboard or by mouse alone.
describe("command palette", () => {
  const palette = () => cy.get("#command-palette")
  const box = () => palette().find('input[role="combobox"]')
  const options = () => palette().find('[role="option"]')
  const selected = () => palette().find('[role="option"][aria-selected="true"]')
  const groups = () => palette().find('[role="group"] > p')
  const menuButton = () => cy.get("[data-page-menu]")

  const titles = ($rows: JQuery<HTMLElement>) => Array.from($rows, (row) => row.querySelector("span > span")!.textContent)

  const open = (path = "/") => {
    cy.visit(path)
    menuButton().click()
    palette().should("be.visible")
  }

  const mainPages = ["Home", "Posts", "Recommendations", "Resume", "Connect with me"]

  it("opens from Menu, Command K and Ctrl K with the main pages first", () => {
    open()
    options().should(($rows) => expect(titles($rows).slice(0, 5)).to.deep.eq(mainPages))
    box().should("be.focused")

    for (const keys of ["{meta}k", "{ctrl}k"]) {
      box().type(keys)
      palette().should("not.be.visible")
      cy.get("body").type(keys)
      palette().should("be.visible")
      options().should(($rows) => expect(titles($rows).slice(0, 5)).to.deep.eq(mainPages))
    }
  })

  it("is driven by the keyboard, and gives the focus back", () => {
    open()
    selected().should("contain.text", "Home")
    box().type("{uparrow}")
    selected().should("contain.text", "Help…")
    box().type("{downarrow}{downarrow}")
    selected().should("contain.text", "Posts")

    box().type("esti")
    selected().invoke("text").as("first")
    box().type("{downarrow}{uparrow}")
    cy.get<string>("@first").then((first) => selected().should("have.text", first))

    box().type("{selectall}{backspace}Search posts")
    selected().should("contain.text", "Search posts…")
    box().type("{enter}")
    groups().should("have.length", 1).and("contain.text", "Posts")
    box().type("{backspace}")
    box().should("have.value", "Search posts")
    box().type("{enter}")
    box().type("{esc}")
    box().should("have.value", "Search posts")
    box().type("{esc}")
    palette().should("not.be.visible")
    menuButton().should("be.focused")
  })

  it("goes into a post's details with Tab and opens the post, whose heading takes the focus", () => {
    open()
    box().type("codekata")
    selected().should("contain.text", "Software Craftsmanship")
    box().trigger("keydown", { key: "Tab", force: true })
    options().should(($rows) => expect(titles($rows).slice(0, 2)).to.deep.eq(["Open post", "Copy link"]))
    box().type("{enter}")
    cy.location("pathname", { timeout: 20000 }).should("eq", "/posts/software-craftsmanship")
    palette().should("not.be.visible")
    cy.focused().should("have.text", "Software Craftsmanship")
  })

  it("searches one kind from each command", () => {
    open()
    for (const [command, group] of [
      ["Search posts…", "Posts"],
      ["Search by topic…", "Topics"],
      ["Search recommendations…", "Recommendations"],
      ["Search resume…", "Resume"],
    ]) {
      options().contains(command).click()
      box().type("a")
      groups().should("have.length", 1).and("contain.text", group)
      palette().find('button[aria-label^="Leave"]').click()
      box().type("{selectall}{backspace}")
    }
    box().type("#")
    groups().should("contain.text", "Topics")
    box().type("{backspace}@")
    groups().should("contain.text", "Recommendations")
  })

  it("is driven by the mouse, down to a recommendation's card", () => {
    open()
    options().contains("Search recommendations…").trigger("pointermove", { pointerType: "mouse" })
    selected().should("contain.text", "Search recommendations…")
    options().contains("Search recommendations…").click()
    palette().find('button[aria-label="Details of Walker Smith"]').click()
    options().contains("Open recommendation").click()
    cy.location("hash", { timeout: 20000 }).should("eq", "#walker-smith")
    palette().should("not.be.visible")
    cy.focused().should("have.text", "Walker Smith").and("match", "h3")
    cy.get('[id="walker-smith"]').should("have.css", "outline-style", "solid")
    pressTab()
    cy.focused().should("have.attr", "aria-label", "Walker Smith on LinkedIn (opens in a new tab)")
  })

  // Intent: a device with a touch screen may have a keyboard too. A tap opens
  // the menu alone; a key opens it ready to type, or to move through it.
  it("tells a tap from a key on a touch screen", () => {
    cy.visit("/", {
      onBeforeLoad: (page) => {
        const matchMedia = page.matchMedia.bind(page)
        page.matchMedia = (query) => (query === "(pointer: coarse)" ? ({ matches: true } as MediaQueryList) : matchMedia(query))
      },
    })
    // The keys are named once the page's scripts run, and listen from then.
    menuButton().find("kbd").should("be.visible")
    cy.get("body").type("{ctrl}k")
    box().should("be.focused")
    box().type("{esc}")

    menuButton().trigger("click", { eventConstructor: "PointerEvent", pointerType: "touch", detail: 1 })
    box().should("not.be.focused")
    cy.focused().trigger("keydown", { key: "ArrowDown" })
    selected().should("contain.text", "Posts")
    palette().find('button[aria-label="Close"]').click()

    menuButton().trigger("click", { eventConstructor: "PointerEvent", pointerType: "", detail: 0 })
    box().should("be.focused")
  })

  // Intent: a tap shows the menu without the keyboard. The two events are as
  // WebKit sends them for a finger.
  it("believes the finger that pressed over what the click says", () => {
    cy.visit("/", {
      onBeforeLoad: (page) => {
        const matchMedia = page.matchMedia.bind(page)
        page.matchMedia = (query) => (query === "(pointer: coarse)" ? ({ matches: true } as MediaQueryList) : matchMedia(query))
      },
    })
    menuButton().find("kbd").should("be.visible")
    menuButton().trigger("pointerdown", { eventConstructor: "PointerEvent", pointerType: "touch" })
    menuButton().trigger("click", { eventConstructor: "PointerEvent", pointerType: "mouse", detail: 1 })
    box().should("not.be.focused")
  })

  it("shows where the keyboard is in the search box", () => {
    open()
    box().should("be.focused").and("have.css", "outline-style", "solid")
  })

  // Intent: what is typed has space between it and the box around it.
  it("keeps space between the search box's ring and its text", () => {
    open()
    box().should(([input]) => {
      const { paddingLeft, outlineOffset } = input.ownerDocument.defaultView!.getComputedStyle(input)
      // A negative offset draws the ring that far inside the box.
      expect(parseFloat(paddingLeft) + parseFloat(outlineOffset)).to.be.at.least(8)
    })
  })

  // Intent: the number announced is the number found, not the number listed.
  it("announces every match, those behind Show all too", () => {
    // Five of the site's recommendations and nothing else, so the total is known.
    // Each of them names Andrew.
    const five = ["denise-architetto", "rick-cabrera", "darnell-brown", "keith-gargano", "walker-smith"]
    cy.request<SearchFile>("/search-index.json").then(({ body }) => {
      const recommendations = body.recommendations.filter(({ id }) => five.includes(id))
      cy.intercept("/search-index.json", { body: { posts: [], topics: [], recommendations, resume: [], privacy: "" } })
    })
    open()
    box().type("andrew")
    // Three of the five, and the row that shows them all.
    options().should("have.length", 4)
    palette().find('[role="status"]').should("have.text", "5 results")
  })

  // Intent: Menu opened while the scripts load stays open, and gains search.
  it("stays open when the scripts arrive after it was opened", () => {
    cy.intercept("**/*.js", (request) => {
      request.on("response", (response) => {
        response.setDelay(1500)
      })
    })
    cy.visit("/posts", {
      onBeforeLoad: (page) => {
        const press = page.setInterval(() => {
          const menu = page.document.querySelector<HTMLButtonElement>("[data-page-menu]")
          if (!menu) return
          page.clearInterval(press)
          menu.click()
        }, 20)
      },
    })
    box().should("be.visible")
    cy.wait(300)
    palette().should("be.visible")
  })

  it("closes by its button and by a click outside", () => {
    open()
    palette().find('button[aria-label="Close"]').click()
    palette().should("not.be.visible")
    menuButton().should("be.focused").click()
    palette().trigger("pointerdown", { force: true }).trigger("click", { force: true })
    palette().should("not.be.visible")
  })

  it("leaves a second dialog alone", () => {
    cy.viewport(1280, 900)
    cy.visit("/posts/devtools-declared")
    cy.get("article img").first().should("have.css", "cursor", "zoom-in").click()
    cy.get('[role="dialog"]').should("be.visible")
    cy.get("body").type("{ctrl}k")
    cy.wait(200)
    palette().should("not.be.visible")
  })

  it("keeps what is typed out of analytics", () => {
    open()
    palette().should("have.class", "ph-no-capture")
  })

  it("copies an item's full address", () => {
    open()
    cy.window().then((page) => cy.stub(page.navigator.clipboard, "writeText").resolves().as("copy"))
    box().type("codekata")
    palette().find('button[aria-label="Details of Software Craftsmanship"]').click()
    options().contains("Copy link").click()
    cy.get("@copy").should("have.been.calledOnceWith", "https://andrew.codes/posts/software-craftsmanship/")
    palette().should("not.be.visible")
    cy.get("[data-palette-message]").should("have.text", "Copied andrew.codes/posts/software-craftsmanship/")
  })

  // Intent: nothing scrolls sideways on a narrow phone, with large text too.
  describe("in Chromium", { browser: { family: "chromium" } }, () => {
    afterEach(() => {
      setBrowserTextSize(16)
    })

    for (const size of [16, 32]) {
      it(`keeps the sticky header and itself inside a 280px screen with ${size}px text`, () => {
        cy.viewport(280, 640)
        cy.visit("/posts/devtools")
        setBrowserTextSize(size)
        cy.window().then((page) => page.scrollTo({ top: 1500, behavior: "instant" }))
        cy.get("[data-sticky-header]").should("be.visible")
        cy.get("[data-sticky-header]")
          .find("a, button")
          .should(($both) => {
            const [name, menu] = Array.from($both, (element) => element.getBoundingClientRect())
            expect(name.left).to.be.at.least(0)
            expect(menu.left).to.be.greaterThan(name.right)
            expect(menu.right).to.be.at.most(280)
          })
        cy.get("[data-sticky-header] button").click()
        box().type("recommend")
        // The box inside a command keeps space between its text and the ring around it,
        // and that space takes no typing room: only 6px at each end of the gap between its neighbors.
        box().type("{selectall}{backspace}#recommend")
        box().should(([input]) => {
          const { paddingLeft, paddingRight, marginLeft, marginRight, outlineOffset } = input.ownerDocument.defaultView!.getComputedStyle(input)
          const { width } = input.getBoundingClientRect()
          const room = width - parseFloat(paddingLeft) - parseFloat(paddingRight)
          const gap = width + parseFloat(marginLeft) + parseFloat(marginRight)
          expect(room, "room for text").to.be.at.least(gap - 12)
          // Low enough to hold where a scrollbar takes 10px of the screen, as on Linux.
          expect(room, "enough to read a word").to.be.at.least(70)
          expect(parseFloat(paddingLeft) + parseFloat(outlineOffset), "space inside the ring").to.be.at.least(8)
        })
        palette().should(([dialog]) => {
          expect(dialog.getBoundingClientRect().right).to.be.at.most(280)
          for (const element of [dialog, ...Array.from(dialog.querySelectorAll('[role="listbox"]'), (list) => list.parentElement!)]) {
            expect(element.scrollWidth).to.be.at.most(element.clientWidth)
          }
        })
        cy.document().should(({ documentElement }) => {
          expect(documentElement.scrollWidth).to.be.at.most(280)
        })
      })
    }
  })

  // Intent: Menu works before, and without, the page's scripts.
  it("opens its five links when scripts do not load", () => {
    cy.intercept("**/*.js", { statusCode: 404 })
    cy.visit("/posts")
    palette().should("not.be.visible")
    menuButton().click()
    palette().should("be.visible")
    palette()
      .find("a")
      .should(($links) => expect(Array.from($links, (link) => link.innerText)).to.deep.eq(mainPages))
    palette().contains("a", "Posts").focus().should("have.css", "outline-style", "solid")
    palette().contains("a", "Recommendations").click()
    cy.location("pathname").should("match", /^\/recommendations\/?$/)
  })
})
