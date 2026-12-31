import { join, resolve } from "node:path"
import sharp from "sharp"
import { profile } from "../../data/profile.ts"

const BACKGROUND = "#1a1917"
const RUST = "#b85c38"
const TEXT = "#e2e0d8"

// On macOS text is drawn by CoreText, which ignores a font file and uses a
// stand-in for Lato, unless fontconfig is chosen and given a setup of its own.
// Both are read once, when the first picture is drawn.
process.env.PANGOCAIRO_BACKEND = "fontconfig"
process.env.FONTCONFIG_FILE = resolve("app/libs/wallet-card/fonts.conf")

const headshotPath = () => join("app/public", profile.image)

// The headshot in a circle with the rust ring, on a transparent square.
const ringedHeadshot = async (size: number) => {
  const ring = Math.round(size / 55)
  const radius = size / 2
  const photo = await sharp(headshotPath())
    .resize(size, size)
    .composite([{ input: Buffer.from(`<svg width="${size}" height="${size}"><circle cx="${radius}" cy="${radius}" r="${radius}"/></svg>`), blend: "dest-in" }])
    .png()
    .toBuffer()

  return sharp(photo)
    .composite([{ input: Buffer.from(`<svg width="${size}" height="${size}"><circle cx="${radius}" cy="${radius}" r="${radius - ring / 2}" fill="none" stroke="${RUST}" stroke-width="${ring}"/></svg>`) }])
    .png()
    .toBuffer()
}

const asMarkupText = (text: string) => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")

// Pango markup in the site's heaviest font, fitted within a box.
const latoBlack = (markup: string, width: number, height: number) =>
  sharp({
    text: {
      text: markup,
      font: "Lato Black",
      fontfile: "app/public/fonts/Lato-Black.ttf",
      rgba: true,
      width,
      height,
    },
  })
    .png()
    .toBuffer()

// The background of the iOS 27 layout, 358 by 448 points, which Wallet scales to
// the card's height. Measured on an iPhone running iOS 27, Wallet's QR tile then
// starts 207 points down the picture, higher than Apple's drawing of this style
// shows it, and the logo ends about 33 points down. The headshot and the name
// sit between. The name is part of the picture, which keeps it large under the
// headshot without sharing the title's primary row.
const artwork = async (scale: number) => {
  const width = 358 * scale
  const diameter = 120 * scale
  const name = await latoBlack(`<span foreground="${TEXT}">${asMarkupText(profile.displayName)}</span>`, 280 * scale, 24 * scale)
  const { width: nameWidth = 0 } = await sharp(name).metadata()
  return sharp({ create: { width, height: 448 * scale, channels: 4, background: BACKGROUND } })
    .composite([
      { input: await ringedHeadshot(diameter), left: Math.round((width - diameter) / 2), top: 40 * scale },
      { input: name, left: Math.round((width - nameWidth) / 2), top: 170 * scale },
    ])
    .png()
    .toBuffer()
}

// The site's name, fitted within a logo's box.
const wordmark = (width: number, height: number) => latoBlack(`<span foreground="${TEXT}">andrew</span><span foreground="#c97a58">.codes</span>`, width, height)

// Every picture in the card, by the file name Wallet looks for.
const buildPassImages = async (): Promise<Record<string, Buffer>> => {
  const images: Record<string, Buffer> = {
    "icon.png": await sharp(headshotPath()).resize(38, 38).png().toBuffer(),
  }
  for (const scale of [2, 3]) {
    images[`icon@${scale}x.png`] = await sharp(headshotPath())
      .resize(38 * scale, 38 * scale)
      .png()
      .toBuffer()
    images[`artwork@${scale}x.png`] = await artwork(scale)
    images[`logo@${scale}x.png`] = await wordmark(136 * scale, 30 * scale)
    images[`primaryLogo@${scale}x.png`] = await wordmark(126 * scale, 30 * scale)
    images[`thumbnail@${scale}x.png`] = await ringedHeadshot(90 * scale)
  }
  return images
}

export { buildPassImages }
