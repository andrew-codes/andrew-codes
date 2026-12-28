const phoneViewport = { width: 390, height: 844 }

const pages = ["/", "/posts", "/posts/devtools-declared", "/recommendations", "/connect-with-me", "/tags/home-assistant"]

// Measures the drawn text, not its element: the h1's box fills the row, so the
// box stays centered wherever the text sits.
const textEdges = (element: HTMLElement) => {
  const range = element.ownerDocument.createRange()
  range.selectNodeContents(element)
  const { left, right } = range.getBoundingClientRect()
  return { left, right, center: (left + right) / 2 }
}

describe("page header on a phone", () => {
  beforeEach(() => {
    cy.viewport(phoneViewport.width, phoneViewport.height)
  })

  pages.forEach((path) => {
    it(`centers the name and the subtitle on ${path}`, () => {
      cy.visit(path)

      cy.contains("header h1", "Andrew Smith").should(($name) => {
        expect(textEdges($name[0]).center, "name").to.be.closeTo(phoneViewport.width / 2, 1)
      })
      cy.contains("header p", "Staff Software Engineer").should(($subtitle) => {
        expect(textEdges($subtitle[0]).center, "subtitle").to.be.closeTo(phoneViewport.width / 2, 1)
      })
    })
  })
})

describe("page header with text enlarged to 200%", () => {
  // At 390, 600 and 768px the subtitle needs two lines. At 1024 and 1440px it
  // fits on one line, but not between the divider's margins.
  const screens = [
    { width: 390, fontSize: "48px" },
    { width: 600, fontSize: "72px" },
    { width: 768, fontSize: "72px" },
    { width: 1024, fontSize: "72px" },
    { width: 1440, fontSize: "72px" },
  ]

  screens.forEach(({ width, fontSize }) => {
    it(`centers the whole subtitle on a ${width}px screen`, () => {
      cy.viewport(width, 900)
      cy.visit("/")
      // An adopted sheet, because React removes an inline style from <html>
      // shortly after the page loads.
      cy.window().then((win) => {
        const sheet = new win.CSSStyleSheet()
        sheet.replaceSync("html { font-size: 200% }")
        win.document.adoptedStyleSheets = [sheet]
      })

      cy.contains("header p", "Staff Software Engineer").should(($subtitle) => {
        expect($subtitle.css("font-size"), "enlarged text").to.equal(fontSize)
        const { left, right, center } = textEdges($subtitle[0])
        expect(center, "subtitle").to.be.closeTo(width / 2, 1)
        expect(left, "left edge").to.be.at.least(0)
        expect(right, "right edge").to.be.at.most(width)
      })
    })
  })
})
