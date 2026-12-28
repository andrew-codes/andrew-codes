// Gives the open page a vertical scrollbar that takes up space, as browsers on
// Linux and Windows do. A Mac lays its scrollbar over the page, and Chromium
// ignores ::-webkit-scrollbar while the site's own scrollbar-width or
// scrollbar-color applies. Chromium browsers only, Electron included.
export const showScrollbar = (width: number) =>
  cy.window().then((win) => {
    const sheet = new win.CSSStyleSheet()
    sheet.replaceSync(`
      html { overflow-y: scroll; scrollbar-width: auto; scrollbar-color: auto }
      html::-webkit-scrollbar { width: ${width}px }
    `)
    win.document.adoptedStyleSheets = [...win.document.adoptedStyleSheets, sheet]
  })
