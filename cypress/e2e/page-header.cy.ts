import { profile } from "../../app/data/profile"
import { enlargeText, textLines } from "../support/text"

const phoneViewport = { width: 390, height: 844 }

const pages = ["/", "/posts", "/posts/devtools-declared", "/recommendations", "/tags/home-assistant"]

// Half of the page, not of the window: a scrollbar that takes up space, as on
// Linux and Windows, leaves less of the window to the page.
const middleOfPage = (element: HTMLElement) => element.ownerDocument.documentElement.clientWidth / 2

describe("page header on a phone", () => {
  beforeEach(() => {
    cy.viewport(phoneViewport.width, phoneViewport.height)
  })

  pages.forEach((path) => {
    it(`centers the name and the subtitle on ${path}`, () => {
      cy.visit(path)

      cy.contains("header h1", "Andrew Smith").should(($name) => {
        const lines = textLines($name[0])
        expect(lines, "lines of the name").to.have.length(1)
        expect(lines[0].center, "name").to.be.closeTo(middleOfPage($name[0]), 1)
      })
      cy.contains("header p", profile.currentRole.title).should(($subtitle) => {
        const lines = textLines($subtitle[0])
        expect(lines, "lines of the subtitle").to.have.length(1)
        expect(lines[0].center, "subtitle").to.be.closeTo(middleOfPage($subtitle[0]), 1)
      })
    })
  })
})

describe("page header with text enlarged to 200%", () => {
  // At 1024 and 1440px the subtitle fits on one line, but not between the
  // divider's margins.
  const screens = [
    { width: 390, fontSize: "40px", lineCount: 2 },
    { width: 600, fontSize: "60px", lineCount: 2 },
    { width: 768, fontSize: "60px", lineCount: 2 },
    { width: 1024, fontSize: "60px", lineCount: 1 },
    { width: 1440, fontSize: "60px", lineCount: 1 },
  ]

  screens.forEach(({ width, fontSize, lineCount }) => {
    it(`centers every line of the subtitle under the name on a ${width}px screen`, () => {
      cy.viewport(width, 900)
      cy.visit("/")
      enlargeText()

      cy.get("header").should(($header) => {
        const $subtitle = $header.find(`p:contains("${profile.currentRole.title}")`)
        expect($subtitle.css("font-size"), "enlarged text").to.equal(fontSize)

        const [name] = textLines($header.find("h1")[0])
        const lines = textLines($subtitle[0])
        expect(lines, "lines of the subtitle").to.have.length(lineCount)
        lines.forEach(({ left, right, center }, index) => {
          expect(center, `line ${index + 1} against the name`).to.be.closeTo(name.center, 1)
          expect(left, `left edge of line ${index + 1}`).to.be.at.least(0)
          expect(right, `right edge of line ${index + 1}`).to.be.at.most(width)
        })
      })
    })
  })
})

describe("page header in a low window", () => {
  // A phone on its side. The heading used to fill it, so that the first section started 326px down.
  it("leaves room for the first section, with the title and company on one line", () => {
    cy.viewport(844, 390)
    cy.visit("/")

    cy.get("main h2")
      .first()
      .should(($heading) => expect($heading[0].getBoundingClientRect().top, "top of the first section's heading").to.be.at.most(191))
    cy.get("header").should(($header) => {
      const titleLines = textLines($header.find(`p:contains("${profile.currentRole.title}")`)[0])
      const companyLines = textLines($header.find(`p:contains("@ ${profile.currentRole.company}")`)[0])
      expect(titleLines, "lines of the title").to.have.length(1)
      // React writes "@ " and the company as two pieces of text, so one line is two rects at one height.
      expect(new Set(companyLines.map((line) => Math.round(line.top))).size, "lines of the company").to.equal(1)
      const [title] = titleLines
      const [company] = companyLines
      expect(company.left, "company beside the title").to.be.at.least(title.right)
      // Text of two sizes on one baseline ends within a few px. Raised off it, the company ends well above.
      expect(company.bottom, "company on the title's baseline").to.be.closeTo(title.bottom, 2.5)
    })
  })
})
