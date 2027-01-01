import { readdirSync, readFileSync, statSync } from "node:fs"
import { extname, join, relative } from "node:path"
import { contactCard } from "../../data/profile"
import { CONTACT_EMAIL, readVCard } from "../contact-card/vcard.server"
import { postAddress, sharePlaces } from "../share"

// Privacy gate shared by the Vitest suite and the Cypress e2e task. It walks a
// build directory for contact details the site must not expose: text artifacts
// are scanned for email addresses, mailto/tel links, phone numbers and street
// addresses, browser scripts for email addresses only, and binary files and
// stylesheets are not read. The exceptions are listed in ALLOWED, each by exact
// file and match, and in a post's own page the whole href of its Share by email
// link, which names no one. Files are found by extension so anything a later task adds to
// the build output is covered without a hand-kept list.

export const FORBIDDEN: Record<string, RegExp> = {
  email: /[^\s@"'<>()[\]\\]+@[^\s@"'<>()[\]\\]+\.[a-z]{2,}/i,
  "mailto/tel link": /\b(mailto|tel):/i,
  // Grouped NANP numbers ("555 555 0142", "(555) 555-0142", "+1.555.555.0142")
  // and any "+"-prefixed international number. A bare run of digits is not
  // flagged: built HTML and serialised data are full of timestamps, SVG path
  // data and byte counts that look identical. tel: links cover that form.
  phone: /(?<![\w.+-])(?:\+\d{1,3}[\s.-]?)?(?:\(\d{3}\)[\s.-]?|\d{3}[\s.-])\d{3}[\s.-]\d{4}(?![\w-])|(?<![\w.])\+\d{1,3}(?:[\s.-]?\(?\d{1,4}\)?){2,5}(?!\w)/,
  "street address": /\b\d{1,6}\s+(?:[A-Z][\w.]*\s+){1,3}(?:Street|St|Avenue|Ave|Road|Rd|Boulevard|Blvd|Drive|Dr|Lane|Ln|Court|Ct|Way|Parkway|Pkwy)\b\.?/,
  "zip code": /\b[A-Z]{2}\s+\d{5}(?:-\d{4})?\b/,
}

// The resume PDF carries contact details and stays published, so no
// machine-facing output may link to it or read from it.
export const PDF_REFERENCE = /\.pdf\b|\.pdf(?=[%"'\s)])|Resume\.pdf/i

// Text formats the build emits. Binary assets (images, fonts, the PDF) and
// stylesheets are left out.
export const TEXT_EXTENSIONS = new Set([".html", ".json", ".xml", ".txt", ".md", ".data", ".webmanifest", ".csv", ".vcf"])
// Browser scripts are searched for email addresses only: minified code is full
// of text that looks like a phone number or a tel: link.
export const SCRIPT_EXTENSIONS = new Set([".js", ".mjs"])
// Files with no extension that are still published text.
export const TEXT_FILENAMES = new Set(["_headers", "_redirects"])

// The contact details the site does publish, each allowed by exact file and
// match: the address people save from the card page, and the third-party one
// that ships inside a vendored font licence.
export const ALLOWED: ReadonlyArray<{ file: string; match: string }> = [
  { file: "fonts/OFL.txt", match: "team@latofonts.com" },
  { file: contactCard.path.slice(1), match: CONTACT_EMAIL },
]

export type Violation = { file: string; kind: string; match: string }

const extensionOf = (file: string) => extname(file).toLowerCase()
const isScript = (file: string) => SCRIPT_EXTENSIONS.has(extensionOf(file))

export const discoverArtifacts = (dir: string): string[] => {
  const found: string[] = []
  const walk = (current: string) => {
    for (const entry of readdirSync(current)) {
      const path = join(current, entry)
      if (statSync(path).isDirectory()) {
        walk(path)
      } else if (TEXT_EXTENSIONS.has(extensionOf(entry)) || SCRIPT_EXTENSIONS.has(extensionOf(entry)) || TEXT_FILENAMES.has(entry)) {
        found.push(path)
      }
    }
  }
  walk(dir)
  return found.sort()
}

// Dates are masked first: feeds and indexes carry ISO dates that the phone
// pattern would otherwise read as a number.
const maskDates = (text: string) => text.replace(/\b\d{4}-\d{2}-\d{2}(?:T[\d:.]+Z?)?\b/g, "DATE")

const POST_PAGE = /^posts\/([^/]+)\/index\.html$/

// The subject is the post's title, which is encoded, so it holds no "&" or quote.
const withoutShareByEmail = (file: string, text: string) => {
  const slug = POST_PAGE.exec(file)?.[1]
  if (!slug) return text
  const body = sharePlaces.find((place) => place.id === "email")!.address({ title: "", url: postAddress(slug) }).split("&body=")[1]
  const [before, after] = ['href="mailto:?subject=', `&amp;body=${body}"`]
  return text
    .split(before)
    .map((part, index) => {
      const end = part.indexOf(after)
      return index === 0 ? part : end >= 0 && /^[^&"<>]*$/.test(part.slice(0, end)) ? part.slice(end + after.length) : before + part
    })
    .join("")
}

const isAllowed = (file: string, match: string) => ALLOWED.some((entry) => entry.file === file && entry.match === match)

// Whole files are scanned, including <script> JSON-LD blocks and attributes.
export const scanText = (file: string, text: string): Violation[] => {
  const card = extensionOf(file) === ".vcf" ? readVCard(text) : undefined
  const masked = maskDates(card ? card.rest : withoutShareByEmail(file, text))
  const patterns = isScript(file) ? [["email", FORBIDDEN.email] as const] : Object.entries(FORBIDDEN)
  const found = patterns.flatMap(([kind, pattern]) => [...masked.matchAll(new RegExp(pattern.source, `${pattern.flags}g`))].map((match) => ({ file, kind, match: match[0] })))
  const emails = (card?.emails ?? []).map((match) => ({ file, kind: "email", match }))

  return [...emails, ...found].filter(({ match }) => !isAllowed(file, match))
}

// Machine-facing outputs are everything that is not a rendered HTML page.
// Pages, and the scripts that render them, may mention the PDF to visitors;
// agent feeds and markdown may not.
const isMachineFacing = (file: string) => !file.endsWith(".html") && !file.endsWith(".data") && !isScript(file)

const JSON_LD_BLOCK = /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi

const pdfScope = (file: string, text: string) =>
  isMachineFacing(file) ? text : file.endsWith(".html") ? [...text.matchAll(JSON_LD_BLOCK)].map((block) => block[1]).join("\n") : ""

export const scanBuildDir = (dir: string): { scanned: string[]; violations: Violation[] } => {
  const scanned = discoverArtifacts(dir)
  const violations = scanned.flatMap((path) => {
    const file = relative(dir, path)
    const text = readFileSync(path, "utf8")
    const found = scanText(file, text)
    const pdf = pdfScope(file, text).match(PDF_REFERENCE)
    return pdf ? [...found, { file, kind: "resume PDF reference", match: pdf[0] }] : found
  })
  return { scanned, violations }
}

export const formatViolations = (violations: Violation[]) => violations.map((v) => `${v.file}: ${v.kind} "${v.match}"`)
