export type Color = [red: number, green: number, blue: number]

const WHITE: Color = [255, 255, 255]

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
  const parts = color.match(/^rgba?\((.+)\)$/)?.[1].split(/[\s,/]+/).map(Number) ?? []
  if (parts.length < 3 || parts.some(Number.isNaN)) throw new Error(`Not a color this can read: "${color}"`)
  const [red, green, blue, alpha = 1] = parts
  return { color: [red, green, blue], alpha }
}

const paint = (under: Color, { color, alpha }: Layer) => color.map((value, part) => value * alpha + under[part] * (1 - alpha)) as Color

// The contrast of an element's text with the fills behind it, its own and those it sits on.
export const textContrast = (element: Element) => {
  const fills: Layer[] = []
  for (let box: Element | null = element; box && fills.at(-1)?.alpha !== 1; box = box.parentElement) fills.push(layer(getComputedStyle(box).backgroundColor))
  const behind = fills.reduceRight(paint, [255, 255, 255] as Color)
  return contrast(paint(behind, layer(getComputedStyle(element).color)), behind)
}

// What shows where a color as the browser computes it, such as "rgba(74, 73, 67, 0.5)", lies over another one.
export const over = (color: string, backdrop: Color, opacity = 1) => {
  const [red, green, blue, alpha = 1] = color.match(/[\d.]+/g)!.map(Number)
  return [red, green, blue].map((value, index) => value * alpha * opacity + backdrop[index] * (1 - alpha * opacity)) as Color
}

const withAncestors = (element: Element | null): Element[] => (element ? [...withAncestors(element.parentElement), element] : [])

// White paper with the backgrounds of the element and everything around it.
export const printedBackdrop = (element: Element) => withAncestors(element).reduce((backdrop, layer) => over(getComputedStyle(layer).backgroundColor, backdrop), WHITE)

// A browser can leave the backgrounds out, so this is the lower contrast of a printout with them and one without.
export const printedContrast = (element: Element, color = getComputedStyle(element).color) => {
  const opacity = withAncestors(element).reduce((all, layer) => all * Number(getComputedStyle(layer).opacity), 1)
  return Math.min(...[WHITE, printedBackdrop(element)].map((backdrop) => contrast(over(color, backdrop, opacity), backdrop)))
}
