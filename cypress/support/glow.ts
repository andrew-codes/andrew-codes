export type Glow = { left: number; right: number }

const loadPicture = (base64: string) =>
  fetch(`data:image/png;base64,${base64}`)
    .then((response) => response.blob())
    .then((blob) => createImageBitmap(blob))

// The share of a box's left and right edge that glows, from 0 to 1, over the
// part of the box on the screen. Read from a picture: the styles are the same
// whether a glow shows or its cover hides it.
export const readGlow = (box: () => Cypress.Chainable<JQuery<HTMLElement>>): Cypress.Chainable<Glow> => {
  let file = ""
  cy.screenshot({ capture: "viewport", overwrite: true, onAfterScreenshot: (_, { path }) => (file = path) })
  return box().then(([element]) => {
    const { left, right, top, bottom } = element.getBoundingClientRect()
    const { innerWidth, innerHeight } = element.ownerDocument.defaultView!

    return cy
      .then(() => cy.readFile(file, "base64"))
      .then(loadPicture)
      .then((picture) => {
        const canvas = document.createElement("canvas")
        canvas.width = picture.width
        canvas.height = picture.height
        const context = canvas.getContext("2d")!
        context.drawImage(picture, 0, 0)
        const scale = picture.width / innerWidth

        const share = (x: number) => {
          const from = Math.ceil(Math.max(top, 0) * scale)
          const to = Math.floor(Math.min(bottom, innerHeight) * scale)
          const { data } = context.getImageData(Math.floor(x * scale), from, 1, to - from)
          const warm = Array.from({ length: to - from }, (_, row) => data[row * 4] - data[row * 4 + 2] > 30)
          return warm.filter(Boolean).length / warm.length
        }

        // 4px into the box, where a glow is still strong.
        return { left: share(left + 4), right: share(right - 4) }
      })
  })
}
