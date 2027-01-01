const devtools = (command: string, params: object) => Cypress.automation("remote:debugger:protocol", { command, params })

// The names the browser computes for every element of this role on the open page. Elements hidden from its accessibility tree are left out.
// A selector limits it to the elements that match and what they hold.
// It reads the page once and does not retry, so wait for the element first. Chromium browsers only, Electron included.
export const namesOf = (role: string, selector = ":root") =>
  cy.then(async () => {
    // Cypress shows the page in a frame of its own window.
    const found = await devtools("Runtime.evaluate", {
      expression: `[...document.querySelector("iframe.aut-iframe").contentDocument.querySelectorAll(${JSON.stringify(selector)})]`,
    })
    const { result } = await devtools("Runtime.getProperties", { objectId: found.result.objectId, ownProperties: true })
    const names: string[] = []
    for (const { value } of (result as { value?: { subtype?: string; objectId: string } }[]).filter(({ value }) => value?.subtype === "node")) {
      const { nodes } = await devtools("Accessibility.queryAXTree", { objectId: value!.objectId, role })
      names.push(...(nodes as { ignored: boolean; name?: { value: string } }[]).filter(({ ignored }) => !ignored).map(({ name }) => name?.value ?? ""))
    }
    return names
  })

// Real key presses. Chromium browsers only, Electron included.
const press = (key: { key: string; code: string; windowsVirtualKeyCode: number; modifiers?: number; text?: string }) =>
  cy.then(async () => {
    for (const type of [key.text ? "keyDown" : "rawKeyDown", "keyUp"]) {
      await devtools("Input.dispatchKeyEvent", { type, ...key })
    }
  })

export const pressTab = () => press({ key: "Tab", code: "Tab", windowsVirtualKeyCode: 9 })
// cy.press() can send Tab only without Shift.
export const pressShiftTab = () => press({ key: "Tab", code: "Tab", windowsVirtualKeyCode: 9, modifiers: 8 })
// A link ignores the Enter that cy.type makes up.
export const pressEnter = () => press({ key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, text: "\r" })

// Whatever shows a focus ring for this element: itself, or something inside it.
export const ringedIn = (element: HTMLElement) =>
  [element, ...element.querySelectorAll<HTMLElement>("*")].filter((candidate) => {
    const { outlineStyle, outlineWidth } = getComputedStyle(candidate)
    return outlineStyle !== "none" && parseFloat(outlineWidth) > 0
  })
