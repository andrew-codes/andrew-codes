import { enlargeText, textLines } from "../support/text"

const pages = [
  { path: "/", hasLink: true },
  { path: "/recommendations", hasLink: false },
]

// At 480px the heading fits, but not beside its link. Company labels have the
// least room at 390px.
const widths = [390, 480, 600]

describe("recommendations with text enlarged to 200%", () => {
  pages.forEach(({ path, hasLink }) => {
    widths.forEach((width) => {
      it(`keeps the heading, its link and the cards of ${path} inside a ${width}px screen`, () => {
        cy.viewport(width, 900)
        cy.visit(path)
        enlargeText()

        cy.contains("section", "Recommendations").should(($section) => {
          const root = $section[0].ownerDocument.documentElement
          expect(Cypress.$(root).css("font-size"), "enlarged text").to.equal("32px")

          const expectOnScreen = (element: HTMLElement, name: string) => {
            const lines = textLines(element)
            expect(lines, `drawn lines of ${name}`).not.to.have.length(0)
            lines.forEach((line) => {
              expect(line.left, `left edge of ${name}`).to.be.at.least(0)
              expect(line.right, `right edge of ${name}`).to.be.at.most(width)
            })
          }

          expectOnScreen($section.find("h2")[0], "the heading")
          const $link = $section.find('a:contains("View All")')
          expect($link, "View All links").to.have.length(hasLink ? 1 : 0)
          $link.each((_, link) => expectOnScreen(link, "the View All link"))

          const $cards = $section.find<HTMLElement>(".MuiCard-root")
          expect($cards, "cards").not.to.have.length(0)
          $cards.each((index, card) => {
            const $name = Cypress.$(card).find("h3")
            const $company = Cypress.$(card).find(".MuiChip-root")
            const label = `"${$name.text()} ${$company.text()}" on card ${index + 1}`
            // A missing label has no edges to measure, so it would pass every check below.
            expect($name.filter(":visible"), `visible name of ${label}`).to.have.length(1)
            expect($company.filter(":visible"), `visible company of ${label}`).to.have.length(1)
            // A label too long for its box ends in an ellipsis, and the box still fits.
            const [text] = $company.find(".MuiChip-label")
            expect(text.scrollWidth, `width of the company text of ${label}`).to.be.at.most(text.clientWidth)

            const box = card.getBoundingClientRect()
            expect(box.left, `left edge of the card of ${label}`).to.be.at.least(0)
            expect(box.right, `right edge of the card of ${label}`).to.be.at.most(width)
            const contentRight = box.right - parseFloat(Cypress.$(card).css("padding-right"))
            Cypress.$(card)
              .find(":visible")
              .each((_, element) => {
                expect(element.getBoundingClientRect().right, `right edge of "${element.textContent}" in ${label}`).to.be.at.most(contentRight + 0.5)
              })
          })

          expect(root.scrollWidth, "width the page scrolls to").to.be.at.most(width)
        })
      })
    })
  })

  it("doubles the text of every company", () => {
    const expectCompanyText = (size: string) =>
      cy.get(".MuiCard-root").should(($cards) => {
        $cards.each((index, card) => {
          const $company = Cypress.$(card).find(".MuiChip-label")
          expect($company, `companies on card ${index + 1}`).to.have.length(1)
          expect($company.css("font-size"), `text size of "${$company.text()}"`).to.equal(size)
        })
      })

    cy.viewport(390, 900)
    cy.visit("/recommendations")
    expectCompanyText("12px")
    enlargeText()
    expectCompanyText("24px")
  })

  // The close button grows with the text, and a long name can reach across to it.
  it("keeps the close button of every full recommendation off the name and the company on a 390px screen", () => {
    cy.viewport(390, 900)
    cy.visit("/recommendations")
    enlargeText()

    cy.get('.MuiCard-root button:contains("Read more")').each(($button) => {
      cy.wrap($button).click()
      cy.get('[role="dialog"]').should(($dialog) => {
        const root = $dialog[0].ownerDocument.documentElement
        expect(Cypress.$(root).css("font-size"), "enlarged text").to.equal("32px")
        const close = $dialog.find(".MuiModalClose-root")[0].getBoundingClientRect()

        const $name = $dialog.find<HTMLElement>("h3:visible")
        const $company = $dialog.find<HTMLElement>(".MuiChip-root:visible")
        expect($name, "visible name").to.have.length(1)
        expect($company, "visible company").to.have.length(1)
        ;[...textLines($name[0]), $company[0].getBoundingClientRect()].forEach((box) => {
          const covered = box.left < close.right && box.right > close.left && box.top < close.bottom && box.bottom > close.top
          expect(covered, `close button over "${$name.text()} ${$company.text()}"`).to.equal(false)
        })
      })
      cy.get('[role="dialog"] .MuiModalClose-root').click()
      cy.get('[role="dialog"]').should("not.exist")
    })
  })
})
