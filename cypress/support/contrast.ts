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

// For a color as the browser computes it, such as "rgb(74, 73, 67)".
export const contrastOnWhite = (color: string) => contrast(color.match(/[\d.]+/g)!.slice(0, 3).map(Number) as Color, [255, 255, 255])
