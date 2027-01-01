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

describe("a post card", () => {
  beforeEach(() => {
    cy.visit("/posts")
  })

  it("opens its post on a press away from its links", () => {
    cy.get(".MuiCard-root")
      .first()
      .find("a")
      .first()
      .invoke("attr", "href")
      .then((href) => {
        // The corner holds no text and no link of its own. cy.click fails where another element covers the target, so the press goes to whatever is there.
        cy.get(".MuiCard-root").first().scrollIntoView()
        cy.get(".MuiCard-root")
          .first()
          .then(([card]) => {
            const { left, top } = card.getBoundingClientRect()
            ;(card.ownerDocument.elementFromPoint(left + 4, top + 4) as HTMLElement).click()
          })
        cy.location("pathname").should("equal", href)
      })
  })

  it("shows its category and reading time with at least 4.5:1 contrast", () => {
    const luminance = (color: string) => {
      const [r, g, b] = color
        .match(/\d+/g)!
        .slice(0, 3)
        .map((value) => {
          const part = Number(value) / 255
          return part <= 0.03928 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4
        })
      return 0.2126 * r + 0.7152 * g + 0.0722 * b
    }

    cy.get(".MuiCard-root")
      .first()
      .then(([card]) => {
        const win = card.ownerDocument.defaultView!
        const behind = luminance(win.getComputedStyle(card).backgroundColor)
        const labels = [...card.querySelectorAll<HTMLElement>("span, p")].filter((element) => /min read$/.test(element.textContent ?? "") && element.children.length === 0)
        labels.push(card.querySelector<HTMLElement>(".MuiCardContent-root .MuiTypography-root")!)
        expect(labels, "the reading time and the category").to.have.length(2)
        labels.forEach((label) => {
          const [light, dark] = [luminance(win.getComputedStyle(label).color), behind].sort((a, b) => b - a)
          expect((light + 0.05) / (dark + 0.05), label.textContent ?? "").to.be.at.least(4.5)
        })
      })
  })
})
