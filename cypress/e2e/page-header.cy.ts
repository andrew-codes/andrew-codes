const phoneViewport = { width: 390, height: 844 }

const pages = ["/", "/posts", "/posts/devtools-declared", "/recommendations", "/connect-with-me", "/tags/home-assistant"]

// Measures each drawn line, not the element: the h1's box fills the row, so the
// box stays centered wherever the text sits, and a short second line can drift
// inside the box of the first.
const textLines = (element: HTMLElement) => {
  const range = element.ownerDocument.createRange()
  range.selectNodeContents(element)
  return Array.from(range.getClientRects(), ({ left, right }) => ({ left, right, center: (left + right) / 2 }))
}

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
        expect(lines[0].center, "name").to.be.closeTo(phoneViewport.width / 2, 1)
      })
      cy.contains("header p", "Staff Software Engineer").should(($subtitle) => {
        const lines = textLines($subtitle[0])
        expect(lines, "lines of the subtitle").to.have.length(1)
        expect(lines[0].center, "subtitle").to.be.closeTo(phoneViewport.width / 2, 1)
      })
    })
  })
})

describe("page header with text enlarged to 200%", () => {
  // At 1024 and 1440px the subtitle fits on one line, but not between the
  // divider's margins.
  const screens = [
    { width: 390, fontSize: "48px", lineCount: 2 },
    { width: 600, fontSize: "72px", lineCount: 2 },
    { width: 768, fontSize: "72px", lineCount: 2 },
    { width: 1024, fontSize: "72px", lineCount: 1 },
    { width: 1440, fontSize: "72px", lineCount: 1 },
  ]

  screens.forEach(({ width, fontSize, lineCount }) => {
    it(`centers every line of the subtitle under the name on a ${width}px screen`, () => {
      cy.viewport(width, 900)
      cy.visit("/")
      // An adopted sheet, because React removes an inline style from <html>
      // shortly after the page loads.
      cy.window().then((win) => {
        const sheet = new win.CSSStyleSheet()
        sheet.replaceSync("html { font-size: 200% }")
        win.document.adoptedStyleSheets = [sheet]
      })

      cy.get("header").should(($header) => {
        const $subtitle = $header.find('p:contains("Staff Software Engineer")')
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
