// Refuses a resume PDF that an applicant tracking system (ATS) could misread.
// The findings reach public CI logs and the PDF carries a phone number, so a
// finding holds only fixed words, counts, character codes and the position of a
// fact in the site's data. It quotes nothing read from the PDF (font names and
// library errors included) and no value from the data, where the number could
// have been pasted by mistake.

import { getResolvedPDFJS } from "unpdf"
import type { Resume } from "../../data/resume.ts"

type ResumeFacts = {
  name: string
  location: string
  // The job held now, printed in capitals above the summary.
  title: string
  linkedin: string
  github: string
  website: string
  resume: Omit<Resume, "talksAndOss">
}

type ResumeReport = { findings: string[]; pages: number; facts: number }

type TextItem = { text: string; x: number; y: number; width: number; artifact: boolean; endOfLine: boolean }
// A clickable area and, for a link that leaves the file, its address.
type Link = { url: string; rect: number[] }
type PageContent = { items: TextItem[]; links: Link[]; pictures: number; hasTable: boolean }
// What has to stand between a fact and the one before it.
type Boundary = { pattern: RegExp; problem: string }
type Fact = { id: string; value: string; boundary?: Boundary }

const MAX_BYTES = 2.5 * 1024 * 1024
const MAX_PAGES = 2
// Points between two baselines that still read as one line.
const SAME_LINE = 3
const HEADINGS = ["TECHNICAL SKILLS", "PROFESSIONAL EXPERIENCE", "ADDITIONAL RELEVANT EXPERIENCE", "EDUCATION"]
const PHONE = /(?<!\d)(?:\+?\d{1,2}[\s.-]*)?\(?\d{3}\)?[\s.-]*\d{3}[\s.-]*\d{4}(?!\d)/
const EMAIL = /[^\s|@]+@[^\s|@]+\.[a-z]{2,}/i
// Private use, the replacement character, Latin ligatures and control codes.
// eslint-disable-next-line no-control-regex
const UNREADABLE = /[\uE000-\uF8FF\uFFFD\uFB00-\uFB06\u0000-\u0008\u000E-\u001F]/g
// Read as a bullet in the comparison, so that a symbol-font bullet is reported
// once, as a character, and not again on every fact it starts.
const SYMBOL_BULLET = /\uF0B7/g
const SEPARATORS = /[\s|:,;.\u2022]+/
const APART: Boundary = { pattern: /./, problem: "runs into what comes before it" }
const AFTER_COLON: Boundary = { pattern: /:/, problem: "has no colon before it" }
const IN_LIST: Boundary = { pattern: /[|,;]/, problem: "has no list separator before it" }
const BULLETED: Boundary = { pattern: /\u2022/, problem: "does not start with a bullet" }

const normalize = (text: string) =>
  text
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/\s+/g, " ")
    .trim()

const countWords = (text: string) => text.split(SEPARATORS).filter(Boolean).length

const report = (findings: string[], rule: string, problem: string, fix: string) => findings.push(`${rule}: ${problem}. Fix: ${fix}.`)

const month = (date: string) => (date === "present" ? "Present" : new Date(`${date}-01T00:00:00Z`).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" }))

const readPdf = async (bytes: Uint8Array) => {
  const { getDocument, OPS } = await getResolvedPDFJS()
  // pdf.js takes ownership of the buffer it is given, and its warnings can
  // quote the file.
  const pdf = await getDocument({ data: bytes.slice(), verbosity: 0, fontExtraProperties: true }).promise
  // pdf.js draws some pictures with other operators, such as a one-colour mask.
  const pictureOps = new Set<number>(
    Object.entries(OPS)
      .filter(([name]) => /^paint.*Image/.test(name))
      .map(([, op]) => op),
  )
  const pages: PageContent[] = []
  const fonts = new Map<string, { missingFile?: boolean }>()
  const marks: unknown = await pdf.getMarkInfo()
  const tagged = marks instanceof Map ? marks.get("Marked") === true : (marks as { Marked?: boolean } | null)?.Marked === true

  for (let number = 1; number <= pdf.numPages; number++) {
    const page = await pdf.getPage(number)
    const operators = await page.getOperatorList()
    // Normalizing would spell out ligatures and hide them from the character rule.
    const content = await page.getTextContent({ includeMarkedContent: true, disableNormalization: true })
    const marked: string[] = []
    const items: TextItem[] = []
    for (const item of content.items) {
      if ("type" in item) {
        if (item.type === "endMarkedContent") marked.pop()
        else marked.push((item as { tag?: string }).tag ?? "")
        continue
      }
      items.push({
        text: item.str,
        x: item.transform[4],
        y: item.transform[5],
        width: item.width,
        artifact: marked.includes("Artifact"),
        endOfLine: item.hasEOL,
      })
      if (item.str.trim() && !fonts.has(item.fontName)) fonts.set(item.fontName, page.commonObjs.get(item.fontName))
    }
    const hasTableRole = (node: unknown): boolean => {
      const { role, children } = (node ?? {}) as { role?: string; children?: unknown[] }
      return role === "Table" || (children ?? []).some(hasTableRole)
    }
    const annotations: { subtype: string; url?: string; unsafeUrl?: string; rect: number[] }[] = await page.getAnnotations()
    pages.push({
      items,
      links: annotations.filter(({ subtype }) => subtype === "Link").map(({ url, unsafeUrl, rect }) => ({ url: url ?? unsafeUrl ?? "", rect })),
      pictures: operators.fnArray.filter((op) => pictureOps.has(op)).length,
      hasTable: hasTableRole(await page.getStructTree()),
    })
  }
  return { pages, fonts: [...fonts.values()], tagged }
}

// Where the drawn order differs from top to bottom, left to right, two readers
// can return the text in two different orders.
const outOfOrder = (items: TextItem[]) => {
  const rows: TextItem[][] = []
  for (const item of [...items].sort((a, b) => b.y - a.y || a.x - b.x)) {
    const row = rows.at(-1)
    if (row && Math.abs(row[0].y - item.y) < SAME_LINE) row.push(item)
    else rows.push([item])
  }
  const placed = rows.flatMap((row) => row.sort((a, b) => a.x - b.x))
  return items.filter((item, index) => item.text.trim() !== placed[index].text.trim()).length
}

// The text of a page without its headers and footers.
const bodyOf = ({ items }: PageContent) =>
  items
    .filter((item) => !item.artifact)
    .map((item) => item.text + (item.endOfLine ? "\n" : ""))
    .join("")

// An email address ends in the website without being a mention of it.
const mentionsOf = (text: string, address: string, isWebsite: boolean) => {
  const wanted = address.toLowerCase()
  return text.split(/[\s|]+/).filter((word) => word.toLowerCase().includes(wanted) && !(isWebsite && word.toLowerCase().includes(`@${wanted}`)))
}

// Points by which a link's area and the text under it may differ.
const EDGE = 1

// Affinda's resume parser skips a printed address that has neither https:// nor
// a link, and keeps only the first of several links. It reads all three only
// when LinkedIn and GitHub are printed with https:// and the website is page 1's
// one link.
const checkAddressLinks = (page: PageContent, website: string) => {
  const findings: string[] = []
  // A website missing from the body is the contact rule's finding, and there is
  // then no text to place the link on.
  const printed = mentionsOf(bodyOf(page), website, true).length > 0
  const coversAddressAlone = ([left, bottom, right, top]: number[]) => {
    const under = page.items.filter((item) => !item.artifact && item.text.trim() && item.y >= bottom && item.y < top && item.x < right - EDGE && item.x + item.width > left + EDGE).sort((a, b) => a.x - b.x)
    const inside = under.every((item) => item.x >= left - EDGE && item.x + item.width <= right + EDGE)
    return (
      inside &&
      under
        .map((item) => item.text)
        .join("")
        .trim()
        .toLowerCase() === website.toLowerCase()
    )
  }
  const linked = page.links.some(({ url, rect }) => url.toLowerCase() === `https://${website}/`.toLowerCase() && (!printed || coversAddressAlone(rect)))
  const others = page.links.length - (linked ? 1 : 0)
  if (printed && !linked) report(findings, "addresses", "the website address is not a link to it", "in Word, select the address alone and link it to https:// followed by the address")
  if (others) report(findings, "addresses", `page 1 has ${others} link(s) other than the one on the website address`, "remove every other link in Word, or Affinda's parser may skip the website address")
  return findings
}

const readBodies = async (bytes: Uint8Array) => (await readPdf(bytes)).pages.map(bodyOf)

// Compares the body text, one string for each page, with the site's data.
const checkText = (bodies: string[], expected: ResumeFacts) => {
  const findings: string[] = []
  let factCount = 0
  const add = (rule: string, problem: string, fix: string) => report(findings, rule, problem, fix)
  const result = () => ({ findings, facts: factCount })

  const pages = bodies.map((body) => normalize(body.replace(SYMBOL_BULLET, "\u2022")))
  const text = pages.join(" ")
  // "EXPERIENCE" inside the longer heading is not the start of another one.
  const at = HEADINGS.map((heading) => text.search(new RegExp(`(?<![A-Z] )${heading}`)))
  const orEnd = (index: number) => (index < 0 ? text.length : index)
  const top = text.slice(0, orEnd(at[0]))
  const title = expected.title.toUpperCase()
  const titleAt = top.indexOf(title)
  // A reader looks for contact details on page 1 only.
  const contact = top.slice(0, Math.min(orEnd(titleAt), pages[0].length))

  const contactFacts: [string, boolean][] = [
    ["name", contact.replace(/"/g, "").includes(expected.name)],
    ["city", contact.includes(expected.location)],
    ["email", EMAIL.test(contact)],
    ["phone", PHONE.test(contact)],
    ["LinkedIn", contact.toLowerCase().includes(expected.linkedin.toLowerCase())],
    ["GitHub", contact.toLowerCase().includes(expected.github.toLowerCase())],
    ["website", new RegExp(`(^|\\s)${expected.website.replaceAll(".", "\\.")}(\\s|$)`, "i").test(contact)],
  ]
  factCount += contactFacts.length
  for (const [label, found] of contactFacts) if (!found) add("contact", `${label} is not in the body at the top of page 1`, "put it in the contact line in the body, not in a header")

  const printedForms: [string, string, string, string][] = [
    ["LinkedIn", expected.linkedin, "https://", "type https:// directly in front of it in Word"],
    ["GitHub", expected.github, "https://", "type https:// directly in front of it in Word"],
    ["website", expected.website, "", "type it in Word with nothing before or after it, and link it"],
  ]
  for (const [label, address, scheme, fix] of printedForms) {
    const mentions = mentionsOf(contact, address, !scheme)
    // "https:// andrew.codes" reads as the address alone, plus a stray word.
    const stray = !scheme && contact.split(/[\s|]+/).some((word) => /^(https?:\/*|www\.)$/i.test(word))
    if (stray || mentions.some((word) => !word.startsWith(scheme) || word.slice(scheme.length).toLowerCase() !== address.toLowerCase()))
      add("addresses", `the ${label} address is not printed ${scheme ? "with https:// and nothing else added" : "on its own"}`, fix)
  }

  HEADINGS.forEach((heading, index) => {
    const fix = `type the heading as ${heading} in Word, in the usual order`
    if (at[index] < 0) add("headings", `"${heading}" is not in the text`, fix)
    else if (at[index] < Math.max(-1, ...at.slice(0, index))) add("headings", `"${heading}" is out of order`, fix)
  })
  if (findings.some((finding) => finding.startsWith("headings:"))) return result()

  const [skills, experience, additional, education] = HEADINGS.map((heading, index) => text.slice(at[index] + heading.length, at[index + 1]))

  // Each fact has to come next, set apart from the one before it. That is what
  // ties it to its job and section and keeps the order of the resume data.
  const agree = "make the Word document and app/data agree, then export again"
  const inOrder = (section: string, printed: string, facts: Fact[]) => {
    factCount += facts.length
    let rest = printed
    for (const { id, value, boundary = APART } of facts) {
      const wanted = normalize(value)
      const found = rest.indexOf(wanted)
      if (found < 0) {
        add("facts", `${section}: ${id} is missing or out of place`, agree)
        continue
      }
      const gap = rest.slice(0, found)
      const skipped = countWords(gap)
      if (skipped) add("facts", `${section}: ${skipped} words that the data does not have there come before ${id}`, agree)
      else if (!boundary.pattern.test(gap)) add("facts", `${section}: ${id} ${boundary.problem}`, agree)
      rest = rest.slice(found + wanted.length)
    }
    const extra = countWords(rest)
    if (extra) add("facts", `${section}: ${extra} words that the data does not have come at the end`, agree)
  }

  const { resume } = expected
  inOrder("Summary", titleAt < 0 ? "" : top.slice(titleAt), [
    // The title is where this section starts, so nothing comes before it.
    { id: "profile.currentRole.title", value: title, boundary: { pattern: /^/, problem: "" } },
    { id: "resume.summary", value: resume.summary },
  ])
  inOrder(
    "Skills",
    skills,
    resume.skills.flatMap(({ group, items }, index) => [
      { id: `resume.skills[${index}].group`, value: group },
      ...items.map((value, item) => ({ id: `resume.skills[${index}].items[${item}]`, value, boundary: item ? IN_LIST : AFTER_COLON })),
    ]),
  )
  inOrder(
    "Experience",
    experience,
    resume.experience.flatMap((job, index) => {
      const of = (field: string, value: string, boundary?: Boundary) => ({ id: `resume.experience[${index}].${field}`, value, boundary })
      return [
        of("company.name", job.company.name),
        ...(job.location ? [of("location", job.location)] : []),
        of("start", month(job.start)),
        of("end", `- ${month(job.end)}`),
        of("title", job.title),
        of("summary", job.summary),
        ...job.technologies.map((technology, item) => of(`technologies[${item}]`, technology, item ? IN_LIST : APART)),
        ...job.highlights.map((highlight, item) => of(`highlights[${item}]`, highlight, BULLETED)),
      ]
    }),
  )
  inOrder(
    "Additional experience",
    additional,
    resume.additional.flatMap(({ company, title }, index) => [
      { id: `resume.additional[${index}].company`, value: company },
      { id: `resume.additional[${index}].title`, value: title },
    ]),
  )
  inOrder(
    "Education",
    education,
    resume.education.flatMap(({ degree, field, school, location }, index) => {
      const of = (name: string, value: string) => ({ id: `resume.education[${index}].${name}`, value })
      return [of("degree", degree), of("field", `in ${field}`), of("school", school), of("location", location)]
    }),
  )

  return result()
}

const checkResumePdf = async (bytes: Uint8Array, expected: ResumeFacts): Promise<ResumeReport> => {
  const findings: string[] = []
  const add = (rule: string, problem: string, fix: string) => report(findings, rule, problem, fix)

  if (bytes.length > MAX_BYTES) add("size", `${(bytes.length / 1048576).toFixed(1)} MB; the limit is 2.5 MB`, "take large objects out of the Word document and export again")

  let pdf: Awaited<ReturnType<typeof readPdf>>
  try {
    pdf = await readPdf(bytes)
  } catch {
    add("opens", "the PDF is damaged or needs a password", "export it again without a password")
    return { findings, pages: 0, facts: 0 }
  }
  const { pages, fonts, tagged } = pdf

  if (pages.length > MAX_PAGES) add("pages", `${pages.length} pages; the limit is ${MAX_PAGES}`, "shorten the Word document")
  if (!tagged) add("tags", "the PDF is not tagged, so headers cannot be told from the body", "export with tagged PDF turned on")
  const missingFonts = fonts.filter((font) => font.missingFile).length
  if (missingFonts) add("fonts", `${missingFonts} font(s) are not inside the file`, "embed the fonts when exporting")

  let textless = false
  pages.forEach((page, index) => {
    const where = `page ${index + 1}`
    if (!page.items.some((item) => item.text.trim())) {
      textless = true
      add("text", `${where} holds no real text`, "export from the Word document, not from a scan or picture")
    }
    if (page.pictures) add("images", `${where} holds ${page.pictures} picture(s)`, "remove the picture from the Word document")
    if (page.hasTable) add("table", `${where} has a table in its tags`, "replace the table with plain paragraphs")

    const counts = new Map<string, number>()
    for (const [character] of page.items
      .map((item) => item.text)
      .join("")
      .matchAll(UNREADABLE)) {
      const code = `U+${character.codePointAt(0)!.toString(16).toUpperCase().padStart(4, "0")}`
      counts.set(code, (counts.get(code) ?? 0) + 1)
    }
    for (const [code, count] of counts) add("characters", `${where} has ${count} x ${code}, which has no standard meaning`, "use a standard character in Word, such as U+2022 in Calibri for a bullet")

    const shown = page.items.filter((item) => !item.artifact && item.text.trim())
    const moved = outOfOrder(shown)
    if (moved) add("order", `${where} reads differently top to bottom than as stored (${moved} of ${shown.length} pieces)`, "use one column, without tables or text boxes")

    const artifacts = normalize(
      page.items
        .filter((item) => item.artifact)
        .map((item) => item.text)
        .join(" "),
    )
    if (artifacts) add("header", `${where} has ${countWords(artifacts)} words in a header or footer`, "remove the header or footer in Word")
  })
  // A page with no text would make every fact printed on it look missing.
  if (textless) return { findings, pages: pages.length, facts: 0 }

  const compared = checkText(pages.map(bodyOf), expected)
  const links = checkAddressLinks(pages[0], expected.website)
  return { findings: [...findings, ...compared.findings, ...links], pages: pages.length, facts: compared.facts }
}

export { checkAddressLinks, checkResumePdf, checkText, readBodies, readPdf }
export type { ResumeFacts, ResumeReport }
