// Refuses a resume PDF that an applicant tracking system (ATS) could misread.
// The findings reach public CI logs and the PDF carries a phone number, so a
// finding holds only fixed words, counts, character codes and the position of a
// fact in the site's data. It quotes nothing read from the PDF (font names and
// library errors included) and no value from the data, where the number could
// have been pasted by mistake.

import { getResolvedPDFJS } from "unpdf"
import type { Resume } from "../../data/resume.ts"
import { readInContainer, type ReadOthers } from "./readers.ts"
import { checkDateGap, checkParagraphs, checkReadings } from "./rules.ts"
import { DATE_BAR, EMAIL, HIDDEN, month, normalize, PHONE, report, SYMBOL_BULLET, UNREADABLE } from "./shared.ts"

type ResumeFacts = {
  name: string
  location: string
  // The job held now, printed in capitals above the summary.
  title: string
  linkedin: string
  github: string
  website: string
  resume: Resume
}

type ResumeReport = { findings: string[]; pages: number; facts: number }

type TextItem = { text: string; x: number; y: number; width: number; size: number; artifact: boolean; endOfLine: boolean }
// A printed line: its page (from 0), baseline, right end and type size.
type Line = { page: number; y: number; right: number; size: number; text: string }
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
const HEADINGS = ["PROFESSIONAL EXPERIENCE", "COMMUNITY AND OPEN SOURCE", "TECHNICAL SKILLS", "EDUCATION"]
const OLD_HEADING = "ADDITIONAL RELEVANT EXPERIENCE"
const SEPARATORS = /[\s|:,;.\u2022]+/
// A layout heuristic, not how any one reader is known to behave: a line is
// taken to be joinable to the one above unless their type sizes differ by about
// a point, it sits well below, or the line above ends a sentence short of the
// margin. Points, but for ROLE_GAP.
const SAME_SIZE = 0.9
const CLEAR_GAP = 26.4
const SHORT_OF_MARGIN = 40
// A new role is taken to start at a gap this many times the usual line gap.
const ROLE_GAP = 1.4
const HYPHENATED = /[\p{L}\p{N}][-\u00AD\u2010\u2011]$/u
const APART: Boundary = { pattern: /./, problem: "runs into what comes before it" }
const AFTER_COLON: Boundary = { pattern: /:/, problem: "has no colon before it" }
const IN_LIST: Boundary = { pattern: /[|,;]/, problem: "has no list separator before it" }
const BULLETED: Boundary = { pattern: /\u2022/, problem: "does not start with a bullet" }

const countWords = (text: string) => text.split(SEPARATORS).filter(Boolean).length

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
        size: Math.hypot(item.transform[2], item.transform[3]),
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

// The pieces of a page by printed line, top to bottom, left to right.
const rowsOf = (items: TextItem[]) => {
  const rows: TextItem[][] = []
  for (const item of [...items].sort((a, b) => b.y - a.y || a.x - b.x)) {
    const row = rows.at(-1)
    if (row && Math.abs(row[0].y - item.y) < SAME_LINE) row.push(item)
    else rows.push([item])
  }
  return rows.map((row) => row.sort((a, b) => a.x - b.x))
}

// Where the drawn order differs from top to bottom, left to right, two readers
// can return the text in two different orders.
const outOfOrder = (items: TextItem[]) => {
  const placed = rowsOf(items).flat()
  return items.filter((item, index) => item.text.trim() !== placed[index].text.trim()).length
}

// The text of a page without its headers and footers.
const bodyOf = ({ items }: PageContent) =>
  items
    .filter((item) => !item.artifact)
    .map((item) => item.text + (item.endOfLine ? "\n" : ""))
    .join("")

const linesOf = (pages: Pick<PageContent, "items">[]): Line[] =>
  pages.flatMap(({ items }, page) =>
    rowsOf(items.filter((item) => !item.artifact)).flatMap((row) => {
      // Spaces keep words apart but say nothing about where the line ends.
      const inked = row.filter((item) => item.text.trim())
      if (!inked.length) return []
      return [
        {
          page,
          y: inked[0].y,
          right: Math.max(...inked.map((item) => item.x + item.width)),
          size: Math.max(...inked.map((item) => item.size)),
          text: row
            .map((item) => item.text)
            .join("")
            .replace(HIDDEN, "")
            .trim(),
        },
      ]
    }),
  )

// A line and what it is printed as, however its pieces are spaced.
const flat = (text: string) => normalize(text).replace(/ /g, "")

// A list reads the same whichever accepted separator it is printed with.
const asList = (text: string) => text.replace(new RegExp(IN_LIST.pattern, "g"), ",")

// Refuses a layout from which a program could run a role into its neighbour.
// Like checkText, it quotes nothing from the PDF or the data.
const checkLines = (lines: Line[], { resume }: ResumeFacts) => {
  const findings: string[] = []
  const add = (problem: string, fix: string) => report(findings, "lines", problem, fix)
  const margin = Math.max(...lines.map((line) => line.right))
  const joins = (above: Line, line: Line) => Math.abs(above.size - line.size) <= SAME_SIZE && !(above.page === line.page && above.y - line.y >= CLEAR_GAP) && !(above.text.endsWith(".") && above.right < margin - SHORT_OF_MARGIN)
  const apart = (index: number, id: string) => {
    if (index && joins(lines[index - 1], lines[index])) add(`${id} can join the line above it`, "change its type size, add space before it, or end the line above with a full stop short of the margin")
  }

  lines.forEach((line, index) => {
    if (index < lines.length - 1 && HYPHENATED.test(line.text)) {
      const number = lines.slice(0, index + 1).filter((other) => other.page === line.page).length
      add(`page ${line.page + 1}, line ${number} breaks at a hyphen inside a word`, "reword it, or type a non-breaking hyphen in Word")
    }
  })

  const [experience, community, , education] = HEADINGS.map((heading) => lines.findIndex((line) => flat(line.text) === flat(heading)))
  const missing = [
    [HEADINGS[0], experience],
    [HEADINGS[1], community],
    [HEADINGS[3], education],
  ].filter(([, index]) => (index as number) < 0)
  for (const [heading] of missing) add(`the ${heading} heading is not a printed line of its own`, "give it its own paragraph")
  if (missing.length) return findings

  // The last line of the run from `start` that reads as `wanted`, or -1.
  const endOf = (start: number, before: number, wanted: string[], readAs: (text: string) => string) => {
    let read = ""
    for (let index = start; index < before; index++) {
      read += readAs(flat(lines[index].text))
      if (wanted.includes(read)) return index
      if (!wanted.some((value) => value.startsWith(read))) break
    }
    return -1
  }
  const find = (from: number, before: number, wanted: string[], readAs = (text: string) => text) => {
    for (let start = from; start < before; start++) {
      const end = endOf(start, before, wanted, readAs)
      if (end >= 0) return { start, end }
    }
  }
  const own = (id: string) => add(`${id} is not a printed line of its own`, "put it in its own paragraph in Word")

  // Company lines first: each role's other lines are looked for between its
  // own and the next one, so that a title held twice is not taken from there.
  let from = experience + 1
  const heads = resume.experience.map((job) => {
    const period = `${month(job.start)} - ${month(job.end)}`
    const wanted = flat(`${job.company.name}${job.location ? `, ${job.location}` : ""} ${period}`)
    // The company, place and dates share one line; the rest may wrap.
    const start = lines.findIndex((line, index) => index >= from && index < community && flat(line.text.replace(DATE_BAR, " ")) === wanted)
    const head = start < 0 ? undefined : { start, end: start }
    if (head) from = head.end + 1
    return head
  })

  heads.forEach((head, index) => {
    const id = `resume.experience[${index}]`
    if (!head) return own(`${id}: the company with place and dates`)
    apart(head.start, `${id}: the company with place and dates`)
    const before = heads.slice(index + 1).find(Boolean)?.start ?? community
    const { title, summary, technologies } = resume.experience[index]
    const list = technologies?.length ? asList(flat(technologies.join(", "))) : ""
    const parts: [string, string[], ((text: string) => string)?][] = [["title", [flat(title)]]]
    if (summary) parts.push(["summary", [flat(summary)]])
    if (list) parts.push(["technologies", [list, `${list}.`], asList])
    let next = head.end + 1
    for (const [field, wanted, readAs] of parts) {
      const found = find(next, before, wanted, readAs)
      if (!found) own(`${id}.${field}`)
      else {
        apart(found.start, `${id}.${field}`)
        next = found.end + 1
      }
    }
  })

  resume.education.forEach(({ degree, field }, index) => {
    const found = find(education + 1, lines.length, [flat(`${degree} in ${field}`)])
    if (!found) own(`resume.education[${index}].degree`)
    else apart(found.start, `resume.education[${index}].degree`)
  })
  apart(education, "the EDUCATION heading")

  const starts = new Map(heads.flatMap((head, index) => (head ? [[head.start, index] as const] : [])))
  const gapAbove = (index: number) => (lines[index - 1].page === lines[index].page ? lines[index - 1].y - lines[index].y : undefined)
  // The roles run from their heading to the next one. The first line under the
  // heading has no role above it to stand apart from.
  const roles = lines.map((_, index) => index).slice(experience + 2, community)
  const gaps = roles.flatMap((index) => gapAbove(index) ?? []).sort((a, b) => a - b)
  // The measured gap that the most gaps are within half a point of.
  const near = (gap: number) => gaps.filter((other) => Math.abs(other - gap) <= 0.5).length
  const usual = gaps.reduce((best, gap) => (near(gap) > near(best) ? gap : best), gaps[0] ?? 0)
  const wide = (usual * ROLE_GAP).toFixed(1)
  let role = 0
  for (const index of roles) {
    const gap = gapAbove(index)
    const starting = starts.get(index)
    role = starting ?? role
    if (gap === undefined) continue
    if (starting !== undefined && gap < usual * ROLE_GAP) add(`resume.experience[${role}] starts less than ${wide} pt below the line above it`, "add space before the role")
    if (starting === undefined && gap >= usual * ROLE_GAP) add(`a gap of ${wide} pt or more is inside resume.experience[${role}]`, "remove the extra space inside the role")
  }
  for (const [index, job] of starts) {
    const { page } = lines[index]
    if (page && lines.slice(0, index).filter((line) => line.page === page).length < 2) add(`resume.experience[${job}] starts on page ${page + 1} after fewer than two printed lines`, "move the page break so that two lines of the role above, or none of this one, come first")
  }

  return findings
}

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

  if (text.includes(OLD_HEADING)) add("headings", `"${OLD_HEADING}" is in the text`, "move its roles under PROFESSIONAL EXPERIENCE and remove the heading")
  HEADINGS.forEach((heading, index) => {
    const fix = `type the heading as ${heading} in Word, in the usual order`
    if (at[index] < 0) add("headings", `"${heading}" is not in the text`, fix)
    else if (at[index] < Math.max(-1, ...at.slice(0, index))) add("headings", `"${heading}" is out of order`, fix)
  })
  if (findings.some((finding) => finding.startsWith("headings:"))) return result()

  const [experience, community, skills, education] = HEADINGS.map((heading, index) => text.slice(at[index] + heading.length, at[index + 1]))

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
        ...(job.summary ? [of("summary", job.summary)] : []),
        ...(job.technologies ?? []).map((technology, item) => of(`technologies[${item}]`, technology, item ? IN_LIST : APART)),
        ...(job.highlights ?? []).map((highlight, item) => of(`highlights[${item}]`, highlight, BULLETED)),
      ]
    }),
  )
  inOrder(
    "Community and open source",
    community,
    resume.talksAndOss.map(({ label }, index) => ({ id: `resume.talksAndOss[${index}].label`, value: label, boundary: BULLETED })),
  )
  inOrder(
    "Skills",
    skills,
    resume.skills.flatMap(({ group, items }, index) => [
      { id: `resume.skills[${index}].group`, value: group },
      ...items.map((value, item) => ({ id: `resume.skills[${index}].items[${item}]`, value, boundary: item ? IN_LIST : AFTER_COLON })),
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

const checkResumePdf = async (bytes: Uint8Array, expected: ResumeFacts, readOthers: ReadOthers = readInContainer): Promise<ResumeReport> => {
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

  const bodies = pages.map(bodyOf)
  // A hidden character has a finding of its own, so the other rules read past it.
  const compared = checkText(bodies.map((body) => body.replace(HIDDEN, "")), expected)
  // Without its headings there are no sections to read the lines of.
  const layout = compared.findings.some((finding) => finding.startsWith("headings:")) ? [] : checkLines(linesOf(pages), expected)
  const links = checkAddressLinks(pages[0], expected.website)

  const others = readOthers(bytes)
  if ("failure" in others) add("readers", others.failure, "start Docker on this computer, then run the check again")
  // pdf.js counts only the fonts of the text it read, so the other count is
  // reported where it found none missing.
  const unembedded = "failure" in others ? 0 : others.fonts.filter((font) => !font.embedded).length
  if (unembedded && !missingFonts) add("fonts", `${unembedded} font(s) are not inside the file`, "embed the fonts when exporting")
  const unmapped = "failure" in others ? 0 : others.fonts.filter((font) => !font.unicode).length
  if (unmapped) add("fonts", `${unmapped} font(s) have no Unicode map, so their text can be read wrongly`, "export from the Word document with its own fonts")
  const readings = { "pdf.js": bodies.join("\n"), ...("failure" in others ? {} : others.texts) }
  const parted = new Set<number>()
  const read = checkReadings(readings, expected, parted)
  const printed = linesOf(pages)
  const placed = [
    ...checkParagraphs(printed, expected),
    ...checkDateGap(
      pages.flatMap(({ items }) => rowsOf(items.filter((item) => !item.artifact))),
      expected,
      parted,
    ),
  ]

  return { findings: [...findings, ...compared.findings, ...layout, ...links, ...read, ...placed], pages: pages.length, facts: compared.facts }
}

export { checkAddressLinks, checkLines, checkResumePdf, checkText, linesOf, readBodies, readPdf }
export type { Line, ResumeFacts, ResumeReport, TextItem }
