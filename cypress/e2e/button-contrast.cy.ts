import { pressShiftTab, ringedIn } from "../support/accessibility"
import { waitForStartup } from "../support/commands"
import { ringContrast, textContrast } from "../support/contrast"

const devtools = (command: string, params: object = {}) => Cypress.automation("remote:debugger:protocol", { command, params })

// A finger on an iPhone or the space bar presses a button that no pointer is over.
const states = { "with the mouse on it": ["hover"], "pressed with the mouse": ["hover", "active"], "pressed without a mouse": ["active"], "with the keyboard on it": ["focus", "focus-visible"] }

// The one filled button of each page.
const filledButtons = { "/": "Connect / Resume", "/connect": "Save my contact", "/resume": "Download PDF" }

// The browser takes each state by its name, so the states no mouse or key can hold on their own are read too.
const force = async (button: HTMLElement, forcedPseudoClasses: string[]) => {
  // The devtools work from the window around the page under test.
  Object.assign(window.top!, { buttonToForce: button })
  const { result } = await devtools("Runtime.evaluate", { expression: "window.buttonToForce" })
  const { nodeId } = await devtools("DOM.requestNode", { objectId: result.objectId })
  await devtools("CSS.forcePseudoState", { nodeId, forcedPseudoClasses })
}

const startForcing = async () => {
  await devtools("DOM.enable")
  await devtools("CSS.enable")
  await devtools("DOM.getDocument")
}

// From the start of the fade to the new colors until its end.
const readFade = (button: HTMLElement) => {
  const fades = button.getAnimations()
  const readings = Array.from({ length: 21 }, (_, step) => {
    for (const fade of fades) fade.currentTime = (step / 20) * Number(fade.effect!.getTiming().duration)
    return { contrast: textContrast(button), color: getComputedStyle(button).color }
  })
  for (const fade of fades) fade.finish()
  return readings
}

// Intent: what a button says can be read, whatever is done to it. 4.5:1 is WCAG AA for text of this size.
describe("the text of every button has at least 4.5:1 contrast", { browser: { family: "chromium" } }, () => {
  afterEach(() => {
    cy.then(() => devtools("CSS.disable"))
  })

  for (const [path, filledButton] of Object.entries(filledButtons)) {
    it(`on ${path}, in every state and on the way there and back, and stays white on ${filledButton}`, () => {
      cy.visit(path)
      cy.window().should((page) => expect(page.matchMedia("(hover: hover)").matches, "a mouse to hover with").to.equal(true))
      cy.get<HTMLElement>(".MuiButton-root").then({ timeout: 60000 }, async ($buttons) => {
        await startForcing()
        const filled = $buttons.filter(".MuiButton-variantSolid").toArray()
        expect(filled.map(({ textContent }) => textContent)).to.deep.equal([filledButton])

        const faults = new Set<string>()
        for (const button of $buttons) {
          // Long enough that no fade ends before it is read.
          button.style.transitionDuration = "1000s"
          const read = (state: string) => {
            const readings = readFade(button)
            const lowest = Math.min(...readings.map(({ contrast }) => contrast))
            if (!(lowest >= 4.5)) faults.add(`${button.textContent} ${state}: ${lowest.toFixed(2)}`)
            if (filled.includes(button) && readings.some(({ color }) => color !== "rgb(255, 255, 255)")) faults.add(`${button.textContent} ${state}: not white`)
          }
          read("at rest")
          for (const [state, pseudoClasses] of Object.entries(states)) {
            await force(button, pseudoClasses)
            read(state)
            await force(button, [])
            read(`no longer ${state}`)
          }
        }
        expect([...faults], `faults on ${$buttons.length} buttons`).to.deep.equal([])
      })
    })
  }
})

// Intent: whoever moves through Menu with the keyboard sees that it is on the button that leaves Connect. 3:1 is WCAG AA for what is not text.
describe("the focus ring of Leave Connect has at least 3:1 contrast", { browser: { family: "chromium" } }, () => {
  afterEach(() => {
    cy.then(() => devtools("CSS.disable"))
  })

  it("with the keyboard on it, and also with the mouse on it or pressed", () => {
    cy.visit("/")
    waitForStartup()
    cy.contains("a", "Connect / Resume").click()
    cy.focused().should("have.attr", "placeholder", "Filter links")
    pressShiftTab()
    cy.focused<HTMLElement>()
      .should("have.attr", "aria-label", "Leave Connect")
      .then(async ([button]) => {
        await startForcing()
        for (const [state, pseudoClasses] of Object.entries(states)) {
          await force(button, pseudoClasses)
          expect(ringedIn(button), `what has a ring ${state}`).to.deep.equal([button])
          expect(ringContrast(button), `contrast of the ring ${state}`).to.be.at.least(3)
        }
      })
  })
})
