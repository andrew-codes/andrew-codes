import { describe, expect, it } from "vitest"
import { resume } from "../../data/resume"
import { buildResumeView, searchResume } from "../resume-view"

// Rule: for any words typed, the resume page keeps exactly the roles, skill
// groups, schools and other entries that hold every one of them, each word at
// the start of a word. Staff and principal name one level of engineer, so either
// one typed in full is held where the other is. The expected answer comes from
// the resume data alone.

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"]
const month = (value: string) => (value === "present" ? "Present" : `${MONTHS[Number(value.slice(5)) - 1]} ${value.slice(0, 4)}`)

const entries: Record<"summary" | "experience" | "community" | "skills" | "education", string[][]> = {
  summary: [[resume.summary]],
  experience: resume.experience.map((job) => [
    `${month(job.start)} - ${month(job.end)}`,
    job.title,
    job.company.name,
    job.location ?? "",
    job.summary ?? "",
    (job.technologies ?? []).join(", "),
    ...(job.highlights ?? []),
  ]),
  community: resume.talksAndOss.map(({ label }) => [label]),
  skills: resume.skills.map(({ group, items }) => [group, items.join(", ")]),
  education: resume.education.map(({ school, degree, field, location }) => [school, `${degree} in ${field}`, location]),
}

const isLetterOrDigit = (char: string) => /[\p{L}\p{N}]/u.test(char)
const startsAWordOf = (text: string, word: string) => {
  const low = text.toLowerCase()
  for (let at = low.indexOf(word); at >= 0; at = low.indexOf(word, at + 1)) {
    if (at === 0 || !isLetterOrDigit(low[at - 1])) return true
  }
  return false
}
const namesOf = (word: string) => (word === "staff" || word === "principal" ? ["staff", "principal"] : [word])
const holdsAll = (fields: string[], words: string[]) => words.every((word) => namesOf(word).some((name) => fields.some((field) => startsAWordOf(field, name))))

// A fixed seed, so that every run tries the same cases.
const random = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

describe("searching the resume", () => {
  const view = buildResumeView(resume)
  const ids = (found: typeof view) => Object.fromEntries(Object.entries(found).map(([kind, list]) => [kind, list.map((entry) => entry.id)]))
  const vocabulary = Object.values(entries).flat(2).join(" ").split(/\s+/).filter(Boolean)

  it("keeps exactly what holds every typed word", () => {
    const next = random(42865)
    const pick = <T>(list: readonly T[]) => list[Math.floor(next() * list.length)]
    // A whole word, its start, its middle, or a word the resume does not have.
    const word = () => {
      const from = pick(vocabulary)
      const cut = 1 + Math.floor(next() * from.length)
      const text = pick([from, from.slice(0, cut), from.slice(cut - 1), "xylophone", "c#", "react.js", "(", "2b+", "staff", "principal"])
      return pick([text, text.toUpperCase(), text.toLowerCase()])
    }
    let found = 0
    let missed = 0

    for (let index = 0; index < 5000; index++) {
      // The words are known before they are typed, so the code under test has no part in the expected answer.
      const typed = Array.from({ length: Math.floor(next() * 4) }, word)
      const query = pick(["", " "]) + typed.join(pick([" ", "  "]))
      const words = typed.map((part) => part.toLowerCase())
      const expected = Object.fromEntries(Object.entries(entries).map(([kind, list]) => [kind, list.flatMap((fields, at) => (holdsAll(fields, words) ? [view[kind as keyof typeof view][at].id] : []))]))
      const kept = ids(searchResume(view, query))

      expect(kept, JSON.stringify(query)).toEqual(expected)
      if (Object.values(kept).some((list) => list.length > 0)) found++
      else missed++
    }
    expect(Math.min(found, missed), "both answers were tried often").toBeGreaterThan(500)
  })

  it.each(["staff engineer", "principal engineer", "Staff", "principal eng"])("finds the same entries for either name of the level: %s", (query) => {
    expect(ids(searchResume(view, query))).toEqual({ summary: ["summary"], experience: ["atlassian-2025-11", "microsoft-2020-12", "experience-2019-06"], community: [], skills: [], education: [] })
  })

  it("gives every entry an id of its own", () => {
    const all = Object.values(ids(view)).flat()
    expect(new Set(all).size).toBe(all.length)
  })
})
