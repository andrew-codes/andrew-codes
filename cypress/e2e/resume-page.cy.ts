import { resume } from "../../app/data/resume"
import { resumeHref } from "../../app/libs/resume"

// Intent: "I want users to be able ot read it online without opening it as a
// PDF", with a way to download and search it that also shows outside the
// command palette, and both first in the palette on that page.
describe("resume page", () => {
  const palette = () => cy.get("#command-palette")
  const box = () => palette().find('input[role="combobox"]')
  const options = () => palette().find('[role="option"]')
  const titles = ($rows: JQuery<HTMLElement>) => Array.from($rows, (row) => row.querySelector("span > span")!.textContent)
  const tools = () => cy.get("[data-resume-tools]")
  const search = () => cy.get('input[aria-label="Search this resume"]')
  const status = () => cy.get('[data-resume-tools] ~ div [role="status"]')
  const openMenu = () => cy.get("[data-page-menu]").click()
  const box_ = (selector: string) => cy.get(selector).then(([element]) => element.getBoundingClientRect())
  const medSeek = "#medseek-2011-02"

  // The role sits below both bars, and inside the window.
  const expectInView = (selector: string) =>
    cy.get(selector).should(([element]) => {
      const bar = element.ownerDocument.querySelector("[data-resume-tools]")!.getBoundingClientRect()
      const { top } = element.getBoundingClientRect()
      expect(bar.top, "the search bar is stuck").to.be.closeTo(56, 1)
      expect(top, "below the search bar").to.be.at.least(bar.bottom - 1)
      expect(top, "inside the window").to.be.lessThan(element.ownerDocument.documentElement.clientHeight)
    })

  for (const [size, width, height] of [
    ["computer", 1280, 800],
    ["phone", 390, 844],
  ] as const) {
    it(`puts the search above the contact lines and the summary, and keeps it in view, on a ${size}`, () => {
      cy.viewport(width, height)
      cy.visit("/resume")

      search().should("be.visible")
      cy.get("[data-page-menu]").then(([menu]) => box_("[data-resume-tools]").should((bar) => expect(bar.top).to.be.at.least(menu.getBoundingClientRect().bottom)))
      box_("[data-resume-tools]").then((bar) => box_("[data-resume-contact]").should((contact) => expect(contact.top).to.be.at.least(bar.bottom)))
      box_("[data-resume-contact]").then((contact) => box_("#summary").should((summary) => expect(summary.top).to.be.at.least(contact.bottom)))
      cy.get("[data-resume-contact]").should("contain.text", "Atlanta, GA").and("contain.text", "andrew.codes").and("contain.text", "linkedin.com/in/JamesAndrewSmith").and("contain.text", "github.com/andrew-codes")

      cy.scrollTo("bottom")
      tools().should(([bar]) => expect(bar.getBoundingClientRect().top).to.be.closeTo(56, 1))
      search().should("be.visible")
      tools().contains("a", "PDF").should("be.visible")
      cy.document().then((page) => expect(page.documentElement.scrollWidth).to.be.at.most(width))
    })
  }

  it("keeps what holds every word, marks the words, says what it found, and shows the top of it", () => {
    cy.visit("/resume")
    cy.scrollTo("bottom")
    search().type("cypress docker", { scrollBehavior: false })

    status().should("contain.text", "Found 1 role")
    cy.get("article").should("have.length", 1).and("contain.text", "Experience").find("mark").should("have.length.at.least", 2)
    cy.contains("h2", "Technical skills").should("not.exist")
    expectInView("article")

    search().type("{selectall}zebra", { scrollBehavior: false })
    status().should("have.text", "Nothing in the resume matches “zebra”.")
    cy.get("h2").should("not.exist")

    cy.get('button[aria-label="Clear search"]').click()
    search().should("have.value", "").and("be.focused")
    cy.get("article").should("have.length", resume.experience.length)
    status().should("not.be.visible")

    search().type("jest{esc}")
    search().should("have.value", "")
    search().parents(".ph-no-capture").should("exist")
  })

  it("downloads the PDF from the button that stays in view", () => {
    cy.visit("/resume")

    tools().contains("a", "PDF").should("have.attr", "href", resumeHref).and("have.attr", "download")
    cy.request({ url: resumeHref, encoding: "binary" }).its("headers.content-type").should("eq", "application/pdf")
  })

  it("has Download resume and Search resume first in Menu", () => {
    cy.visit("/resume")
    openMenu()

    options().should(($rows) => expect(titles($rows).slice(0, 2)).to.deep.eq(["Download resume", "Search resume…"]))
    options().first().should("have.attr", "aria-selected", "true").and("have.attr", "download")
    box().type("atlanta")
    palette().find('[role="group"]').first().should("contain.text", "Resume").and("contain.text", "Principal Software Engineer, Atlassian")
  })

  it("opens from Resume in Menu and from Read the resume, in the same tab", () => {
    for (const path of [["Resume"], ["Connect with me", "Read the resume"]]) {
      cy.visit("/")
      openMenu()
      for (const name of path) {
        const row = () => options().filter((_, option) => option.querySelector("span > span")!.textContent === name)
        row().should("not.have.attr", "target")
        row().click()
      }

      cy.location("pathname").should("eq", "/resume")
      palette().should("not.be.visible")
      cy.get("#summary").should("be.visible")
    }
  })

  it("opens a role from Menu's Search resume, from another page and over its own search", () => {
    const choose = () => {
      openMenu()
      options().contains("Search resume…").click()
      box().type("medseek")
      options().first().click()
      cy.location("hash").should("eq", medSeek)
      palette().should("not.be.visible")
      cy.get(medSeek).should("have.attr", "data-here")
      expectInView(medSeek)
    }

    cy.visit("/")
    choose()
    cy.get("article").should("have.length", resume.experience.length)

    // The page's own search hides the role asked for, until it is asked for.
    search().type("rovo")
    cy.get(medSeek).should("not.exist")
    cy.get("body").type("{ctrl}k")
    options().contains("Search resume…").click()
    box().type("medseek")
    options().first().click()
    search().should("have.value", "")
    expectInView(medSeek)
  })

  it("shows the whole resume and the download without scripts", () => {
    cy.intercept("**/*.js", { statusCode: 404 })
    cy.visit("/resume")

    cy.get("article").should("have.length", resume.experience.length)
    for (const job of resume.experience) cy.contains("article", job.company.name).should("be.visible")
    search().should("not.be.visible")
    tools().contains("a", "PDF").should("be.visible").and("have.attr", "href", resumeHref)
  })

  describe("in Chromium", { browser: { family: "chromium" } }, () => {
    const media = (value: string) => cy.wrap(Cypress.automation("remote:debugger:protocol", { command: "Emulation.setEmulatedMedia", params: { media: value } }))

    afterEach(() => {
      media("")
    })

    it("prints dark text without its buttons or the bar", () => {
      cy.visit("/resume")
      cy.scrollTo("bottom")
      media("print")

      tools().should("not.be.visible")
      cy.get("[data-page-menu]").should("not.be.visible")
      cy.contains("a", "Connect with me").should("not.be.visible")
      cy.get("[data-sticky-header]").should("not.be.visible")
      for (const selector of ["h1", "#summary", "article h3", "[data-resume-contact] a"]) cy.get(selector).first().should("have.css", "color", "rgb(0, 0, 0)")
    })
  })
})
