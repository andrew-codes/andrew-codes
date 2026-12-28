// The names the browser computes for every element of this role on the open page. Elements hidden from its accessibility tree are left out.
// It reads the page once and does not retry, so wait for the element first. Chromium browsers only, Electron included.
export const namesOf = (role: string) =>
  cy.then(async () => {
    const devtools = (command: string, params: object) => Cypress.automation("remote:debugger:protocol", { command, params })
    // Cypress shows the page in a frame of its own window.
    const page = await devtools("Runtime.evaluate", { expression: 'document.querySelector("iframe.aut-iframe").contentDocument' })
    const { nodes } = await devtools("Accessibility.queryAXTree", { objectId: page.result.objectId, role })
    return (nodes as { ignored: boolean; name?: { value: string } }[]).filter(({ ignored }) => !ignored).map(({ name }) => name?.value ?? "")
  })
