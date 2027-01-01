import { pressShiftTab, ringedIn } from "../support/accessibility"

const pressTab = () => cy.press(Cypress.Keyboard.Keys.TAB)

// The sticky header covers this much of the top of the window.
const BAR = 56

type Stop = () => Cypress.Chainable<JQuery<HTMLElement>>

const pictures: Record<string, Stop> = {
  "a picture": () => cy.contains("article button", "Enlarge picture"),
  "a picture that is a link": () => cy.get("article a:has(img)"),
}

const stops: Record<string, Stop> = {
  "a link": () => cy.contains("article a", "this repo"),
  "a button": () => cy.contains("article button", "Trade-offs and Alternatives"),
  ...pictures,
}

const visitPost = () => {
  // Tall enough for each picture and its ring.
  cy.viewport(1280, 960)
  cy.visit("/posts/voice-assistant")
  // The cursor changes once the page's code has started and the picture can open.
  cy.get("article img").last().should("have.css", "cursor", "zoom-in")
}

// The outer edges of the ring, which the browser draws at whole pixels, and the height it needs.
const ringOf = (element: HTMLElement) => {
  const ringed = ringedIn(element)
  expect(ringed).to.have.length(1)
  const { outlineWidth, outlineOffset } = getComputedStyle(ringed[0])
  const reach = parseFloat(outlineWidth) + parseFloat(outlineOffset)
  const { top, bottom, height } = ringed[0].getBoundingClientRect()
  return { top: Math.round(top) - reach, bottom: Math.round(bottom) + reach, height: height + 2 * reach }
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

// Starts with the focus on the stop.
const expectWholeRingAtBothEdges = (stop: Stop) => {
  const expectWholeRing = () =>
    stop().then(([element]) => {
      const { top, bottom } = ringOf(element)
      expect(top).to.be.at.least(BAR)
      expect(bottom).to.be.at.most(element.ownerDocument.defaultView!.innerHeight)
    })

  pressShiftTab()
  moveToHalfHidden(stop, "bottom", pressTab)
  expectWholeRing()

  pressTab()
  moveToHalfHidden(stop, "top", pressShiftTab)
  expectWholeRing()
}

// Intent: when Tab moves the page to bring something partly in view to the edge
// of the window, or to the sticky header at its top, its whole focus ring shows.
describe("focus ring at the edge of the window", () => {
  for (const [name, stop] of Object.entries(stops)) {
    it(`shows the whole ring of ${name}`, () => {
      visitPost()
      stop().focus()
      expectWholeRingAtBothEdges(stop)
    })
  }

  // A tag stands near the top of the page, so only a low window can cut it at its bottom edge.
  it("shows the whole ring of a tag of a post", () => {
    const tag = () => cy.get("article header ul a").first()
    visitPost()
    // Low enough to cut the tag with the shorter header that a low window has.
    cy.viewport(1280, 240)
    tag().focus()
    expectWholeRingAtBothEdges(tag)
  })

  for (const [name, stop] of Object.entries(pictures)) {
    it(`shows the whole ring of ${name} that only just fits the window`, () => {
      visitPost()
      stop().focus()
      stop().then(([element]) => cy.viewport(1280, BAR + Math.ceil(ringOf(element).height)))
      expectWholeRingAtBothEdges(stop)
    })
  }
})
