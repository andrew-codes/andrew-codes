type Box = () => Cypress.Chainable<JQuery<HTMLElement>>
type Edges<T> = { left: T; right: T }
type Color = [red: number, green: number, blue: number]
type Picture = (x: number, y: number) => Color

const decode = (base64: string) =>
  fetch(`data:image/png;base64,${base64}`)
    .then((response) => response.blob())
    .then((blob) => createImageBitmap(blob))

// The colors on the screen, by the page's own pixels. A glow is read from a
// picture, because the styles are the same whether it shows or its cover hides
// it.
const takePicture = (): Cypress.Chainable<Picture> => {
  let file = ""
  cy.screenshot({ capture: "viewport", overwrite: true, onAfterScreenshot: (_, { path }) => (file = path) })
  return cy.window().then(({ innerWidth }) =>
    cy
      .then(() => cy.readFile(file, "base64"))
      .then(decode)
      .then((image) => {
        const canvas = document.createElement("canvas")
        canvas.width = image.width
        canvas.height = image.height
        const context = canvas.getContext("2d")!
        context.drawImage(image, 0, 0)
        const { data } = context.getImageData(0, 0, image.width, image.height)
        const scale = image.width / innerWidth

        return (x: number, y: number): Color => {
          const start = (Math.floor(y * scale) * image.width + Math.floor(x * scale)) * 4
          return [data[start], data[start + 1], data[start + 2]]
        }
      }),
  )
}

// The text of a table is at most 13 more red than blue.
const isGlow = ([red, , blue]: Color) => red - blue > 15

const between = (from: number, to: number) => Array.from({ length: Math.floor(to) - Math.ceil(from) }, (_, step) => Math.ceil(from) + step)

// The share of a box's left and right edge that glows, from 0 to 1, over the
// part of the box on the screen.
export const readGlow = (box: Box): Cypress.Chainable<Edges<number>> =>
  takePicture().then((colorAt) =>
    box().then(([element]) => {
      const { left, right, top, bottom } = element.getBoundingClientRect()
      const rows = between(Math.max(top, 0), Math.min(bottom, element.ownerDocument.defaultView!.innerHeight))
      const share = (x: number) => rows.map((y) => colorAt(x, y)).filter(isGlow).length / rows.length

      // 4px into the box, where a glow is still strong.
      return { left: share(left + 4), right: share(right - 4) }
    }),
  )

// WCAG 2.2, relative luminance and contrast ratio.
const luminance = (color: Color) => {
  const [red, green, blue] = color.map((value) => value / 255).map((value) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4))
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue
}

const contrast = (one: Color, other: Color) => {
  const [dark, light] = [luminance(one), luminance(other)].sort((a, b) => a - b)
  return (light + 0.05) / (dark + 0.05)
}

// What is drawn behind the headings of a table, in the 16px at each edge of its
// box: whether it glows, and the lowest contrast that the headings have with it.
export const readHeadings = (box: Box): Cypress.Chainable<Edges<{ glows: boolean; contrast: number }>> =>
  takePicture().then((colorAt) =>
    box().then(([element]) => {
      const { left, right } = element.getBoundingClientRect()
      const heading = element.querySelector("th")!
      const text = getComputedStyle(heading).color.match(/\d+/g)!.map(Number) as Color
      // Above the letters, in the padding of the heading.
      const y = heading.getBoundingClientRect().top + 4

      const read = (from: number, to: number) => {
        const colors = between(from, to).map((x) => colorAt(x, y))
        return { glows: colors.some(isGlow), contrast: Math.min(...colors.map((color) => contrast(text, color))) }
      }

      return { left: read(left, left + 16), right: read(right - 16, right) }
    }),
  )
