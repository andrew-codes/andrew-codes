import { mkdtemp, readFile, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import sharp from "sharp"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { buildVCard } from "../vcard.server"
import { contactPhoto, writeContactCard } from "../write-contact-card.server"

// Intent: "Save my contact" gives a vCard 3.0 file with the name, company,
// title, work email, the three labelled links and the headshot as a 512 pixel
// JPEG.
describe("contact card file", () => {
  let directory: string
  let file: string
  let lines: string[]

  beforeAll(async () => {
    directory = await mkdtemp(join(tmpdir(), "contact-card-"))
    await writeContactCard(directory)
    file = await readFile(join(directory, "andrew-smith.vcf"), "utf8")
    // A line starting with a space continues the one before (RFC 2426).
    lines = file.replaceAll("\r\n ", "").split("\r\n")
  })

  afterAll(() => rm(directory, { recursive: true, force: true }))

  it("holds the professional details and links", () => {
    expect(lines.filter((line) => !line.startsWith("PHOTO"))).toEqual([
      "BEGIN:VCARD",
      "VERSION:3.0",
      "N:Smith;Andrew;;;",
      "FN:Andrew Smith",
      "ORG:Atlassian",
      "TITLE:Principal Software Engineer",
      "EMAIL;TYPE=INTERNET;TYPE=WORK:jas@andrew.codes",
      "item1.URL:https://andrew.codes",
      "item1.X-ABLabel:Website",
      "item2.URL:https://linkedin.com/in/JamesAndrewSmith",
      "item2.X-ABLabel:LinkedIn",
      "item3.URL:https://github.com/andrew-codes",
      "item3.X-ABLabel:GitHub",
      "END:VCARD",
      "",
    ])
  })

  it("carries the headshot as a 512 pixel JPEG", async () => {
    const photo = lines.find((line) => line.startsWith("PHOTO;ENCODING=b;TYPE=JPEG:"))!
    const metadata = await sharp(Buffer.from(photo.split(":")[1], "base64")).metadata()

    expect(metadata).toMatchObject({ format: "jpeg", width: 512, height: 512 })
  })

  // Intent: the public file gives away nothing beyond the listed details, so a
  // headshot replaced by a camera original must not bring its metadata.
  it("leaves behind the source picture's metadata", async () => {
    const source = await sharp("app/public/images/andrew-smith.webp")
      .withExif({ IFD0: { Copyright: "Andrew Smith" }, IFD3: { GPSLatitudeRef: "N", GPSLatitude: "33/1 45/1 0/1" } })
      .toBuffer()
    expect((await sharp(source).metadata()).exif).toBeDefined()

    const metadata = await sharp(await contactPhoto(source)).metadata()

    expect(metadata.exif).toBeUndefined()
    expect(metadata.xmp).toBeUndefined()
  })

  // Rule: whatever the photo's length, every line stays within vCard's 75
  // octets and joining the lines gives the photo back. The lengths cover the
  // value ending at every column of a folded line.
  it("folds a photo of any length up to 600 bytes without losing any of it", () => {
    for (let length = 1; length <= 600; length++) {
      const photo = Buffer.from(Array.from({ length }, (_, index) => (index * 37) % 256))
      const card = buildVCard(photo)

      expect(card.split("\r\n").filter((line) => Buffer.byteLength(line) > 75 || line.includes("\n")), `${length} bytes`).toEqual([])
      const value = card.replaceAll("\r\n ", "").split("PHOTO;ENCODING=b;TYPE=JPEG:")[1].split("\r\n")[0]
      expect(Buffer.from(value, "base64").equals(photo), `${length} bytes`).toBe(true)
    }
  })
})
