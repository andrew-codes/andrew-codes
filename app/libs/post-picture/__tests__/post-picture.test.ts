import { createHash } from "node:crypto"
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import sharp from "sharp"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { missingFromLato } from "../../lato/lato.server"
import { digest, drawPostPicture, getPostPicture, layOut } from "../picture.server"
import { checkPostPictures } from "../write-pictures.server"

// mulberry32: the same titles on every run.
const seeded = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

// The limits as the approved plan states them, not as the code has them.
const WIDTH = 1200
const HEIGHT = 630
const SMALLEST = 84
const shortHash = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex").slice(0, 8)

// Wide letters, descenders, accented capitals, punctuation and markup characters.
const WORDS = ["a", "the", "to", "vs.", "I", "Why?", "Estimates:", "Forecasting", "WWW", "MMMMMMMM", "jiggly", "ÉLÈVE", "Ågström", "Q&A", "<div>", "fjord", "“quoted”", "Kubernetes-in-Production", "…", "@home", "1000%"]

const pixels = async (svg: string) => (await sharp(Buffer.from(svg)).removeAlpha().raw().toBuffer({ resolveWithObject: true })).data

// The box around every pixel that the title's letters change.
const inkBox = async (lines: string[], size: number) => {
  const [without, withTitle] = await Promise.all([layOut([], size).then(pixels), layOut(lines, size).then(pixels)])
  const box = { left: WIDTH, right: 0, top: HEIGHT, bottom: 0 }
  for (let y = 0; y < HEIGHT; y++) {
    for (let x = 0; x < WIDTH; x++) {
      const at = (y * WIDTH + x) * 3
      if (without[at] === withTitle[at] && without[at + 1] === withTitle[at + 1] && without[at + 2] === withTitle[at + 2]) continue
      box.left = Math.min(box.left, x)
      box.right = Math.max(box.right, x)
      box.top = Math.min(box.top, y)
      box.bottom = Math.max(box.bottom, y)
    }
  }
  return box
}

describe("a post's link preview picture", () => {
  // Rule: every title is either drawn whole, at 84 px or more, within x 128 to
  // 1072 and above y 522, or the build asks for a pictureTitle.
  it("keeps every title it draws whole, large and inside the safe area, over 300 seeded titles", { timeout: 120_000 }, async () => {
    const random = seeded(283)
    let drawn = 0
    let refused = 0
    for (let index = 0; index < 300; index++) {
      const title = Array.from({ length: 1 + Math.floor(random() * 14) }, () => WORDS[Math.floor(random() * WORDS.length)]).join(" ")
      const result = await drawPostPicture("post", { title }).catch((error: Error) => error)
      if (result instanceof Error) {
        expect(result.message, title).toContain("pictureTitle")
        refused++
        continue
      }
      drawn++
      expect(result.lines.join(" "), title).toBe(title)
      expect(result.size, title).toBeGreaterThanOrEqual(SMALLEST)
      const box = await inkBox(result.lines, result.size)
      expect(box.left, title).toBeGreaterThanOrEqual(128)
      expect(box.right, title).toBeLessThan(1072)
      expect(box.bottom, title).toBeLessThan(522)
      // Below the portrait and the name.
      expect(box.top, title).toBeGreaterThan(122)
    }
    expect(drawn).toBeGreaterThan(100)
    expect(refused).toBeGreaterThan(30)
  })

  it("asks for a pictureTitle for a long title or a character Lato lacks, and draws the one given", async () => {
    const long = "Everything I Wish I Had Known Before Moving Our Whole Engineering Organization From Estimates to Forecasts"
    await expect(drawPostPicture("a-post", { title: long })).rejects.toThrow(/`a-post`.*too long.*pictureTitle/)
    await expect(drawPostPicture("a-post", { title: "Ship it 🚀" })).rejects.toThrow(/`a-post`.*Lato cannot draw “🚀”.*pictureTitle/)
    await expect(drawPostPicture("a-post", { title: long, pictureTitle: "From Estimates to Forecasts" })).resolves.toMatchObject({ words: "From Estimates to Forecasts" })
    expect(missingFromLato("Café šží – “ok” ™…")).toBeUndefined()
    expect(missingFromLato("Čeština")).toBe("Č")
  })
})

describe("a post's picture and its address", () => {
  it("is a 1200 by 630 PNG whose address ends in eight characters of its SHA-256", async () => {
    // The published SHA-256 of "abc" begins ba7816bf.
    expect(digest(Buffer.from("abc"))).toBe("ba7816bf")
    const { bytes, picture } = await getPostPicture("a-post", { title: "Agile Estimation" })
    expect(await sharp(bytes).metadata()).toMatchObject({ width: 1200, height: 630, format: "png" })
    expect(picture).toMatchObject({ path: `/images/link-previews/a-post.png?v=${shortHash(bytes)}`, width: 1200, height: 630 })
  })
})

// Rule: the check passes only when every post page names a picture of its own
// that the build holds, and otherwise names every post that does not.
describe("the check of the built post pages", () => {
  const FAULTS = [
    "none",
    "no page",
    "no tag",
    "relative address",
    "other origin",
    "headshot",
    "missing file",
    "shared picture",
    "wrong size",
    "twitter differs",
    "no twitter",
    "stale address",
    "extra query",
    "malformed escape",
    "tags outside head",
    "tags before head",
  ] as const
  type Fault = (typeof FAULTS)[number]
  const SLUGS = ["first", "second", "third"]
  let client: string
  const pictures = new Map<string, Buffer>()

  beforeAll(async () => {
    client = await mkdtemp(join(tmpdir(), "post-pictures-"))
    const blank = (width: number, background: string) =>
      sharp({ create: { width, height: HEIGHT, channels: 3, background } })
        .png()
        .toBuffer()
    await mkdir(join(client, "images/link-previews"), { recursive: true })
    for (const [index, slug] of SLUGS.entries()) {
      pictures.set(slug, await blank(WIDTH, ["#100000", "#001000", "#000010"][index]))
      pictures.set(`${slug}-small`, await blank(WIDTH - 1, ["#100000", "#001000", "#000010"][index]))
    }
    for (const [name, bytes] of pictures) await writeFile(join(client, `images/link-previews/${name}.png`), bytes)
    await writeFile(join(client, "images/andrew-smith.webp"), await blank(WIDTH, "#333333"))
    for (const slug of SLUGS) await mkdir(join(client, "posts", slug), { recursive: true })
  })
  afterAll(() => rm(client, { recursive: true, force: true }))

  const address = (name: string, bytes = pictures.get(name)!) => `https://andrew.codes/images/link-previews/${name}.png?v=${shortHash(bytes)}`

  const writePage = async (slug: string, fault: Fault) => {
    const file = join(client, "posts", slug, "index.html")
    // The wrong size is the post's own file, so that only its size is wrong.
    await writeFile(join(client, `images/link-previews/${slug}.png`), pictures.get(fault === "wrong size" ? `${slug}-small` : slug)!)
    if (fault === "no page") return rm(file, { force: true })
    // A shared picture is the next post's.
    if (fault === "missing file") await rm(join(client, `images/link-previews/${slug}.png`))
    const other = SLUGS[(SLUGS.indexOf(slug) + 1) % SLUGS.length]
    const image =
      {
        "relative address": `/images/link-previews/${slug}.png`,
        "other origin": address(slug).replace("andrew.codes", "example.com"),
        headshot: "https://andrew.codes/images/andrew-smith.webp",
        "shared picture": address(other),
        "wrong size": address(slug, pictures.get(`${slug}-small`)!),
        "stale address": address(slug, Buffer.from("old")),
        "extra query": `${address(slug)}&amp;w=1`,
        "malformed escape": `https://andrew.codes/images/link-previews/%E0%A4%A.png`,
      }[fault as string] ?? address(slug)
    const og = fault === "no tag" ? "" : `<meta property="og:image" content="${image}"/>`
    const twitter = fault === "no twitter" ? "" : `<meta name="twitter:image" content="${fault === "twitter differs" ? address(other) : image}"/>`
    const tags = `${og}${twitter}`
    await writeFile(file, fault === "tags outside head" ? `<head><!--${tags}--></head><body>${tags}</body>` : fault === "tags before head" ? `${tags}<head></head>` : `<head>${tags}</head>`)
  }

  it("names exactly the failing posts, for every combination of faults in three posts", { timeout: 120_000 }, async () => {
    for (const first of FAULTS) {
      for (const second of FAULTS) {
        for (const third of FAULTS) {
          const faults = [first, second, third]
          await Promise.all(SLUGS.map((slug, index) => writePage(slug, faults[index])))
          const message = await checkPostPictures(client, SLUGS).then(
            () => "",
            (error: Error) => error.message,
          )
          const named = SLUGS.filter((slug) => message.includes(`- post \`${slug}\``))
          const expected = SLUGS.filter((_, index) => faults[index] !== "none")
          expect(named, faults.join(", ")).toEqual(expected)
        }
      }
    }
  })
})
