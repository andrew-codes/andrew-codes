// The picture a post shows when its link is shared: its title in large letters
// on the site's dark background, under the name and a small portrait.
import { createHash } from "node:crypto"
import { join } from "node:path"
import sharp from "sharp"
import { profile } from "../../data/profile.ts"
import { asMarkupText, LATO_BLACK, missingFromLato } from "../lato/lato.server.ts"

const WIDTH = 1200
const HEIGHT = 630
// LinkedIn cuts the sides to 3:2, and X prints its own title over the bottom.
const LEFT = 164
const TEXT_WIDTH = 872
const TITLE_TOP = 142
const TITLE_BOTTOM = 522
const LINE = 1.08
const TRACK = -0.015
const LARGEST = 132
// The floor for the title: at LinkedIn's 104 px on a phone it is 9 px. The name
// beside the portrait is not held to it and stays at 46 px.
const SMALLEST = 84
const STEP = 4

const widths = new Map<string, Promise<number>>()
// In ems: measured once at 200 px.
const widthOf = (text: string) => {
  const known = widths.get(text)
  if (known) return known
  const measured = sharp({ text: { text: `<span letter_spacing="${Math.round(200 * TRACK * 1024)}">${asMarkupText(text)}</span>`, font: "Lato Black 200", fontfile: LATO_BLACK, dpi: 72, rgba: true } })
    .metadata()
    .then(({ width = 0 }) => width / 200)
  widths.set(text, measured)
  return measured
}

// Words that read badly at the end of a line.
const LEANS_ON_NEXT = /^(a|an|and|as|at|by|for|from|in|is|my|of|on|or|our|the|to|vs\.?|why|with)$/i

// The split into `count` lines whose lines are most alike in width.
const split = async (words: string[], count: number, limit: number) => {
  let best: { lines: string[]; cost: number } | undefined
  const visit = async (from: number, lines: string[], sizes: number[]): Promise<void> => {
    if (lines.length === count) {
      if (from < words.length) return
      const widest = Math.max(...sizes)
      const cost =
        sizes.reduce((sum, size) => sum + (widest - size) ** 2, 0) +
        lines.slice(0, -1).reduce((sum, line) => sum + (LEANS_ON_NEXT.test(line.split(" ").at(-1)!) ? 3 : 0) - (/[:?!.]$/.test(line) && !/vs\.$/.test(line) ? 4 : 0), 0)
      if (!best || cost < best.cost) best = { lines, cost }
      return
    }
    for (let to = from + 1; to <= words.length - (count - lines.length - 1); to++) {
      const line = words.slice(from, to).join(" ")
      const size = await widthOf(line)
      if (size > limit) break
      await visit(to, [...lines, line], [...sizes, size])
    }
  }
  await visit(0, [], [])
  return best
}

const fitFrom = async (words: string[], largest: number) => {
  for (let size = largest; size >= SMALLEST; size -= STEP) {
    const most = Math.floor((TITLE_BOTTOM - TITLE_TOP) / (size * LINE))
    for (let count = 1; count <= Math.min(most, words.length); count++) {
      const found = await split(words, count, TEXT_WIDTH / size)
      // One more line keeps a title from filling a single short row.
      if (found && !(count === 1 && words.length > 1)) return { lines: found.lines, size }
    }
  }
  return undefined
}

const fitTitle = async (title: string) => {
  // Only at these spaces: a no-break space holds two words together.
  const words = title.split(/[ \t\r\n]+/).filter(Boolean)
  const biggest = await fitFrom(words, LARGEST)
  // A little smaller with fewer lines reads better.
  for (const less of [STEP, 2 * STEP]) {
    const calmer = biggest && biggest.lines.length > 3 ? await fitFrom(words, biggest.size - less) : undefined
    if (calmer && calmer.lines.length < biggest!.lines.length) return calmer
  }
  return biggest
}

const portrait = async () => {
  const bytes = await sharp(join("app/public", profile.image)).extract({ left: 62, top: 0, width: 600, height: 600 }).resize(152, 152).jpeg({ quality: 92 }).toBuffer()
  return `data:image/jpeg;base64,${bytes.toString("base64")}`
}

// The whole picture as SVG, with the title's lines already fitted.
const layOut = async (lines: string[], size: number) => {
  const block = lines.length * size * LINE
  // Lato's capitals are 0.72 em tall, so this centers capitals, not line boxes.
  const first = TITLE_TOP + (TITLE_BOTTOM - TITLE_TOP - block) / 2 + size * (LINE / 2 + 0.36)
  const title = lines
    .map(
      (line, index) =>
        `<text x="${LEFT - size * 0.03}" y="${Math.round(first + index * size * LINE)}" font-family="Lato" font-weight="900" font-size="${size}" letter-spacing="${size * TRACK}" fill="#f0ede4">${asMarkupText(line)}</text>`,
    )
    .join("")
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${WIDTH}" height="${HEIGHT}">` +
    `<rect width="100%" height="100%" fill="#1a1917"/><rect y="${HEIGHT - 20}" width="100%" height="20" fill="#b85c38"/>` +
    `<clipPath id="c"><circle cx="${LEFT + 38}" cy="84" r="38"/></clipPath><image clip-path="url(#c)" x="${LEFT}" y="46" width="76" height="76" xlink:href="${await portrait()}"/>` +
    `<text x="${LEFT + 98}" y="100" font-family="Lato" font-weight="700" font-size="46" fill="#c9c6bb">${asMarkupText(profile.displayName)}</text>` +
    `${title}</svg>`
  )
}

const encode = (svg: string) => sharp(Buffer.from(svg)).png({ palette: true, effort: 7 }).toBuffer()

type PictureFrontmatter = { title?: string; pictureTitle?: unknown }

type PostPicture = { path: string; width: number; height: number; alt: string }

const drawPostPicture = async (slug: string, { title, pictureTitle }: PictureFrontmatter) => {
  if (pictureTitle !== undefined && (typeof pictureTitle !== "string" || !pictureTitle.trim())) {
    throw new Error(`post \`${slug}\`: \`pictureTitle\` must be text.`)
  }
  const words = String(pictureTitle ?? title ?? slug).trim()
  const strange = missingFromLato(words.replace(/[\t\r\n]/g, " "))
  if (strange) throw new Error(`post \`${slug}\`: Lato cannot draw “${strange}” in the link preview picture. Add a \`pictureTitle\` without it.`)
  const fitted = await fitTitle(words)
  if (!fitted) throw new Error(`post \`${slug}\`: the title is too long for its link preview picture (${words.length} characters). Add a shorter \`pictureTitle\`.`)
  return { words, ...fitted }
}

// Where a post's own picture is in the built site, and no other post's.
const picturePath = (slug: string) => `/images/link-previews/${encodeURIComponent(slug)}.png`

const digest = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex").slice(0, 8)

const drawn = new Map<string, Promise<{ bytes: Buffer; picture: PostPicture }>>()

const getPostPicture = (slug: string, frontmatter: PictureFrontmatter) => {
  const key = JSON.stringify([slug, frontmatter.title, frontmatter.pictureTitle])
  const known = drawn.get(key)
  if (known) return known
  const result = drawPostPicture(slug, frontmatter).then(async ({ words, lines, size }) => {
    const bytes = await encode(await layOut(lines, size))
    // The digest gives a changed picture a new address, which services then
    // fetch, while the old address keeps answering.
    const path = `${picturePath(slug)}?v=${digest(bytes)}`
    return { bytes, picture: { path, width: WIDTH, height: HEIGHT, alt: `${words}, by ${profile.displayName}` } }
  })
  drawn.set(key, result)
  return result
}

export { digest, drawPostPicture, encode, getPostPicture, HEIGHT, layOut, picturePath, SMALLEST, WIDTH }
export type { PostPicture }
