// Rules on what several text readers return and on where the text is printed.
// They fail on what resume-lint fails on (MIT,
// https://github.com/oak-wildwood/claude-code-job-search), none of whose code
// is here. Like ./check.ts, they quote nothing read from the PDF.

import type { Line, ResumeFacts, TextItem } from "./check.ts"
import { DATE_BAR, EMAIL, HIDDEN, month, normalize, PHONE, report, SYMBOL_BULLET, UNREADABLE } from "./shared.ts"

// One piece of the resume as the site's data has it, in the order it is printed.
type Part = {
  id: string
  text: string
  // The punctuation after a word is the document's choice, not the data's.
  looseEnds?: boolean
}

// A contact detail that stands on its own, so that a word joined to it is not
// masked away with it.
const LONE_PHONE = new RegExp(`(?<![^\\s|])(?:${PHONE.source})(?![^\\s|])`)
const LONE_EMAIL = new RegExp(`(?<![^\\s|])(?:${EMAIL.source})(?![^\\s|])`, "i")
// What stands for the contact details, which no rule holds. A control code, so
// that no word a PDF prints can stand in for one.
const MASKED_PHONE = "\u0001phone"
const MASKED_EMAIL = "\u0001email"

// The words of a text. Bars, bullets and dashes on their own only separate.
// Hidden characters and symbol bullets have findings of their own.
const words = (text: string) =>
  normalize(text.replace(HIDDEN, "").replace(SYMBOL_BULLET, "\u2022"))
    .split(" ")
    .map((word) => word.replace(/^[|\u2022]+|[|\u2022]+$/g, ""))
    .filter((word) => word && word !== "-")

// Only the first of each is masked: the contact line comes before any other.
const masked = (text: string) => text.replace(HIDDEN, "").replace(LONE_PHONE, MASKED_PHONE).replace(LONE_EMAIL, MASKED_EMAIL)

const companyLine = (job: ResumeFacts["resume"]["experience"][number]) => `${job.company.name}${job.location ? `, ${job.location}` : ""} ${month(job.start)} - ${month(job.end)}`

const partsOf = ({ name, location, title, linkedin, github, website, resume }: ResumeFacts): Part[] => [
  { id: "name", text: name },
  { id: "contact", text: `${location} ${MASKED_PHONE} ${MASKED_EMAIL} https://${linkedin} ${website} https://${github}` },
  { id: "profile.currentRole.title", text: title.toUpperCase() },
  { id: "resume.summary", text: resume.summary },
  { id: "the PROFESSIONAL EXPERIENCE heading", text: "PROFESSIONAL EXPERIENCE" },
  ...resume.experience.flatMap((job, index) => {
    const id = `resume.experience[${index}]`
    return [
      { id: `${id}: the company with place and dates`, text: companyLine(job) },
      { id: `${id}.title`, text: job.title },
      ...(job.summary ? [{ id: `${id}.summary`, text: job.summary }] : []),
      ...(job.technologies?.length ? [{ id: `${id}.technologies`, text: job.technologies.join(", "), looseEnds: true }] : []),
      ...(job.highlights ?? []).map((text, item) => ({ id: `${id}.highlights[${item}]`, text })),
    ]
  }),
  { id: "the COMMUNITY AND OPEN SOURCE heading", text: "COMMUNITY AND OPEN SOURCE" },
  ...resume.talksAndOss.map(({ label }, index) => ({ id: `resume.talksAndOss[${index}]`, text: label })),
  { id: "the TECHNICAL SKILLS heading", text: "TECHNICAL SKILLS" },
  ...resume.skills.map(({ group, items }, index) => ({ id: `resume.skills[${index}]`, text: `${group}: ${items.join(" | ")}` })),
  { id: "the EDUCATION heading", text: "EDUCATION" },
  ...resume.education.flatMap(({ degree, field, school, location }, index) => [
    { id: `resume.education[${index}].degree`, text: `${degree} in ${field}` },
    { id: `resume.education[${index}].school`, text: `${school} ${location}` },
  ]),
]

const wantedWords = (parts: Part[]) => parts.flatMap(({ id, text, looseEnds }) => words(text).map((word) => ({ id, word, looseEnds })))

const sameWord = ({ id, word, looseEnds }: ReturnType<typeof wantedWords>[number], read: string) => {
  if (word === read) return true
  // Word prints a nickname in the name inside quotes.
  if (id === "name") return word === read.replace(/"/g, "")
  // Addresses are not case sensitive, and the site writes a handle its own way.
  if (word.startsWith("https://")) return word.toLowerCase() === read.toLowerCase()
  return Boolean(looseEnds) && word.replace(/[,;.]+$/, "") === read.replace(/[,;.]+$/, "")
}

// Adds the most times one reader gives each character.
const tally = (most: Map<string, number>, found: string[]) => {
  const counts = new Map<string, number>()
  for (const character of found) {
    const code = character.length > 1 ? "(cid:N)" : `U+${character.codePointAt(0)!.toString(16).toUpperCase().padStart(4, "0")}`
    counts.set(code, (counts.get(code) ?? 0) + 1)
  }
  for (const [code, count] of counts) most.set(code, Math.max(count, most.get(code) ?? 0))
}

// Every reader has to give the site's words, all of them and no others, in the
// order of the data, and each role's company, place and dates on one line.
// `parted` is filled with the roles whose company line a reader broke.
const checkReadings = (readings: Record<string, string>, facts: ResumeFacts, parted = new Set<number>()) => {
  const findings: string[] = []
  const parts = partsOf(facts)
  const wanted = wantedWords(parts)
  const hidden = new Map<string, number>()
  const meaningless = new Map<string, number>()
  // The addresses the readers give. A word joined to the end of one still reads
  // as an address, so only another reader can show it.
  const emails = new Set<string>()

  for (const [reader, text] of Object.entries(readings)) {
    tally(hidden, text.match(HIDDEN) ?? [])
    // The caller reports what pdf.js gives, page by page.
    if (reader !== "pdf.js") tally(meaningless, (text.match(UNREADABLE) ?? []).filter((character) => !readings["pdf.js"]?.includes(character)))

    const email = normalize(text.replace(HIDDEN, ""))
      .split(/[\s|]+/)
      .find((word) => EMAIL.test(word))
    if (email) emails.add(email)

    const read = words(masked(text))
    const at = wanted.findIndex((word, index) => read[index] === undefined || !sameWord(word, read[index]))
    const problem =
      at >= 0 ? `does not give the site's words in order, from ${wanted[at].id} on` : read.length > wanted.length ? `gives ${read.length - wanted.length} words more than the site has, after the last one` : undefined
    if (problem) report(findings, "readers", `${reader} ${problem}`, "make the Word document and app/data agree, and keep one column with the usual spacing")

    const lines = new Set(text.split(/[\r\n\f]+/).map((line) => words(line).join(" ")))
    const broken = facts.resume.experience.flatMap((job, index) => (lines.has(words(companyLine(job)).join(" ")) ? [] : [index]))
    for (const index of broken) parted.add(index)
    if (broken.length)
      report(findings, "readers", `${reader} does not give the company, place and dates on one line in ${broken.length} of ${facts.resume.experience.length} roles`, "type a bar after the place and the dates right after it, not at the right edge")
  }

  if (emails.size > 1) report(findings, "readers", "the readers do not agree on the email address", "put a bar and a space on each side of it in the contact line")
  for (const [code, count] of hidden) report(findings, "characters", `the text has ${count} x ${code}, a character that does not show`, "delete it in Word and type the text again")
  for (const [code, count] of meaningless) report(findings, "characters", `a reader gives ${count} x ${code}, which has no standard meaning`, "use a standard character in Word")
  return findings
}

// Where each part is printed: its first and last line, looked for in order.
const placesOf = (lines: Line[], parts: Part[]) => {
  // Only the letters matter to find a part, however it is punctuated.
  const bare = (text: string) =>
    words(masked(text))
      .join("")
      .replace(/[.,;:|"]/g, "")
      .toLowerCase()
  const printed = lines.map((line) => bare(line.text))
  const places = new Map<string, { from: number; to: number }>()
  let cursor = 0
  for (const { id, text } of parts) {
    const wanted = bare(text)
    for (let from = cursor; from < lines.length; from++) {
      let read = ""
      let next = from
      while (next < lines.length && read.length < wanted.length) read += printed[next++]
      if (read !== wanted) continue
      places.set(id, { from, to: next - 1 })
      cursor = next
      break
    }
  }
  return places
}

// A paragraph ends in more than one word, and a list stays on one page.
const checkParagraphs = (lines: Line[], facts: ResumeFacts) => {
  const findings: string[] = []
  const parts = partsOf(facts)
  const places = placesOf(lines, parts)
  for (const { id } of parts) {
    const place = places.get(id)
    if (!place) report(findings, "layout", `${id} cannot be found on lines of its own`, "put it in its own paragraph in Word")
    else if (place.to > place.from && words(masked(lines[place.to].text)).length < 2)
      report(findings, "layout", `${id} ends in one word on a line of its own`, "reword it, or put a non-breaking space before its last word in Word")
  }

  const { experience, talksAndOss, skills } = facts.resume
  const lists: [string, string[]][] = [
    ...experience.map((_, index): [string, string[]] => [`resume.experience[${index}].technologies`, [`resume.experience[${index}].technologies`]]),
    ...experience.map((job, index): [string, string[]] => [`resume.experience[${index}].highlights`, (job.highlights ?? []).map((_, item) => `resume.experience[${index}].highlights[${item}]`)]),
    ["resume.talksAndOss", talksAndOss.map((_, index) => `resume.talksAndOss[${index}]`)],
    ["resume.skills", skills.map((_, index) => `resume.skills[${index}]`)],
  ]
  for (const [id, items] of lists) {
    const pages = items.flatMap((item) => {
      const place = places.get(item)
      return place ? [lines[place.from].page, lines[place.to].page] : []
    })
    if (new Set(pages).size > 1) report(findings, "layout", `the list ${id} is split across a page break`, "move the page break in Word so that the list stays together")
  }
  return findings
}

// One resume parser joins dates to what comes before them on the line unless
// they start more than an average character's width after it. `rows` are the
// printed rows of the resume, each from left to right.
// A bar has to stand before the dates. On a role whose line a reader already
// broke, that finding says so.
const checkDateGap = (rows: TextItem[][], { resume }: ResumeFacts, parted = new Set<number>()) => {
  const findings: string[] = []
  resume.experience.forEach((job, index) => {
    const wanted = words(companyLine(job)).join(" ")
    const row = rows
      .map((items) => items.map((item) => ({ ...item, text: item.text.replace(HIDDEN, "") })))
      .find((items) => words(items.map((item) => item.text).join("")).join(" ") === wanted)
    // A missing company line is the line rule's finding.
    if (!row) return
    if (!DATE_BAR.test(normalize(row.map((item) => item.text).join("")))) {
      if (!parted.has(index)) report(findings, "gap", `resume.experience[${index}]: no bar comes before the dates`, "type a bar after the place in Word, with a space on each side")
      return
    }
    const inked = row.filter((item) => item.text.trim())
    const period = normalize(`${month(job.start)} - ${month(job.end)}`)
    // The last piece from which the row reads as the dates. None does when the
    // dates share a piece of text with what comes before them.
    const start = inked.findLastIndex((_, at) =>
      normalize(
        row
          .slice(row.indexOf(inked[at]))
          .map((item) => item.text)
          .join(""),
      ).startsWith(period),
    )
    const average = inked.reduce((width, item) => width + item.width, 0) / inked.reduce((count, item) => count + item.text.length, 0)
    const gap = start > 0 ? inked[start].x - (inked[start - 1].x + inked[start - 1].width) : 0
    if (gap <= average) report(findings, "gap", `resume.experience[${index}]: the dates start too close to what comes before them`, "widen the space before them in Word by 5 pt")
  })
  return findings
}

export { checkDateGap, checkParagraphs, checkReadings, partsOf }
export type { Part }
