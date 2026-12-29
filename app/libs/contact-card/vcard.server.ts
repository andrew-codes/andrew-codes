import { profile, socialLinks } from "../../data/profile"

// The one contact detail the site publishes, and only inside the contact file:
// no page may show it, so it stays out of app/data/profile.ts, which pages and
// the agent endpoints read.
const CONTACT_EMAIL = "jas@andrew.codes"

const escapeText = (value: string) => value.replace(/[\\,;]/g, "\\$&").replace(/\n/g, "\\n")

// RFC 2426 limits a line to 75 octets; a longer one continues on the next line
// after a single space.
const fold = (line: string) => {
  const lines = [""]
  for (const char of line) {
    if (Buffer.byteLength(lines[lines.length - 1] + char) > 75) lines.push(" ")
    lines[lines.length - 1] += char
  }
  return lines.join("\r\n")
}

const buildVCard = (photoJpeg: Buffer) => {
  const [givenName, ...familyName] = profile.displayName.split(" ")
  const links = [{ label: "Website", url: profile.url }, ...socialLinks]

  return [
    "BEGIN:VCARD",
    "VERSION:3.0",
    `N:${escapeText(familyName.join(" "))};${escapeText(givenName)};;;`,
    `FN:${escapeText(profile.displayName)}`,
    `ORG:${escapeText(profile.currentRole.company)}`,
    `TITLE:${escapeText(profile.currentRole.title)}`,
    `EMAIL;TYPE=INTERNET;TYPE=WORK:${CONTACT_EMAIL}`,
    // The grouped X-ABLabel is how Apple's Contacts names a link.
    ...links.flatMap(({ label, url }, index) => [`item${index + 1}.URL:${url}`, `item${index + 1}.X-ABLabel:${label}`]),
    `PHOTO;ENCODING=b;TYPE=JPEG:${photoJpeg.toString("base64")}`,
    "END:VCARD",
    "",
  ]
    .map(fold)
    .join("\r\n")
}

// The file as the privacy scan has to read it: folded lines joined, so that a
// detail cannot hide across a line break; the photo's base64 dropped, since
// random letters there can look like a phone number; and a space after each
// property name, so that a match starts at the value.
const readableVCard = (vcard: string) =>
  vcard
    .replace(/\r?\n[ \t]/g, "")
    .replace(/^(PHOTO;ENCODING=b[^:\r\n]*:)[A-Za-z0-9+/=]+$/gm, "$1")
    .replace(/^([^:\r\n]+):/gm, "$1: ")

export { CONTACT_EMAIL, buildVCard, readableVCard }
