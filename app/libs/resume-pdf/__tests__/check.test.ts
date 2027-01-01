// The rules come from the request that added this check: the resume PDF must
// stay readable by applicant tracking systems, and its phone number must never
// reach a log. Assert on findings only: a failed comparison of extracted text
// would print it.
import { execFile } from "node:child_process"
import { readFileSync } from "node:fs"
import { delimiter } from "node:path"
import { fileURLToPath } from "node:url"
import { describe, expect, it } from "vitest"
import { checkAddressLinks, checkLines, checkResumePdf, checkText, linesOf, readBodies, readPdf, type ResumeFacts } from "../check"
import { brokenLayouts, layoutOf } from "./layouts"
import facts from "./fixtures/facts.json"
import { recorded } from "./recorded"

const fixture = (name: string) => fileURLToPath(new URL(`./fixtures/${name}.pdf`, import.meta.url))
const read = (name: string) => new Uint8Array(readFileSync(fixture(name)))
const clean = read("clean")
const cleanReaders = recorded("clean")

// The made-up contact details every fixture carries.
const SECRETS = /555\D{0,3}555|0142|resume@example/

const rulesOf = (findings: string[]) => [...new Set(findings.map((finding) => finding.split(":")[0]))].sort()

const BROKEN: [string, string[]][] = [
  ["symbol-bullets", ["characters"]],
  ["no-text-mapping", ["characters", "contact", "fonts", "headings", "layout", "readers"]],
  ["page-header", ["header", "readers"]],
  ["contact-in-header", ["contact", "header", "layout", "readers"]],
  ["two-columns", ["facts", "layout", "lines", "order", "pages", "readers"]],
  ["skills-table", ["facts", "layout", "lines", "order", "readers", "table"]],
  ["wrong-title", ["facts", "layout", "lines", "readers"]],
  ["spaced-heading", ["headings", "readers"]],
  ["scan", ["images", "tags", "text"]],
  ["picture", ["images"]],
  ["untagged", ["tags"]],
  ["fonts-not-embedded", ["fonts"]],
  ["three-pages", ["facts", "pages", "readers"]],
  ["password", ["opens"]],
  ["ligature", ["characters", "facts", "layout", "lines", "readers"]],
  ["one-colour-mask", ["images"]],
  // The addresses as plain text, the way the resume printed them before.
  ["plain-addresses", ["addresses", "layout", "readers"]],
  ["two-website-links", ["addresses"]],
  ["wide-website-link", ["addresses"]],
  // Unlinked, and read as two pieces of text.
  ["split-website-unlinked", ["addresses"]],
  // Two of the earlier roles follow the role above without the space before.
  ["run-together", ["lines"]],
  ["joined-title", ["layout", "lines"]],
  // Every finding that can be made without the scanned page is made.
  ["scan-and-symbol-bullets", ["characters", "images", "text"]],
  // The layout before this one: readers take the dates for a second column.
  ["right-edge-dates", ["readers"]],
  // A bar before the dates without the wider space a resume parser needs.
  ["plain-bar", ["gap"]],
  ["one-word-line", ["layout"]],
  ["split-list", ["layout", "lines"]],
  ["hidden-character", ["characters"]],
]

describe("checkResumePdf", () => {
  it("passes the resume the fixtures are made from", async () => {
    expect((await checkResumePdf(clean, facts, cleanReaders)).findings).toEqual([])
  })

  it.each(BROKEN)("refuses %s", async (name, rules) => {
    const { findings } = await checkResumePdf(read(name), facts, recorded(name))

    expect(rulesOf(findings)).toEqual(rules)
    expect(findings.join("\n")).not.toMatch(SECRETS)
  })

  it("names each of the three addresses a resume with plain text gets wrong", async () => {
    const { findings } = await checkResumePdf(read("plain-addresses"), facts, recorded("plain-addresses"))

    expect(findings.filter((finding) => finding.startsWith("addresses:")).map((finding) => finding.split(". Fix: ")[0])).toEqual([
      "addresses: the LinkedIn address is not printed with https:// and nothing else added",
      "addresses: the GitHub address is not printed with https:// and nothing else added",
      "addresses: the website address is not a link to it",
    ])
  })

  it("refuses a file over 2.5 MB", async () => {
    const padded = new Uint8Array(2.6 * 1024 * 1024).fill(32)
    padded.set(clean)

    expect(rulesOf((await checkResumePdf(padded, facts, cleanReaders)).findings)).toEqual(["size"])
  })
})

type Path = (string | number)[]

const leaves = (value: unknown, path: Path = []): Path[] => (typeof value === "string" ? [path] : Object.entries(value as object).flatMap(([key, child]) => leaves(child, [...path, /^\d+$/.test(key) ? +key : key])))

// Slugs are internal codes that no resume prints.
const printed = leaves(facts).filter((path) => path.at(-1) !== "slug")

const holderOf = (data: unknown, path: Path) => path.slice(0, -1).reduce((node, key) => (node as never)[key], data) as never
const valueOf = (data: unknown, path: Path): string => (holderOf(data, path) as never)[path.at(-1)!]
const set = (data: unknown, path: Path, value: string) => ((holderOf(data, path) as Record<string, string>)[path.at(-1)!] = value)

const kindOf = (path: Path) => path.filter((key) => typeof key === "string").join(".")
// The job, skill group or entry a fact sits under.
const placeOf = (path: Path) => path.slice(0, path[0] === "resume" ? 3 : 1).join(".")

const altered = (path: Path) => {
  const data = structuredClone(facts) as ResumeFacts
  const value = valueOf(data, path)
  const key = path.at(-1)
  if (key === "start" || key === "end") set(data, path, value.endsWith("01") ? "2024-02" : "2024-01")
  // A phone number pasted into the data by mistake must not reach a finding.
  else set(data, path, `${value} 555 555 0142`)
  return data
}

// Trades a fact with one from another job, group or section: the same kind of
// fact where one differs, so that both still look plausible where they land.
const moved = (path: Path) => {
  const data = structuredClone(facts) as ResumeFacts
  const value = valueOf(data, path)
  const from = printed.findIndex((other) => other.join() === path.join())
  const after = [...printed.slice(from + 1), ...printed.slice(0, from)]
  const elsewhere = after.filter((other) => placeOf(other) !== placeOf(path) && valueOf(data, other) !== value)
  const other = elsewhere.find((candidate) => kindOf(candidate) === kindOf(path)) ?? elsewhere[0]
  set(data, path, valueOf(data, other))
  set(data, other, value)
  return data
}

// Takes one item out of a job or group and puts it under the next one.
const relocations = (["technologies", "highlights", "items"] as const).flatMap((list) => {
  const section: "skills" | "experience" = list === "items" ? "skills" : "experience"
  return (facts.resume[section] as unknown as Record<string, string[] | undefined>[]).flatMap((entry, from) => (entry[list] ?? []).map((item, index) => ({ section, list, from, index, item })))
})

const relocated = ({ section, list, from, index }: (typeof relocations)[number]) => {
  const data = structuredClone(facts) as ResumeFacts
  const entries = data.resume[section] as unknown as Record<string, string[] | undefined>[]
  const [item] = entries[from][list]!.splice(index, 1)
  ;(entries[(from + 1) % entries.length][list] ??= []).push(item)
  return data
}

// Email and phone are not in the site's data, so contact facts are not traded
// here. The cases on the text of the resume move each one.
const movable = printed.filter((path) => path[0] === "resume" || path[0] === "title")

// A property of every printed fact, run over all of them.
describe("every printed fact", () => {
  const refuses = async (cases: [string, ResumeFacts][]) => {
    const passed: string[] = []
    for (const [label, data] of cases) {
      const { findings } = await checkResumePdf(clean, data, cleanReaders)
      if (!findings.length) passed.push(label)
      expect(findings.join("\n")).not.toMatch(SECRETS)
    }
    expect(passed).toEqual([])
  }

  it("is refused when altered", { timeout: 120_000 }, async () => {
    await refuses(printed.map((path) => [path.join("."), altered(path)]))
  })

  it("is refused when traded with a fact from elsewhere", { timeout: 120_000 }, async () => {
    await refuses(movable.map((path) => [path.join("."), moved(path)]))
  })

  it("is refused when two achievements of one job trade places", async () => {
    const data = structuredClone(facts) as ResumeFacts
    const highlights = data.resume.experience[0].highlights!
    ;[highlights[0], highlights[1]] = [highlights[1], highlights[0]]

    await refuses([["achievements 1 and 2", data]])
  })

  it("is refused when a list item sits under another job or group", { timeout: 120_000 }, async () => {
    await refuses(relocations.map((move) => [`${move.list} ${move.from}.${move.index}`, relocated(move)]))
  })
})

// The same rules on the PDF's side: its text is damaged and the data is not.
describe("the text of the resume", async () => {
  const bodies = await readBodies(clean)
  const rulesFor = (pages: string[], data: ResumeFacts = facts) => rulesOf(checkText(pages, data).findings)
  // A value as the PDF prints it, however its lines wrap.
  const printedAs = (value: string) =>
    new RegExp(
      value
        .split(" ")
        .map((word) =>
          word
            .replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
            .replace(/'/g, "['\u2019]")
            .replace(/"/g, '["\u201C\u201D]'),
        )
        .join("\\s+"),
    )
  const replaceIn = (pattern: RegExp, by: string) => {
    const page = bodies.findIndex((body) => pattern.test(body))
    return bodies.map((body, index) => (index === page ? body.replace(pattern, by) : body))
  }
  const without = (page: number, start: number, length: number) => bodies.map((body, index) => (index === page ? body.slice(0, start) + body.slice(start + length) : body))
  const passing = (cases: [string, string[]][]) => cases.filter(([, pages]) => !checkText(pages, facts).findings.length).map(([label]) => label)

  it("passes as it is printed", () => {
    expect(rulesFor(bodies)).toEqual([])
  })

  it("is refused without any one of its words", { timeout: 120_000 }, () => {
    const cases = bodies.flatMap((body, page) =>
      [...body.matchAll(/[^\s|\u2022]*[\p{L}\p{N}][^\s|\u2022]*/gu)].map((word): [string, string[]] => [`page ${page + 1} at ${word.index}`, without(page, word.index, word[0].length)]),
    )

    expect(cases.length).toBeGreaterThan(500)
    expect(passing(cases)).toEqual([])
  })

  it("is refused without the bullet of any one achievement or community line", () => {
    const experience = bodies.join("").indexOf("PROFESSIONAL EXPERIENCE")
    const skills = bodies.join("").indexOf("TECHNICAL SKILLS")
    const cases = bodies.flatMap((body, page) => {
      const before = bodies.slice(0, page).join("").length
      return [...body.matchAll(/\u2022/g)]
        .filter((bullet) => before + bullet.index > experience && before + bullet.index < skills)
        .map((bullet): [string, string[]] => [`page ${page + 1} at ${bullet.index}`, without(page, bullet.index, 1)])
    })

    expect(cases.length).toBe(facts.resume.experience.flatMap((job) => job.highlights ?? []).length + facts.resume.talksAndOss.length)
    expect(passing(cases)).toEqual([])
  })

  // Jobs share technologies, so each list is found whole and edited in place.
  it("is refused when two items of a list run together", () => {
    const lists = [...facts.resume.skills.map(({ items }) => ({ items, separator: "|" })), ...facts.resume.experience.flatMap(({ technologies }) => (technologies ? [{ items: technologies, separator: "," }] : []))]
    const cases = lists.flatMap(({ items, separator }) => {
      const list = new RegExp(items.map((item) => printedAs(item).source).join(`\\s*\\${separator}\\s*`))
      const page = bodies.findIndex((body) => list.test(body))
      const found = list.exec(bodies[page])!
      return [...found[0].matchAll(new RegExp(`\\${separator}`, "g"))].map(({ index }): [string, string[]] => {
        const at = found.index + index
        return [`page ${page + 1} at ${at}`, bodies.map((body, number) => (number === page ? `${body.slice(0, at)} ${body.slice(at + 1)}` : body))]
      })
    })

    // One case for every separator, none of them the same place twice.
    expect(new Set(cases.map(([label]) => label)).size).toBe(lists.reduce((total, { items }) => total + items.length - 1, 0))
    expect(passing(cases)).toEqual([])
  })

  it("accepts a fact that starts with a period", () => {
    const data = structuredClone(facts) as ResumeFacts
    const { items } = data.resume.skills[0]
    const pattern = printedAs(`| ${items[1]} |`)
    items[1] = ".NET"

    expect(rulesFor(replaceIn(pattern, "| .NET |"), data)).toEqual([])
  })

  it("is refused with the old heading back", () => {
    expect(rulesFor([bodies[0], `${bodies[1]}\nADDITIONAL RELEVANT EXPERIENCE`])).toEqual(["headings"])
  })

  const contactFields = {
    name: /James .Andrew. Smith/,
    city: printedAs(facts.location),
    email: /resume@example\.com/,
    phone: /\(?555\D{0,3}555\D{0,3}0142/,
    LinkedIn: /linkedin\.com\/in\/jamesandrewsmith/i,
    GitHub: /github\.com\/andrew-codes/i,
    website: /(?<=\s)andrew\.codes/,
  }

  it.each(Object.entries(contactFields))("is refused when the %s is not at the top of page 1", (_, field) => {
    const [first, second] = bodies
    const found = field.exec(first)!
    const rest = first.replace(field, "")
    const title = facts.title.toUpperCase()

    // A page break just before it, a move to page 2, and a move below the title.
    for (const pages of [
      [first.slice(0, found.index), first.slice(found.index) + second],
      [rest, `${second}\n${found[0]}`],
      [rest.replace(title, `${title}\n${found[0]}`), second],
    ])
      expect(rulesFor(pages)).toContain("contact")
  })
})

// The rule for the printed lines, from the request: every role's company with
// place and dates, title, description and technologies stands on lines of its
// own that cannot join the line above, roles stand apart, none starts on page 2
// after fewer than two lines, and no line breaks a word at a hyphen. The layouts
// and what each defect must be refused for are made in ./layouts.
describe("the lines of the resume", () => {
  const SEEDS = 400
  const seeds = Array.from({ length: SEEDS }, (_, index) => index + 1)

  it("pass in every sound layout", () => {
    expect(seeds.filter((seed) => checkLines(layoutOf(seed).lines, layoutOf(seed).facts).length)).toEqual([])
  })

  it("are refused for each defect, wherever it is", { timeout: 120_000 }, () => {
    const kinds = new Set<string>()
    const passed = seeds.flatMap((seed) =>
      brokenLayouts(seed).flatMap(({ kind, lines, facts, finding }) => {
        kinds.add(kind)
        const findings = checkLines(lines, facts)
        expect(findings.join("\n")).not.toMatch(SECRETS)
        // The size of the gap is measured from the page, so it is not compared.
        return findings.some((found) => found.replace(/gap of [\d.]+ pt/, "gap of # pt").startsWith(`lines: ${finding}`)) ? [] : [`seed ${seed}: ${kind}`]
      }),
    )

    expect(passed).toEqual([])
    expect([...kinds].sort()).toEqual(["a wide gap inside a role", "dates on their own line", "no dates", "not its own line", "roles close together", "runs into the line above", "split at a hyphen", "starts at the foot of a page break"])
  })

  it("refuses a title and a description printed on one row", async () => {
    const { findings } = await checkResumePdf(read("joined-title"), facts, recorded("joined-title"))

    expect(findings.map((finding) => finding.split(". Fix: ")[0])).toContain("lines: resume.experience[1].title is not a printed line of its own")
  })

  it("accept a technology list with any separator the words' check accepts", async () => {
    const lines = linesOf((await readPdf(clean)).pages)

    for (const separator of [";", "|"]) {
      const printed = lines.map((line) => (line.text.startsWith("TypeScript, ") ? { ...line, text: line.text.replaceAll(",", separator) } : line))
      expect(checkLines(printed, facts)).toEqual([])
    }
  })

  it("do not crash with the Education heading drawn above everything", async () => {
    const lines = linesOf((await readPdf(clean)).pages)
    const heading = lines.find((line) => line.text === "EDUCATION")!

    expect(() => checkLines([heading, ...lines.filter((line) => line !== heading)], facts)).not.toThrow()
  })
})

// From the accepted change: LinkedIn and GitHub are printed with https://,
// andrew.codes is printed on its own and is page 1's only link, and every other
// form is refused. Each case below changes the made-up resume of the fixtures.
describe("the web addresses", async () => {
  const bodies = await readBodies(clean)
  const [{ items, links }] = (await readPdf(clean)).pages

  const printed = [
    ["LinkedIn", "https://linkedin.com/in/jamesandrewsmith", "linkedin.com/in/jamesandrewsmith", "https://"],
    ["GitHub", "https://github.com/andrew-codes", "github.com/andrew-codes", "https://"],
    ["website", "andrew.codes", "andrew.codes", ""],
  ]
  const forms = ["", "https://", "http://", "www.", "https://www.", "https:// "].flatMap((prefix) => ["", "/", "@example.invalid"].map((suffix) => ({ prefix, suffix })))

  it.each(printed)("are refused in any other printed form: %s", (label, now, bare, scheme) => {
    // After a space, so that the end of a longer address is never replaced.
    const address = new RegExp(`(?<=\\s)${now.replaceAll(".", "\\.")}`)
    expect(address.test(bodies[0])).toBe(true)

    const wrong = forms.filter(({ prefix, suffix }) => {
      const findings = checkText([bodies[0].replace(address, `${prefix}${bare}${suffix}`), bodies[1]], facts).findings
      expect(findings.join("\n")).not.toMatch(SECRETS)
      const refused = findings.some((finding) => finding.startsWith(`addresses: the ${label} address`))
      return refused === (prefix === scheme && suffix === "")
    })

    expect(wrong).toEqual([])
  })

  const textOf = (value: string) => items.find((item) => item.text.includes(value))!
  const over = (value: string, url: string) => {
    const { x, y, width } = textOf(value)
    return { url, rect: [x, y - 2, x + width, y + 8] }
  }
  const candidates = [
    links[0],
    { ...links[0] },
    over("linkedin.com", "https://andrew.codes/"),
    over("andrew.codes", "http://andrew.codes/"),
    over("linkedin.com", "https://linkedin.com/in/jamesandrewsmith"),
    over("github.com", "https://github.com/andrew-codes"),
  ]

  it("have one link on page 1, on the website address alone", () => {
    expect(links.map((link) => link.url)).toEqual(["https://andrew.codes/"])

    // Every set of the six links: only one of the first two, alone, passes.
    const wrong: number[] = []
    for (let set = 0; set < 2 ** candidates.length; set++) {
      const findings = checkAddressLinks({ items, links: candidates.filter((_, index) => set & (1 << index)), pictures: 0, hasTable: false }, facts.website)
      expect(findings.join("\n")).not.toMatch(/http:|linkedin\.com|github\.com/)
      if (!findings.length !== (set === 1 || set === 2)) wrong.push(set)
    }

    expect(wrong).toEqual([])
  })
})

describe("yarn check:resume", () => {
  const script = fileURLToPath(new URL("../../../../scripts/check-resume-pdf.ts", import.meta.url))
  const frozen = fileURLToPath(new URL("./fixtures/facts.json", import.meta.url))
  // The script starts Docker itself, which the fake one stands in for.
  const env = { ...process.env, PATH: `${fileURLToPath(new URL("./fake-docker", import.meta.url))}${delimiter}${process.env.PATH}` }
  const run = (path: string) =>
    new Promise<{ code: number; output: string }>((resolve) => execFile(process.execPath, [script, path, frozen], { env }, (error, stdout, stderr) => resolve({ code: error ? Number(error.code) : 0, output: stdout + stderr })))

  it("passes the resume the fixtures are made from", async () => {
    const { code, output } = await run(fixture("clean"))

    expect(code).toBe(0)
    expect(output).toMatch(/^The resume PDF passes: 2 pages, \d+ facts in place\.\n$/)
  })

  it("fails on every broken PDF without printing its contact details", { timeout: 120_000 }, async () => {
    for (const [name] of BROKEN) {
      const { code, output } = await run(fixture(name))
      expect(code, name).toBe(1)
      expect(output.startsWith("The resume PDF fails"), name).toBe(true)
      expect(SECRETS.test(output), name).toBe(false)
    }
  })

  it("fails without a stack trace on a file it cannot read", async () => {
    const { code, output } = await run(fixture("missing"))

    expect(code).toBe(1)
    expect(output).toBe("The resume PDF check could not run: Error.\n")
  })
})
