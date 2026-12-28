import { enlargeText, textLines } from "../support/text"

// Two columns of cards start at 600px and three at 900px, so the cards are
// narrowest there.
const widths = [390, 600, 900, 1024, 1440]

describe("post cards with text enlarged to 200%", () => {
  widths.forEach((width) => {
    it(`keeps the category and the date apart and inside the card on a ${width}px screen`, () => {
      cy.viewport(width, 900)
      cy.visit("/posts")
      enlargeText()

      cy.get(".MuiCard-root").should(($cards) => {
        $cards.each((index, card) => {
          const $content = Cypress.$(card).find<HTMLElement>(".MuiCardContent-root")
          const $category = $content.find<HTMLElement>(".MuiTypography-root").first()
          const $date = $content.find("time")
          const labels = `${$category.text()} ${$date.text()}`
          // A missing label has no lines to measure, so it would pass every check below.
          expect($category.filter(":visible"), `visible category on card ${index + 1}, "${labels}"`).to.have.length(1)
          expect($date.filter(":visible"), `visible date on card ${index + 1}, "${labels}"`).to.have.length(1)
          expect($date.css("font-size"), "enlarged text").to.equal("24px")

          const categoryLines = textLines($category[0])
          const dateLines = textLines($date[0])

          const { left, right } = $content[0].getBoundingClientRect()
          categoryLines.concat(dateLines).forEach((line) => {
            expect(line.left, `left edge of "${labels}"`).to.be.at.least(left - 0.5)
            expect(line.right, `right edge of "${labels}"`).to.be.at.most(right + 0.5)
          })

          const dateIsBelow = Math.min(...dateLines.map(({ top }) => top)) >= Math.max(...categoryLines.map(({ bottom }) => bottom)) - 0.5
          if (!dateIsBelow) {
            const gap = Math.min(...dateLines.map((line) => line.left)) - Math.max(...categoryLines.map((line) => line.right))
            // Wider than the space between two words at this size, about 6px.
            expect(gap, `space inside "${labels}"`).to.be.at.least(8)
          }
        })

        expect($cards[0].ownerDocument.documentElement.scrollWidth, "width the page scrolls to").to.be.at.most(width)
      })
    })
  })
})
