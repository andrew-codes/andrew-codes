// Gives the open page a vertical scrollbar that takes up space, as browsers on
// Linux and Windows do. A Mac lays its scrollbar over the page, and Chromium
// ignores ::-webkit-scrollbar while the site's own scrollbar-width or
// scrollbar-color applies. Chromium browsers only, Electron included.
// An open Menu hides the page's overflow and keeps the scrollbar's room, but
// Chromium keeps none for a styled scrollbar, so this one stays drawn.
export const showScrollbar = (width: number) =>
  cy.window().then((win) => {
    const sheet = new win.CSSStyleSheet()
    sheet.replaceSync(`
      html { overflow-y: scroll !important; scrollbar-width: auto; scrollbar-color: auto }
      html::-webkit-scrollbar { width: ${width}px }
    `)
    win.document.adoptedStyleSheets = [...win.document.adoptedStyleSheets, sheet]
  })
