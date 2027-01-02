export const sectionButtons = "article [aria-expanded]"

export const whereSectionsExist = (check: () => void) => {
  cy.get("h1")
  cy.document().then((page) => {
    if (page.querySelector(sectionButtons) !== null) check()
  })
}

// A click does nothing until the page's code has started. React adds its keys to the button then.
export const startedSectionButtons = () =>
  cy.get(sectionButtons).should(($buttons) => {
    $buttons.each((_, button) => {
      expect(Object.keys(button).join(), "keys React added").to.contain("__reactProps")
    })
  })

export const openSections = () => whereSectionsExist(() => startedSectionButtons().click({ multiple: true }))
