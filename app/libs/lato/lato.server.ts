// The site's Lato, for pictures drawn with sharp.
import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import sharp from "sharp"

const LATO_BLACK = "app/public/fonts/Lato-Black.ttf"

// On macOS text is drawn by CoreText, which ignores a font file and uses a
// stand-in for Lato, unless fontconfig is chosen and given a setup of its own.
// Both are read once, when the first picture is drawn.
process.env.PANGOCAIRO_BACKEND = "fontconfig"
process.env.FONTCONFIG_FILE = resolve("app/libs/lato/fonts.conf")

// For Pango markup and for SVG text.
const asMarkupText = (text: string) => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")

// Pango markup in the site's heaviest font, fitted within a box.
const latoBlack = (markup: string, width: number, height: number) =>
  sharp({ text: { text: markup, font: "Lato Black", fontfile: LATO_BLACK, rgba: true, width, height } })
    .png()
    .toBuffer()

// The ranges of code points a TrueType font has a glyph for, from its `cmap`
// table: the Windows full Unicode subtable (format 12) or else the basic one
// (format 4).
const readCoverage = (file: string) => {
  const font = readFileSync(file)
  let cmap = 0
  for (let record = 12; record < 12 + font.readUInt16BE(4) * 16; record += 16) {
    if (font.toString("latin1", record, record + 4) === "cmap") cmap = font.readUInt32BE(record + 8)
  }
  const subtables = new Map<string, number>()
  for (let record = cmap + 4; record < cmap + 4 + font.readUInt16BE(cmap + 2) * 8; record += 8) {
    subtables.set(`${font.readUInt16BE(record)}/${font.readUInt16BE(record + 2)}`, cmap + font.readUInt32BE(record + 4))
  }

  const full = subtables.get("3/10")
  if (full !== undefined && font.readUInt16BE(full) === 12) {
    return Array.from({ length: font.readUInt32BE(full + 12) }, (_, group) => [font.readUInt32BE(full + 16 + group * 12), font.readUInt32BE(full + 20 + group * 12)])
  }

  const basic = subtables.get("3/1")
  if (basic === undefined || font.readUInt16BE(basic) !== 4) throw new Error(`${file}: no Unicode character map that can be read`)
  const size = font.readUInt16BE(basic + 6)
  const ranges: number[][] = []
  for (let segment = 0; segment < size; segment += 2) {
    const end = font.readUInt16BE(basic + 14 + segment)
    const start = font.readUInt16BE(basic + 16 + size + segment)
    const delta = font.readUInt16BE(basic + 16 + size * 2 + segment)
    const offsetAt = basic + 16 + size * 3 + segment
    const offset = font.readUInt16BE(offsetAt)
    for (let code = start; code <= end && code < 0xffff; code++) {
      const listed = offset === 0 ? code : font.readUInt16BE(offsetAt + offset + (code - start) * 2)
      const glyph = offset !== 0 && listed === 0 ? 0 : (listed + delta) & 0xffff
      if (glyph !== 0) ranges.push([code, code])
    }
  }
  return ranges
}

let coverage: number[][] | undefined

// The first character of the text that Lato Black has no glyph for.
const missingFromLato = (text: string) => {
  coverage ??= readCoverage(LATO_BLACK)
  return [...text].find((character) => {
    const code = character.codePointAt(0)!
    return !coverage!.some(([start, end]) => code >= start && code <= end)
  })
}

export { LATO_BLACK, asMarkupText, latoBlack, missingFromLato }
