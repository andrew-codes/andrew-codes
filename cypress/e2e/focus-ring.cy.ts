import { pressShiftTab, ringedIn } from "../support/accessibility"

const pressTab = () => cy.press(Cypress.Keyboard.Keys.TAB)

type Stop = () => Cypress.Chainable<JQuery<HTMLElement>>

const stops: Record<string, Stop> = {
  "a link": () => cy.contains("article a", "this repo"),
  "a button": () => cy.contains("article button", "Trade-offs and Alternatives"),
  "a picture": () => cy.contains("article button", "Enlarge picture"),
  "a picture that is a link": () => cy.get("article a:has(img)"),
}

// Scrolls until the edge of the window cuts the stop in half, and moves the focus to it from the stop beside it.
const moveToHalfHidden = (stop: Stop, edge: "top" | "bottom", pressKey: () => void) => {
  stop().then(([element]) => {
    const win = element.ownerDocument.defaultView!
    const { top, height } = element.getBoundingClientRect()
    win.scrollBy(0, Math.round(top + height / 2) - (edge === "top" ? 0 : win.innerHeight))
  })
  cy.window().its("scrollY").as("before", { type: "static" })
  pressKey()
  stop().should("have.focus")
  cy.get("@before").then((before) => cy.window().its("scrollY").should("not.equal", before))
}

const expectWholeRing = (stop: Stop) =>
  stop().then(([element]) => {
    const ringed = ringedIn(element)
    expect(ringed).to.have.length(1)
    const { outlineWidth, outlineOffset } = getComputedStyle(ringed[0])
    const reach = parseFloat(outlineWidth) + parseFloat(outlineOffset)
    const { top, bottom } = ringed[0].getBoundingClientRect()
    expect(top - reach).to.be.at.least(0)
    expect(bottom + reach).to.be.at.most(element.ownerDocument.defaultView!.innerHeight)
  })

// Intent: when Tab moves the page to bring something partly in view to the edge
// of the window, its whole focus ring shows.
describe("focus ring at the edge of the window", () => {
  for (const [name, stop] of Object.entries(stops)) {
    it(`shows the whole ring of ${name}`, () => {
      // Tall enough for the picture and its ring.
      cy.viewport(1280, 960)
      cy.visit("/posts/voice-assistant")
      // The cursor changes once the page's code has started and the picture can open.
      cy.get("article img").last().should("have.css", "cursor", "zoom-in")

      stop().focus()
      pressShiftTab()
      moveToHalfHidden(stop, "bottom", pressTab)
      expectWholeRing(stop)

      pressTab()
      moveToHalfHidden(stop, "top", pressShiftTab)
      expectWholeRing(stop)
    })
  }
})
