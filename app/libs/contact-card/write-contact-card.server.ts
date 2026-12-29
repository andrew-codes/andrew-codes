import { writeFile } from "node:fs/promises"
import { join } from "node:path"
import sharp from "sharp"
import { contactCard, profile } from "../../data/profile"
import { buildVCard } from "./vcard.server"

const PHOTO_PIXELS = 512

// Contacts apps do not all read WebP, so the headshot goes in as a JPEG. sharp
// leaves the source's metadata behind unless asked to keep it.
const contactPhoto = (source: string | Buffer) => sharp(source).resize(PHOTO_PIXELS, PHOTO_PIXELS).jpeg({ quality: 85 }).toBuffer()

const writeContactCard = async (clientDirectory: string) => {
  const photo = await contactPhoto(join("app/public", profile.image))
  await writeFile(join(clientDirectory, contactCard.path), buildVCard(photo))
}

export { contactPhoto, writeContactCard }
