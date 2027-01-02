export type Color = [red: number, green: number, blue: number]

// WCAG 2.2, relative luminance and contrast ratio.
const luminance = (color: Color) => {
  const [red, green, blue] = color.map((value) => value / 255).map((value) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4))
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue
}

export const contrast = (one: Color, other: Color) => {
  const [dark, light] = [luminance(one), luminance(other)].sort((a, b) => a - b)
  return (light + 0.05) / (dark + 0.05)
}

type Layer = { color: Color; alpha: number }

const layer = (color: string): Layer => {
  const parts =
    color
      .match(/^rgba?\((.+)\)$/)?.[1]
      .split(/[\s,/]+/)
      .map(Number) ?? []
  if (parts.length < 3 || parts.some(Number.isNaN)) throw new Error(`Not a color this can read: "${color}"`)
  const [red, green, blue, alpha = 1] = parts
  return { color: [red, green, blue], alpha }
}

const paint = (under: Color, { color, alpha }: Layer) => color.map((value, part) => value * alpha + under[part] * (1 - alpha)) as Color

// What shows where a color as the browser computes it, such as "rgba(74, 73, 67, 0.5)", lies over another one.
export const over = (color: string, under: Color) => paint(under, layer(color))

const withAncestors = (element: Element | null): Element[] => (element ? [...withAncestors(element.parentElement), element] : [])

// The ink on white, inside all the boxes. A see-through box fades its fill and what it holds together. Pictures, gradients and blending are left out, because the styles alone do not tell what they show.
const drawn = ([box, ...inside]: Element[], ink: string, fills: boolean, under: Color = [255, 255, 255]): Color => {
  if (!box) return over(ink, under)
  const { backgroundColor, opacity } = getComputedStyle(box)
  return paint(under, { color: drawn(inside, ink, fills, fills ? over(backgroundColor, under) : under), alpha: Number(opacity) })
}

export const backdrop = (element: Element, fills = true) => drawn(withAncestors(element), "rgba(0, 0, 0, 0)", fills)

const inkContrast = (element: Element, ink: string, fills: boolean) => contrast(drawn(withAncestors(element), ink, fills), backdrop(element, fills))

// The contrast of an element's text with the fills behind it, its own and those it sits on.
export const textContrast = (element: Element) => inkContrast(element, getComputedStyle(element).color, true)

// The contrast of an element's focus ring with the fill it lies on or the one around the element, whichever is lower.
export const ringContrast = (element: HTMLElement) => {
  const ring = drawn(withAncestors(element), getComputedStyle(element).outlineColor, true)
  return Math.min(...[element, element.parentElement!].map((box) => contrast(ring, backdrop(box))))
}

// A browser can leave the fills out, so this is the lower contrast of a printout with them and one without.
export const printedContrast = (element: Element, ink = getComputedStyle(element).color) => Math.min(...[true, false].map((fills) => inkContrast(element, ink, fills)))
