// The rule, from the accepted change: every reader gives the site's words, all
// of them and no others, in the order of the data, so a word dropped, added,
// joined to another or moved in any one reader is refused, as is a company line
// broken in two or a character that does not show. Made-up resumes are printed
// here by this file's own template, not by the check's, from a fixed seed.
import { readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"
import { linesOf, readPdf, type ResumeFacts } from "../check"
import { checkParagraphs, checkReadings } from "../rules"
import facts from "./fixtures/facts.json"

const SEEDS = 300
const READERS = ["pdf.js", "Poppler, file order", "Poppler, reading order", "pdfminer.six", "pypdf"]
const WORDS = ["Built", "teams", "React.js", "C#", ".NET", "NET", "2B+", "AI-native", "(Nx,", "30%.", '"Three', 'Amigos,"', "product's", "a", "in", "and", "And"]
const PHONE = "555 555 0142"
const EMAIL = "resume@example.com"
const HIDDEN = ["\u200B", "\u200E", "\u202A", "\u2060", "\u2066", "\uFEFF", "\u00AD", "(cid:7)"]

const random = (seed: number) => {
  let state = seed
  const next = () => {
    state = (state + 0x6d2b79f5) | 0
    let value = Math.imul(state ^ (state >>> 15), 1 | state)
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296
  }
  const below = (count: number) => Math.floor(next() * count)
  return { next, below, pick: <T>(values: T[]) => values[below(values.length)] }
}
type Random = ReturnType<typeof random>

// A word of the resume. `before` is what only separates it from the one before.
type Token = { word: string; paragraph: number; before?: string }

const monthName = (date: string) => (date === "present" ? "Present" : `${["January", "February", "March"][+date.slice(5) - 1]} ${date.slice(0, 4)}`)

const make = ({ below, next, pick }: Random) => {
  const phrase = (count: number) => Array.from({ length: count }, () => pick(WORDS)).join(" ")
  const experience = Array.from({ length: 1 + below(3) }, (_, role) => ({
    company: { slug: `c${role}`, name: `Company${role} ${phrase(below(2))}`.trim() },
    title: phrase(1 + below(3)),
    start: `20${10 + role}-0${1 + below(3)}`,
    end: role ? `20${11 + role}-0${1 + below(3)}` : "present",
    ...(next() < 0.8 ? { location: "Atlanta, GA" } : {}),
    ...(next() < 0.6 ? { summary: `${phrase(2 + below(10))}.` } : {}),
    ...(next() < 0.6 ? { technologies: Array.from({ length: 1 + below(5) }, (_, item) => `Tool${role}.${item}`) } : {}),
    highlights: Array.from({ length: below(3) }, () => phrase(2 + below(8))),
  }))
  return {
    name: "James Andrew Smith",
    location: "Atlanta, GA",
    title: "Engineer",
    linkedin: "linkedin.com/in/SomeOne",
    github: "github.com/someone",
    website: "someone.codes",
    resume: {
      summary: phrase(3 + below(20)),
      experience,
      talksAndOss: Array.from({ length: 1 + below(3) }, (_, item) => ({ label: `Talk${item} ${phrase(2 + below(5))}` })),
      skills: Array.from({ length: 1 + below(3) }, (_, group) => ({ group: `Group${group}`, items: Array.from({ length: 1 + below(5) }, (_, item) => `Skill${group}.${item} ${phrase(below(2))}`.trim()) })),
      education: [{ degree: "Bachelor of Science", field: "Computer Science", school: "A University", location: "Columbus, GA" }],
    },
  } as unknown as ResumeFacts
}

// The words of a resume as its PDF prints them, and which paragraphs are the
// company lines.
const printed = ({ next, pick }: Random, data: ResumeFacts) => {
  const tokens: Token[] = []
  const companies = new Set<number>()
  let paragraph = 0
  const add = (text: string, before?: string) => {
    text.split(" ").forEach((word, index) => tokens.push({ word, paragraph, ...(index ? {} : { before }) }))
  }
  const line = (text: string, before?: string) => {
    paragraph++
    add(text, before)
  }
  const bar = () => pick([" | ", " |", "| ", " |  "])

  line("James")
  add(pick(['"Andrew"', "\u201CAndrew\u201D", "Andrew"]))
  add("Smith")
  line(data.location)
  // A phone number and an email address are one token each, as no rule is about
  // their digits or letters.
  tokens.push({ word: pick([PHONE, "(555) 555-0142", "555.555.0142"]), paragraph, before: bar() })
  tokens.push({ word: EMAIL, paragraph, before: bar() })
  add(`https://${pick([data.linkedin, data.linkedin.toLowerCase()])}`, bar())
  add(data.website, bar())
  add(`https://${data.github}`, bar())
  line(data.title.toUpperCase())
  line(data.resume.summary)
  line("PROFESSIONAL EXPERIENCE")
  for (const job of data.resume.experience) {
    line(job.company.name + (job.location ? "," : ""))
    companies.add(paragraph)
    if (job.location) add(job.location)
    add(monthName(job.start), pick([" ", "   |   "]))
    add(monthName(job.end), " - ")
    line(job.title)
    if (job.summary) line(job.summary)
    if (job.technologies) {
      // A comma or semicolon stays on the word before it; a bar stands apart.
      const separator = pick([",", ";", ""])
      const end = pick(["", "."])
      line(job.technologies[0] + (job.technologies.length > 1 ? separator : end))
      for (let item = 1; item < job.technologies.length; item++) add(job.technologies[item] + (item < job.technologies.length - 1 ? separator : end), separator ? undefined : bar())
    }
    for (const highlight of job.highlights ?? []) line(highlight, pick(["\u2022 ", "\u2022\n", "\uF0B7 "]))
  }
  line("COMMUNITY AND OPEN SOURCE")
  for (const { label } of data.resume.talksAndOss) line(label, pick(["\u2022 ", "\u2022\n"]))
  line("TECHNICAL SKILLS")
  for (const { group, items } of data.resume.skills) {
    line(`${group}:`, next() < 0.5 ? "\u2022 " : "")
    items.forEach((item, index) => add(item, index ? bar() : " "))
  }
  line("EDUCATION")
  for (const { degree, field, school, location } of data.resume.education) {
    line(`${degree} in ${field}`)
    line(`${school} ${location}`)
  }
  return { tokens, companies }
}

// One reader's text: each reader wraps and spaces the same words its own way,
// and keeps a company line whole.
const textOf = ({ next, pick }: Random, tokens: Token[], companies: Set<number>) =>
  tokens
    .map((token, index) => {
      const starts = index === 0 || token.paragraph !== tokens[index - 1].paragraph
      const apart = starts ? pick(["\n", "\n\n", "\f", "\r\n"]) : companies.has(token.paragraph) || next() < 0.8 ? pick([" ", "  ", "\u00A0"]) : "\n"
      return `${index ? apart : ""}${token.before?.trimStart() ?? ""}${token.before && !/\s$/.test(token.before) ? " " : ""}${token.word}`
    })
    .join("")

// The words alone, without the punctuation a list is allowed to choose.
const bare = (tokens: Token[]) => tokens.map(({ word }) => word.replace(/[,;.]+$/, "")).join("\n")

const defects = (r: Random, tokens: Token[], companies: Set<number>) => {
  const { below, pick, next } = r
  const at = below(tokens.length)
  const other = below(tokens.length)
  const without = tokens.filter((_, index) => index !== at)
  const made: [string, Token[]][] = [
    ["a word dropped", without],
    ["a word added", [...tokens.slice(0, at), { word: pick(WORDS), paragraph: tokens[at].paragraph }, ...tokens.slice(at)]],
    ["a word added at the end", [...tokens, { word: pick(WORDS), paragraph: tokens.at(-1)!.paragraph }]],
    ["the last word dropped", tokens.slice(0, -1)],
    ["two words moved", [...without.slice(0, other), { ...tokens[at], paragraph: (without[other] ?? without.at(-1)!).paragraph, before: undefined }, ...without.slice(other)]],
  ]
  const first = below(tokens.length - 1)
  made.push(["two words joined", [...tokens.slice(0, first), { ...tokens[first], word: tokens[first].word + tokens[first + 1].word }, ...tokens.slice(first + 2)]])
  // Where the words of the contact line meet the phone number and the address.
  const contact = tokens.findIndex(({ word }) => word === EMAIL)
  const join = pick([contact - 2, contact - 1, contact])
  made.push(["a word joined to a contact detail", [...tokens.slice(0, join), { ...tokens[join], word: tokens[join].word + tokens[join + 1].word }, ...tokens.slice(join + 2)]])

  const texts = made.filter(([, changed]) => bare(changed) !== bare(tokens)).map(([kind, changed]): [string, string] => [kind, textOf(r, changed, companies)])

  const company = pick([...companies])
  const inside = tokens.map((token, index) => ({ token, index })).filter(({ token, index }) => token.paragraph === company && index && tokens[index - 1].paragraph === company)
  if (inside.length) {
    const split = pick(inside).index
    const paragraph = 10_000
    texts.push([
      "a company line broken",
      textOf(
        r,
        tokens.map((token, index) => (token.paragraph === company && index >= split ? { ...token, paragraph } : token)),
        companies,
      ),
    ])
  }

  const sound = textOf(r, tokens, companies)
  const position = next() < 0.1 ? sound.length : below(sound.length)
  texts.push(["a hidden character", sound.slice(0, position) + pick(HIDDEN) + sound.slice(position)])
  return texts
}

const resumes = Array.from({ length: SEEDS }, (_, index) => index + 1).map((seed) => {
  const r = random(seed)
  const data = make(r)
  const { tokens, companies } = printed(r, data)
  const readings = Object.fromEntries(READERS.map((reader) => [reader, textOf(r, tokens, companies)]))
  return { seed, r, data, tokens, companies, readings }
})

describe("what the readers give", () => {
  it("passes when every reader gives the site's words in order", () => {
    expect(resumes.flatMap(({ seed, data, readings }) => checkReadings(readings, data).map((finding) => `seed ${seed}: ${finding}`))).toEqual([])
  })

  it("is refused for any one reader that does not, whatever the defect", { timeout: 120_000 }, () => {
    const passed: string[] = []
    const kinds = new Set<string>()
    for (const { seed, r, data, tokens, companies, readings } of resumes)
      for (const reader of READERS)
        for (const [kind, text] of defects(r, tokens, companies)) {
          kinds.add(kind)
          const findings = checkReadings({ ...readings, [reader]: text }, data)
          expect(findings.join("\n")).not.toMatch(/555|0142|resume@example/)
          if (!findings.length) passed.push(`seed ${seed}, ${reader}: ${kind}`)
        }

    expect(passed).toEqual([])
    expect([...kinds].sort()).toEqual([
      "a company line broken",
      "a hidden character",
      "a word added",
      "a word added at the end",
      "a word dropped",
      "a word joined to a contact detail",
      "the last word dropped",
      "two words joined",
      "two words moved",
    ])
  })
})

// Every paragraph and every list of the clean test PDF.
describe("the paragraphs and lists of the resume", async () => {
  const lines = linesOf((await readPdf(new Uint8Array(readFileSync(new URL("./fixtures/clean.pdf", import.meta.url))))).pages)
  const rules = (changed: typeof lines) => checkParagraphs(changed, facts as ResumeFacts).map((finding) => finding.split(". Fix: ")[0])
  const plain = (text: string) =>
    text
      .replace(/[\u201C\u201D]/g, '"')
      .replace(/[\u2018\u2019]/g, "'")
      .replace(/\s+/g, " ")
  const { summary, experience, talksAndOss, skills } = (facts as ResumeFacts).resume

  it("pass as they are printed", () => {
    expect(rules(lines)).toEqual([])
  })

  it("are refused when any one of them ends in one word", () => {
    const paragraphs = [
      summary,
      ...experience.flatMap((job) => [job.summary, job.technologies?.join(", "), ...(job.highlights ?? [])]),
      ...talksAndOss.map(({ label }) => label),
      ...skills.map(({ items }) => items.join(" | ")),
    ].filter((value) => value !== undefined)

    // The last line of each is found by the two words the paragraph ends in.
    for (const [number, value] of paragraphs.entries()) {
      const tail = plain(value).split(" ").slice(-2).join(" ")
      const index = lines.findIndex((line) => plain(line.text).replace(/\.$/, "").endsWith(tail.replace(/\.$/, "")))
      const words = lines[index].text.split(/\s+/)
      const changed = [...lines.slice(0, index), { ...lines[index], text: words.slice(0, -1).join(" ") }, { ...lines[index], text: words.at(-1)! }, ...lines.slice(index + 1)]
      expect(rules(changed).filter((finding) => finding.endsWith("ends in one word on a line of its own")).length, `paragraph ${number}`).toBe(1)
    }
    expect(paragraphs.length).toBeGreaterThan(35)
  })

  it("are refused when a page break falls anywhere inside a list", () => {
    const lists = [...experience.map((job) => job.highlights ?? []), talksAndOss.map(({ label }) => label), skills.map(({ group }) => `${group}:`)]

    let breaks = 0
    for (const [number, items] of lists.entries())
      for (const item of items.slice(1)) {
        const start = lines.findIndex((line) =>
          plain(line.text)
            .replace(/^\u2022\s*/, "")
            .startsWith(plain(item).split(" ").slice(0, 3).join(" ")),
        )
        const changed = lines.map((line, index) => ({ ...line, page: index >= start ? 1 : 0 }))
        expect(rules(changed).filter((finding) => finding.includes("is split across a page break")).length, `list ${number}, line ${start}`).toBe(1)
        breaks++
      }
    expect(breaks).toBeGreaterThan(20)
  })
})
