// Measures each drawn line, not the element: an element's box can fill its row
// wherever the text sits, and a short second line can drift inside the box of
// the first.
export const textLines = (element: HTMLElement | Text) => {
  const range = element.ownerDocument.createRange()
  range.selectNodeContents(element)
  return Array.from(range.getClientRects(), ({ left, right, top, bottom }) => ({ left, right, top, bottom, center: (left + right) / 2 }))
}

// Every piece of text in the element, once for each line it is drawn on.
export const drawnTexts = (element: HTMLElement) => {
  const walker = element.ownerDocument.createTreeWalker(element, NodeFilter.SHOW_TEXT)
  const drawn: (ReturnType<typeof textLines>[number] & { text: Text })[] = []
  while (walker.nextNode()) {
    const text = walker.currentNode as Text
    drawn.push(...textLines(text).map((line) => ({ ...line, text })))
  }
  return drawn
}

// Doubles the text size of the open page, as a browser font size of 200% does.
// An adopted sheet, because React removes an inline style from <html> shortly
// after the page loads.
export const enlargeText = () =>
  cy.window().then((win) => {
    const sheet = new win.CSSStyleSheet()
    sheet.replaceSync("html { font-size: 200% }")
    win.document.adoptedStyleSheets = [...win.document.adoptedStyleSheets, sheet]
  })

// The reader's own setting. Media queries in em follow it, and not the root
// size that enlargeText changes. It outlives the test, so set it back to 16.
export const setBrowserTextSize = (px: number) =>
  cy.then(() =>
    Cypress.automation("remote:debugger:protocol", {
      command: "Page.setFontSizes",
      params: { fontSizes: { standard: px } },
    }),
  )
