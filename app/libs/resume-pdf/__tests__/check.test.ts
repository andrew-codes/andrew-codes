// The rules come from the request that added this check: the resume PDF must
// stay readable by applicant tracking systems, and its phone number must never
// reach a log. Assert on findings only: a failed comparison of extracted text
// would print it.
import { execFile } from "node:child_process"
import { readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { describe, expect, it } from "vitest"
import { checkResumePdf, type ResumeFacts } from "../check"
import facts from "./fixtures/facts.json"

const fixture = (name: string) => fileURLToPath(new URL(`./fixtures/${name}.pdf`, import.meta.url))
const read = (name: string) => new Uint8Array(readFileSync(fixture(name)))
const clean = read("clean")

// The made-up contact details every fixture carries.
const SECRETS = /555\D{0,3}555|0142|resume@example/

const rulesOf = (findings: string[]) => [...new Set(findings.map((finding) => finding.split(":")[0]))].sort()

const BROKEN: [string, string[]][] = [
  ["symbol-bullets", ["characters"]],
  ["no-text-mapping", ["characters", "headings"]],
  ["page-header", ["header"]],
  ["contact-in-header", ["contact", "header"]],
  ["two-columns", ["facts", "order"]],
  ["skills-table", ["facts", "order", "table"]],
  ["wrong-title", ["facts"]],
  ["spaced-heading", ["headings"]],
  ["scan", ["images", "tags", "text"]],
  ["picture", ["images"]],
  ["untagged", ["tags"]],
  ["fonts-not-embedded", ["fonts"]],
  ["three-pages", ["facts", "pages"]],
  ["password", ["opens"]],
]

describe("checkResumePdf", () => {
  it("passes the resume the fixtures are made from", async () => {
    expect((await checkResumePdf(clean, facts)).findings).toEqual([])
  })

  it.each(BROKEN)("refuses %s", async (name, rules) => {
    const { findings } = await checkResumePdf(read(name), facts)

    expect(rulesOf(findings)).toEqual(rules)
    expect(findings.join("\n")).not.toMatch(SECRETS)
  })

  it("refuses a file over 2.5 MB", async () => {
    const padded = new Uint8Array(2.6 * 1024 * 1024).fill(32)
    padded.set(clean)

    expect(rulesOf((await checkResumePdf(padded, facts)).findings)).toEqual(["size"])
  })
})

type Path = (string | number)[]

const leaves = (value: unknown, path: Path = []): Path[] =>
  typeof value === "string"
    ? [path]
    : Object.entries(value as object).flatMap(([key, child]) => leaves(child, [...path, /^\d+$/.test(key) ? +key : key]))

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
  else set(data, path, `${value} Changed`)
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
  const section = list === "items" ? "skills" : "experience"
  return facts.resume[section].flatMap((entry, from) =>
    (entry as unknown as Record<string, string[]>)[list].map((item, index) => ({ section, list, from, index, item })),
  )
})

const relocated = ({ section, list, from, index }: (typeof relocations)[number]) => {
  const data = structuredClone(facts) as ResumeFacts
  const entries = data.resume[section] as unknown as Record<string, string[]>[]
  const [item] = entries[from][list].splice(index, 1)
  entries[(from + 1) % entries.length][list].push(item)
  return data
}

// Email and phone are not in the site's data, and the contact line is checked
// as one block, so contact facts move only in the contact-in-header fixture.
const movable = printed.filter((path) => path[0] === "resume" || path[0] === "title")

// A property of every printed fact, run over all of them.
describe("every printed fact", () => {
  const refuses = async (cases: [string, ResumeFacts][]) => {
    const passed: string[] = []
    for (const [label, data] of cases) {
      const { findings } = await checkResumePdf(clean, data)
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
    const { highlights } = data.resume.experience[0]
    ;[highlights[0], highlights[1]] = [highlights[1], highlights[0]]

    await refuses([["achievements 1 and 2", data]])
  })

  it("is refused when a list item sits under another job or group", { timeout: 120_000 }, async () => {
    await refuses(relocations.map((move) => [`${move.list} ${move.from}.${move.index}`, relocated(move)]))
  })
})

describe("yarn check:resume", () => {
  const script = fileURLToPath(new URL("../../../../scripts/check-resume-pdf.ts", import.meta.url))
  const run = (path: string) =>
    new Promise<{ code: number; output: string }>((resolve) =>
      execFile(process.execPath, [script, path], (error, stdout, stderr) =>
        resolve({ code: error ? Number(error.code) : 0, output: stdout + stderr }),
      ),
    )

  // The script reads the live resume data, which these fixtures may no longer
  // match, so only what must hold whatever that data says is asserted.
  it("fails on every broken PDF without printing its contact details", { timeout: 120_000 }, async () => {
    for (const [name] of BROKEN) {
      const { code, output } = await run(fixture(name))
      expect(code, name).toBe(1)
      expect(SECRETS.test(output), name).toBe(false)
    }
  })

  it("fails without a stack trace on a file it cannot read", async () => {
    const { code, output } = await run(fixture("missing"))

    expect(code).toBe(1)
    expect(output).toBe("The resume PDF check could not run: Error.\n")
  })
})
