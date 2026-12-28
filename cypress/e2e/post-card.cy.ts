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

      cy.get("time").should(($dates) => {
        expect($dates.css("font-size"), "enlarged text").to.equal("24px")

        $dates.each((_, time) => {
          const content = time.closest<HTMLElement>(".MuiCardContent-root")!
          const category = content.querySelector<HTMLElement>(".MuiTypography-root")!
          const card = `${category.textContent} ${time.textContent}`
          const categoryLines = textLines(category)
          const dateLines = textLines(time)

          const { left, right } = content.getBoundingClientRect()
          categoryLines.concat(dateLines).forEach((line) => {
            expect(line.left, `left edge of "${card}"`).to.be.at.least(left - 0.5)
            expect(line.right, `right edge of "${card}"`).to.be.at.most(right + 0.5)
          })

          const dateIsBelow = Math.min(...dateLines.map(({ top }) => top)) >= Math.max(...categoryLines.map(({ bottom }) => bottom)) - 0.5
          if (!dateIsBelow) {
            const gap = Math.min(...dateLines.map((line) => line.left)) - Math.max(...categoryLines.map((line) => line.right))
            // Wider than the space between two words at this size, about 6px.
            expect(gap, `space inside "${card}"`).to.be.at.least(8)
          }
        })

        expect($dates[0].ownerDocument.documentElement.scrollWidth, "width the page scrolls to").to.be.at.most(width)
      })
    })
  })
})
