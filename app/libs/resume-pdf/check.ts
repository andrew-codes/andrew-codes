// Refuses a resume PDF that an applicant tracking system (ATS) could misread.
// The findings reach public CI logs and the PDF carries a phone number, so a
// finding may quote the site's resume data, counts and character codes, and
// never anything read from the PDF, including font names and library errors.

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

type TextItem = { text: string; x: number; y: number; artifact: boolean; endOfLine: boolean }
type PageContent = { items: TextItem[]; pictures: number; hasTable: boolean }
type Fact = { label: string; value: string }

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
// U+F0B7 is here too so that a symbol-font bullet is reported once, as a
// character, and not again as every bulleted fact being wrong.
const BULLETS = /[\u2022\uF0B7]/g
const SEPARATORS = /^[\s|:,.]+/

const normalize = (text: string) =>
  text
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/\s+/g, " ")
    .trim()

const countWords = (text: string) => text.split(/[\s|:,.]+/).filter(Boolean).length

const month = (date: string) =>
  date === "present"
    ? "Present"
    : new Date(`${date}-01T00:00:00Z`).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" })

const readPdf = async (bytes: Uint8Array) => {
  const { getDocument, OPS } = await getResolvedPDFJS()
  // pdf.js takes ownership of the buffer it is given, and its warnings can
  // quote the file.
  const pdf = await getDocument({ data: bytes.slice(), verbosity: 0, fontExtraProperties: true }).promise
  const pictureOps: number[] = [OPS.paintImageXObject, OPS.paintInlineImageXObject, OPS.paintImageMaskXObject]
  const pages: PageContent[] = []
  const fonts = new Map<string, { missingFile?: boolean }>()
  const marks: unknown = await pdf.getMarkInfo()
  const tagged = marks instanceof Map ? marks.get("Marked") === true : (marks as { Marked?: boolean } | null)?.Marked === true

  for (let number = 1; number <= pdf.numPages; number++) {
    const page = await pdf.getPage(number)
    const operators = await page.getOperatorList()
    const content = await page.getTextContent({ includeMarkedContent: true })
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
        artifact: marked.includes("Artifact"),
        endOfLine: item.hasEOL,
      })
      if (item.str.trim() && !fonts.has(item.fontName)) fonts.set(item.fontName, page.commonObjs.get(item.fontName))
    }
    const hasTableRole = (node: unknown): boolean => {
      const { role, children } = (node ?? {}) as { role?: string; children?: unknown[] }
      return role === "Table" || (children ?? []).some(hasTableRole)
    }
    pages.push({
      items,
      pictures: operators.fnArray.filter((op) => pictureOps.includes(op)).length,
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

const checkResumePdf = async (bytes: Uint8Array, expected: ResumeFacts): Promise<ResumeReport> => {
  const findings: string[] = []
  let factCount = 0
  let pageCount = 0
  const report = () => ({ findings, pages: pageCount, facts: factCount })
  const add = (rule: string, problem: string, fix: string) => findings.push(`${rule}: ${problem}. Fix: ${fix}.`)

  if (bytes.length > MAX_BYTES)
    add("size", `${(bytes.length / 1048576).toFixed(1)} MB; the limit is 2.5 MB`, "take large objects out of the Word document and export again")

  let pdf: Awaited<ReturnType<typeof readPdf>>
  try {
    pdf = await readPdf(bytes)
  } catch {
    add("opens", "the PDF is damaged or needs a password", "export it again without a password")
    return report()
  }
  const { pages, fonts, tagged } = pdf
  pageCount = pages.length

  if (pages.length > MAX_PAGES) add("pages", `${pages.length} pages; the limit is ${MAX_PAGES}`, "shorten the Word document")
  if (!tagged) add("tags", "the PDF is not tagged, so headers cannot be told from the body", "export with tagged PDF turned on")

  pages.forEach((page, index) => {
    const where = `page ${index + 1}`
    const hasText = page.items.some((item) => item.text.trim())
    if (!hasText) add("text", `${where} holds no real text`, "export from the Word document, not from a scan or picture")
    if (page.pictures) add("images", `${where} holds ${page.pictures} picture(s)`, "remove the picture from the Word document")
    if (page.hasTable) add("table", `${where} has a table in its tags`, "replace the table with plain paragraphs")
  })
  if (findings.some((finding) => finding.startsWith("text:"))) return report()

  const missingFonts = fonts.filter((font) => font.missingFile).length
  if (missingFonts) add("fonts", `${missingFonts} font(s) are not inside the file`, "embed the fonts when exporting")

  pages.forEach((page, index) => {
    const counts = new Map<string, number>()
    for (const [character] of page.items.map((item) => item.text).join("").matchAll(UNREADABLE)) {
      const code = `U+${character.codePointAt(0)!.toString(16).toUpperCase().padStart(4, "0")}`
      counts.set(code, (counts.get(code) ?? 0) + 1)
    }
    for (const [code, count] of counts)
      add(
        "characters",
        `page ${index + 1} has ${count} x ${code}, which has no standard meaning`,
        "use a standard character in Word, such as U+2022 in Calibri for a bullet",
      )

    const body = page.items.filter((item) => !item.artifact && item.text.trim())
    const moved = outOfOrder(body)
    if (moved)
      add(
        "order",
        `page ${index + 1} reads differently top to bottom than as stored (${moved} of ${body.length} pieces)`,
        "use one column, without tables or text boxes",
      )

    const artifacts = normalize(page.items.filter((item) => item.artifact).map((item) => item.text).join(" "))
    if (artifacts)
      add("header", `page ${index + 1} has ${countWords(artifacts)} words in a header or footer`, "remove the header or footer in Word")
  })

  const text = normalize(
    pages
      .map((page) =>
        page.items
          .filter((item) => !item.artifact)
          .map((item) => item.text + (item.endOfLine ? "\n" : ""))
          .join(""),
      )
      .join("\n")
      .replace(BULLETS, " "),
  )

  // "EXPERIENCE" inside the longer heading is not the start of another one.
  const at = HEADINGS.map((heading) => text.search(new RegExp(`(?<![A-Z] )${heading}`)))
  HEADINGS.forEach((heading, index) => {
    const fix = `type the heading as ${heading} in Word, in the usual order`
    if (at[index] < 0) add("headings", `"${heading}" is not in the text`, fix)
    else if (at[index] < Math.max(-1, ...at.slice(0, index))) add("headings", `"${heading}" is out of order`, fix)
  })
  if (findings.some((finding) => finding.startsWith("headings:"))) return report()

  const [skills, experience, additional, education] = HEADINGS.map((heading, index) =>
    text.slice(at[index] + heading.length, at[index + 1]),
  )
  const top = text.slice(0, at[0])
  const title = expected.title.toUpperCase()
  const titleAt = top.indexOf(title)
  const contact = titleAt < 0 ? top : top.slice(0, titleAt)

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
  for (const [label, found] of contactFacts)
    if (!found) add("contact", `${label} is not in the body at the top of page 1`, "put it in the contact line in the body, not in a header")

  // Each fact has to come next, after only separators. That is what ties it to
  // its job and section and keeps the order of the resume data.
  const agree = "make the Word document and app/data/resume.ts agree, then export again"
  const expect = (section: string, printed: string, facts: Fact[]) => {
    factCount += facts.length
    let rest = printed
    for (const { label, value } of facts) {
      rest = rest.replace(SEPARATORS, "")
      const wanted = normalize(value)
      const found = rest.indexOf(wanted)
      const quoted = `${label} "${value.slice(0, 70)}"`
      if (found < 0) {
        add("facts", `${section}: ${quoted} from resume.ts is missing or out of place`, agree)
        continue
      }
      const skipped = countWords(rest.slice(0, found))
      if (skipped) add("facts", `${section}: ${skipped} words that resume.ts does not have there come before ${quoted}`, agree)
      rest = rest.slice(found + wanted.length)
    }
    const extra = countWords(rest)
    if (extra) add("facts", `${section}: ${extra} words that resume.ts does not have come at the end`, agree)
  }

  const { resume } = expected
  expect("Summary", titleAt < 0 ? "" : top.slice(titleAt), [
    { label: "title", value: title },
    { label: "summary", value: resume.summary },
  ])
  expect(
    "Skills",
    skills,
    resume.skills.flatMap(({ group, items }) => [
      { label: "group", value: group },
      ...items.map((item) => ({ label: `${group} skill`, value: item })),
    ]),
  )
  expect(
    "Experience",
    experience,
    resume.experience.flatMap((job) => {
      const of = (label: string, value: string) => ({ label: `${job.company.name} ${label}`, value })
      return [
        of("employer", job.company.name),
        of("city", job.location ?? ""),
        of("start", month(job.start)),
        of("end", `- ${month(job.end)}`),
        of("title", job.title),
        of("summary", job.summary),
        ...job.technologies.map((technology) => of("technology", technology)),
        ...job.highlights.map((highlight, index) => of(`achievement ${index + 1}`, highlight)),
      ]
    }),
  )
  expect(
    "Additional experience",
    additional,
    resume.additional.flatMap(({ company, title }) => [
      { label: "employer", value: company },
      { label: `${company} title`, value: title },
    ]),
  )
  expect(
    "Education",
    education,
    resume.education.flatMap(({ degree, field, school, location }) => [
      { label: "degree", value: degree },
      { label: "field", value: `in ${field}` },
      { label: "school", value: school },
      { label: "city", value: location },
    ]),
  )

  return report()
}

export { checkResumePdf }
export type { ResumeFacts, ResumeReport }
