// Source: bug report that the subtitle sat about 25px right of the name on phones.
const PHONE = { width: 390, height: 844 }

const pages = ["/", "/posts", "/recommendations", "/connect-with-me", "/tags/home-assistant"]

// Measures the drawn text, not its element: the h1's box fills the row, so the
// box stays centered wherever the text sits.
const textCenter = (element: HTMLElement) => {
  const range = element.ownerDocument.createRange()
  range.selectNodeContents(element)
  const { left, right } = range.getBoundingClientRect()
  return (left + right) / 2
}

describe("page header on a phone", () => {
  pages.forEach((path) => {
    it(`centers the name and the subtitle on ${path}`, () => {
      cy.viewport(PHONE.width, PHONE.height)
      cy.visit(path)

      cy.contains("header h1", "Andrew Smith").should(($name) => {
        expect(textCenter($name[0]), "name").to.be.closeTo(PHONE.width / 2, 1)
      })
      cy.contains("header p", "Staff Software Engineer").should(($subtitle) => {
        expect(textCenter($subtitle[0]), "subtitle").to.be.closeTo(PHONE.width / 2, 1)
      })
    })
  })
})
