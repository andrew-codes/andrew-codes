import "./commands"

// Cypress adds a space and its own script to the start of every page's <head>.
// React hydrates the whole document and reads that space as a mismatch, so it
// would throw error #418 and rebuild every page this suite visits, which no
// visitor's browser does. This runs inside Cypress's script, before any of the
// site's code, so the page React meets is the one that was prerendered and a
// real hydration mismatch still fails the spec.
Cypress.on("window:before:load", (win) => {
  const added = win.document.currentScript?.previousSibling
  if (added?.nodeName === "#text" && !added.textContent?.trim()) added.remove()
})
