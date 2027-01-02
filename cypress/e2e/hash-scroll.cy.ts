import { waitForStartup } from "../support/commands"

// Asked for: on an open page, changing only the # part of the address moves the
// reader to that part.
describe("changing only the # part of the address", () => {
  const roles = ["medseek-2011-02", "daxko-2011-08"]

  const scrollTo = (top: number) =>
    cy.window().then((page) => {
      page.scrollTo({ top, behavior: "instant" })
      expect(page.scrollY, "scrolled to").to.equal(top)
    })
  // Run by the page itself. Chrome scrolls at another moment for a change that
  // comes from outside the page, and that hides the fault.
  const changeTo = (part: string) => cy.window().then((page) => page.setTimeout(`location.hash = "${part}"`))
  const expectAt = (top: number) => cy.window().should((page) => expect(page.scrollY, "scrolled to").to.be.closeTo(top, 1))
  const search = () => cy.get("[data-resume-tools] input")
  // The router marks the role it has gone to. Before that, the browser alone has scrolled.
  const expectBelowBars = (id: string) =>
    cy.get(`[id="${id}"][data-here]`).should(([role]) => {
      const bar = role.ownerDocument.querySelector("[data-resume-tools]")!.getBoundingClientRect()
      expect(role.getBoundingClientRect().top, `top of ${id}`).to.be.within(bar.bottom - 1, bar.bottom + 20)
    })

  beforeEach(() => {
    cy.viewport(1280, 800)
    cy.visit("/resume")
    waitForStartup()
  })

  it("goes to that part every time, also to one that a search hides", () => {
    for (const role of [...roles, ...roles]) {
      scrollTo(150)
      changeTo(role)
      expectBelowBars(role)
    }

    for (const spelling of [roles[0], roles[0].replace("m", "%6D")]) {
      search().type("rovo")
      cy.get(`[id="${roles[0]}"]`).should("not.exist")
      changeTo(spelling)
      expectBelowBars(roles[0])
    }
  })

  it("goes back and forward to where each part was left", () => {
    changeTo(roles[0])
    expectBelowBars(roles[0])
    scrollTo(300)
    changeTo(roles[1])
    expectBelowBars(roles[1])
    scrollTo(500)

    cy.window().then((page) => page.history.back())
    cy.location("hash").should("eq", `#${roles[0]}`)
    expectAt(300)
    cy.window().then((page) => page.history.forward())
    cy.location("hash").should("eq", `#${roles[1]}`)
    expectAt(500)
  })

  it("stays in place for #connect, which opens Connect over the page", () => {
    for (const top of [300, 400]) {
      scrollTo(top)
      changeTo("connect")
      cy.get("#command-palette").should("be.visible")
      expectAt(top)
      cy.get('#command-palette button[aria-label="Close"]').click()
      cy.get("#command-palette").should("not.be.visible")
      expectAt(top)
    }
  })

  it("keeps the resume search for a # that names no part of the page, also on the way back", () => {
    const go = (way: "back" | "forward", part: string) => {
      cy.window().then((page) => page.history[way]())
      cy.location("hash").should("eq", part)
    }

    search().type("rovo")
    for (const _ of ["first", "second"]) {
      changeTo("connect")
      cy.get("#command-palette").should("be.visible")
      cy.get('#command-palette button[aria-label="Close"]').click()
      cy.get("#command-palette").should("not.be.visible")
      search().should("have.value", "rovo")
    }
    changeTo("no-such-part")
    cy.location("hash").should("eq", "#no-such-part")
    search().should("have.value", "rovo")

    changeTo(roles[0])
    expectBelowBars(roles[0])
    search().should("have.value", "")
    go("back", "#no-such-part")
    search().should("have.value", "rovo")
    // Closing Connect took #connect off the address.
    go("back", "")
    search().should("have.value", "rovo")

    // A reload forgets the search. One typed after it belongs to the role alone.
    go("forward", "#no-such-part")
    changeTo(roles[0])
    expectBelowBars(roles[0])
    cy.reload()
    waitForStartup()
    search().type("react")
    go("back", "#no-such-part")
    search().should("have.value", "")
  })
})
