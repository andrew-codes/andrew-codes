import { profile, socialLinks } from "../../data/profile"

// The one contact detail the site publishes, and only inside the contact file:
// no page may show it, so it stays out of app/data/profile.ts, which pages and
// the agent endpoints read.
const CONTACT_EMAIL = "jas@andrew.codes"

const escapeText = (value: string) => value.replace(/[\\,;]/g, "\\$&").replace(/\n/g, "\\n")

// RFC 2426 recommends folding after 75 characters, continuing after a single
// space. This writer counts octets, which is never longer and never splits a
// character.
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

const EMAIL_PROPERTY = /^((?:[A-Za-z0-9-]+\.)?EMAIL(?:;(?:"[^"]*"|[^":])*)?:)(.*)$/i

// The file as the privacy scan has to read it: folded lines joined, so that a
// detail cannot hide across a line break. Each email property's value is given
// whole, because not every valid address looks like one to a pattern. The rest
// keeps every line, without those values, so that a property's parameters are
// searched too. The photo's base64 is dropped, since random letters there can
// look like a phone number, and a space follows each property name, so that a
// match starts at the value.
const readVCard = (vcard: string) => {
  const lines = vcard.replace(/\r?\n[ \t]/g, "").split(/\r?\n/)

  return {
    emails: lines.map((line) => EMAIL_PROPERTY.exec(line)?.[2] ?? "").filter(Boolean),
    rest: lines
      .map((line) => line.replace(EMAIL_PROPERTY, "$1").replace(/^(PHOTO;ENCODING=b[^:]*:)[A-Za-z0-9+/=]+$/i, "$1").replace(/^([^:]+):/, "$1: "))
      .join("\n"),
  }
}

export { CONTACT_EMAIL, buildVCard, readVCard }
