import { textContrast } from "../support/contrast"

const devtools = (command: string, params: object = {}) => Cypress.automation("remote:debugger:protocol", { command, params })

// A finger on an iPhone or the space bar presses a button that no pointer is over.
const states = { "at rest": [], "with the mouse on it": ["hover"], "pressed with the mouse": ["hover", "active"], "pressed without a mouse": ["active"], "with the keyboard on it": ["focus", "focus-visible"] }

// The browser takes each state by its name, so the states no mouse or key can hold on their own are read too.
const force = async (page: Window, button: HTMLElement, forcedPseudoClasses: string[]) => {
  // The devtools work from the window around the page under test.
  Object.assign(page.top!, { buttonToForce: button })
  const { result } = await devtools("Runtime.evaluate", { expression: "window.buttonToForce" })
  const { nodeId } = await devtools("DOM.requestNode", { objectId: result.objectId })
  await devtools("CSS.forcePseudoState", { nodeId, forcedPseudoClasses })
  button.getAnimations().forEach((fade) => fade.finish())
}

// Intent: what a button says can be read, whatever is done to it. 4.5:1 is WCAG AA for text of this size.
describe("the text of every button has at least 4.5:1 contrast", { browser: { family: "chromium" } }, () => {
  afterEach(() => {
    cy.then(() => devtools("CSS.disable"))
  })

  for (const path of ["/", "/connect", "/resume"]) {
    it(`on ${path}, in every state`, () => {
      cy.visit(path)
      cy.window().should((page) => expect(page.matchMedia("(hover: hover)").matches, "a mouse to hover with").to.equal(true))
      cy.get<HTMLElement>(".MuiButton-root:visible").then({ timeout: 60000 }, async ($buttons) => {
        await devtools("DOM.enable")
        await devtools("CSS.enable")
        await devtools("DOM.getDocument")
        const faint: string[] = []
        for (const button of $buttons) {
          for (const [state, pseudoClasses] of Object.entries(states)) {
            await force(button.ownerDocument.defaultView!, button, pseudoClasses)
            const contrast = textContrast(button)
            if (contrast < 4.5) faint.push(`${button.textContent} ${state}: ${contrast.toFixed(2)}`)
          }
        }
        expect(faint, `faint texts on ${$buttons.length} buttons`).to.deep.equal([])
      })
    })
  }
})
