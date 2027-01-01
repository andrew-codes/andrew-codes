import { profile } from "../../app/data/profile"
import { enlargeText, textLines } from "../support/text"

const phoneViewport = { width: 390, height: 844 }

const pages = ["/", "/posts", "/posts/devtools-declared", "/recommendations", "/connect-with-me", "/tags/home-assistant"]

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
