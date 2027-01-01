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

const layer = (color: string) => {
  const [red, green, blue, alpha = 1] = color.match(/[\d.]+/g)!.map(Number)
  return { color: [red, green, blue] as Color, alpha }
}

// The contrast of an element's text with the fills behind it, its own and those it sits on.
export const textContrast = (element: Element) => {
  const fills: ReturnType<typeof layer>[] = []
  for (let box: Element | null = element; box && fills.at(-1)?.alpha !== 1; box = box.parentElement) fills.push(layer(getComputedStyle(box).backgroundColor))
  const behind = fills.reduceRight<Color>((under, { color, alpha }) => color.map((value, part) => value * alpha + under[part] * (1 - alpha)) as Color, [255, 255, 255])
  return contrast(layer(getComputedStyle(element).color).color, behind)
}
