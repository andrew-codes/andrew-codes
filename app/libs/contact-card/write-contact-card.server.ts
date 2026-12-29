import { writeFile } from "node:fs/promises"
import { join } from "node:path"
import sharp from "sharp"
import { contactCard, profile } from "../../data/profile"
import { buildVCard } from "./vcard.server"

const PHOTO_PIXELS = 512

// Contacts apps do not all read WebP, so the headshot goes in as a JPEG. sharp
// leaves the source's metadata behind unless asked to keep it.
const writeContactCard = async (clientDirectory: string) => {
  const photo = await sharp(join("app/public", profile.image)).resize(PHOTO_PIXELS, PHOTO_PIXELS).jpeg({ quality: 85 }).toBuffer()
  await writeFile(join(clientDirectory, contactCard.path), buildVCard(photo))
}

export { writeContactCard }
