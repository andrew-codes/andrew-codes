// Made-up resumes and the printed lines of each, from a seed, for the line rule.
import type { Line, ResumeFacts } from "../check"

const MARGIN = 576
const WORDS = ["Built", "teams", "React.js", "C#", "front-end", "2B+", "users", "Node.js", "platform", "(Staff-level)", "testing", "AI-native"]

type Kind = "company" | "title" | "summary" | "technologies" | "other"
type Row = { text: string; right: number; size: number; gap: number; kind: Kind; role?: number; first?: boolean }

const random = (seed: number) => {
  let state = seed
  const next = () => {
    state = (state + 0x6d2b79f5) | 0
    let value = Math.imul(state ^ (state >>> 15), 1 | state)
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296
  }
  const below = (count: number) => Math.floor(next() * count)
  return { next, below, between: (low: number, high: number) => low + next() * (high - low), pick: <T>(values: T[]) => values[below(values.length)] }
}

const monthName = (date: string) => (date === "present" ? "Present" : `${["January", "February", "March"][+date.slice(5) - 1]} ${date.slice(0, 4)}`)

const make = (seed: number) => {
  const { next, below, between, pick } = random(seed)
  const phrase = (count: number) => Array.from({ length: count }, () => pick(WORDS)).join(" ")
  const usual = between(12, 14)
  const rows: Row[] = []
  // A line ends a sentence short of the margin, or it does not.
  const ends = (row: Row) => row.text.endsWith(".") && row.right < MARGIN - 40
  const push = (text: string, kind: Kind, extra: Partial<Row> = {}) => {
    const above = rows.at(-1)
    const gap = extra.gap ?? usual + between(-0.02, 0.02)
    const checked = kind !== "other" && extra.first !== false
    // A checked line is kept apart by its type size alone, unless something
    // else already does it, and then sometimes by nothing else.
    const apart = !above || ends(above) || gap >= 26.4
    const size = extra.size ?? (checked && !apart ? (above!.size === 11 ? 12 : 11) : pick([11, 12]))
    rows.push({ text, kind, right: between(100, 500), gap, ...extra, size })
  }
  // Wraps a value over one to three lines, the later ones in the first's size.
  const block = (value: string, kind: Kind, role: number) => {
    const words = value.split(" ")
    const per = Math.ceil(words.length / (1 + below(3)))
    for (let at = 0; at < words.length; at += per) {
      const text = words.slice(at, at + per).join(" ")
      const last = at + per >= words.length
      push(text, kind, { role, first: at === 0, right: last && next() < 0.7 ? between(100, 500) : MARGIN - between(0, 30), ...(at ? { size: rows.at(-1)!.size } : {}) })
    }
  }

  push("PROFESSIONAL EXPERIENCE", "other", { size: 12, gap: 20 })
  const held = [phrase(2), phrase(3)]
  const experience = Array.from({ length: 2 + below(6) }, (_, role) => {
    const job = {
      company: { slug: `company-${role}`, name: `Company ${role} ${phrase(1)}` },
      title: pick(held),
      start: `20${10 + role}-0${1 + below(3)}`,
      end: role ? `20${11 + role}-0${1 + below(3)}` : "present",
      ...(next() < 0.8 ? { location: "Atlanta, GA" } : {}),
      ...(next() < 0.6 ? { summary: `Summary ${role} ${phrase(3 + below(12))}${next() < 0.8 ? "." : ""}` } : {}),
      ...(next() < 0.6 ? { technologies: Array.from({ length: 1 + below(8) }, (_, item) => `Tool${role}.${item}`) } : {}),
    }
    const period = `${monthName(job.start)} - ${monthName(job.end)}`
    // With or without a bar before the dates.
    push(`${job.company.name}${job.location ? `, ${job.location}` : ""}${pick([" ", " | "])}${period}`, "company", { role, right: MARGIN, ...(role ? { gap: pick([usual * 1.4 + 0.1, usual * 1.5, 26.5, between(usual * 1.5, 40)]) } : {}) })
    block(job.title, "title", role)
    if (job.summary) block(job.summary, "summary", role)
    if (job.technologies) block(`${job.technologies.join(", ")}${next() < 0.7 ? "." : ""}`, "technologies", role)
    for (let item = below(4); item > 0; item--) push(`\u2022 Did ${phrase(4)}${next() < 0.7 ? "." : ""}`, "other", { role, right: next() < 0.5 ? MARGIN : 300 })
    return job
  })
  push("COMMUNITY AND OPEN SOURCE", "other", { size: 12, gap: 24 })
  push("\u2022 Co-founded a meetup.", "other", { size: 11 })
  push("EDUCATION", "summary", { gap: pick([usual, 30]), right: 340 })
  push("Bachelor of Science in Computer Science", "title", { gap: pick([usual, 30]) })
  push("A University", "other")

  const education = [{ degree: "Bachelor of Science", field: "Computer Science", school: "A University", location: "Columbus, GA" }]
  const facts = { name: "A Name", location: "Atlanta, GA", title: "Engineer", linkedin: "", github: "", website: "", resume: { summary: "", skills: [], talksAndOss: [], education, experience } } as ResumeFacts

  // Page 2 starts where no role would follow fewer than two of its lines.
  // A gap says nothing across pages, so no line kept apart by its gap alone
  // starts the page.
  const heldByGap = (at: number) => rows[at].kind !== "other" && rows[at].first !== false && rows[at].size === rows[at - 1].size && !ends(rows[at - 1])
  const breaks = rows.map((_, at) => at).filter((at) => at > 1 && !heldByGap(at) && !rows.slice(at, at + 2).some((row) => row.kind === "company"))
  const pageAt = next() < 0.7 && breaks.length ? pick(breaks) : rows.length
  return { rows, facts, usual, pageAt, between, pick }
}

const print = (rows: Row[], pageAt: number): Line[] => {
  let y = 760
  return rows.map((row, at) => {
    y = at === pageAt || at === 0 ? 760 : y - row.gap
    return { page: at >= pageAt ? 1 : 0, y, right: row.right, size: row.size, text: row.text }
  })
}

const layoutOf = (seed: number) => {
  const { rows, facts, pageAt } = make(seed)
  return { lines: print(rows, pageAt), facts }
}

// Each defect once, at a place the seed picks, with what it must be refused for.
const brokenLayouts = (seed: number) => {
  const { rows, facts, usual, pageAt, between, pick } = make(seed)
  const places = (test: (row: Row, at: number) => unknown) => rows.map((_, at) => at).filter((at) => at > 0 && test(rows[at], at))
  const named = (row: Row) => (row.text === "EDUCATION" ? "the EDUCATION heading" : row.role === undefined ? "resume.education[0].degree" : `resume.experience[${row.role}]${row.kind === "company" ? ": the company with place and dates" : `.${row.kind}`}`)
  const change = (at: number, row: Partial<Row>, above: Partial<Row> = {}) => rows.map((old, index) => (index === at ? { ...old, ...row } : index === at - 1 ? { ...old, ...above } : old))
  const broken: { kind: string; lines: Line[]; facts: ResumeFacts; finding: string }[] = []
  const add = (kind: string, candidates: number[], build: (at: number) => [Row[], number, string]) => {
    if (!candidates.length) return
    const [changed, page, finding] = build(pick(candidates))
    broken.push({ kind, lines: print(changed, page), facts, finding })
  }
  const checked = (row: Row) => row.kind !== "other" && row.first !== false

  add(
    "runs into the line above",
    places((row) => checked(row)),
    (at) => {
      const row = rows[at]
      // Under 26.4 pt, and still wide enough where a role starts.
      const gap = row.kind === "company" ? between(usual * 1.5, 26.3) : usual
      return [change(at, { gap: at === pageAt ? row.gap : gap, size: rows[at - 1].size + pick([0, 0.5, -0.5]) }, { right: pick([MARGIN, MARGIN - 39]), text: pick([rows[at - 1].text, `${rows[at - 1].text.replace(/\.$/, "")}`]) }), pageAt, `${named(row)} can join the line above it`]
    },
  )
  add(
    "not its own line",
    places((row, at) => checked(row) && row.role !== undefined && rows[at - 1].role === row.role && row.kind !== "company"),
    (at) => {
      const joined = { ...rows[at - 1], text: `${rows[at - 1].text} ${rows[at].text}` }
      const lost = rows[at - 1].kind === "company" ? rows[at - 1] : rows[at]
      return [[...rows.slice(0, at - 1), joined, ...rows.slice(at + 1)], pageAt > at - 1 ? pageAt - 1 : pageAt, `${named(lost)} is not a printed line of its own`]
    },
  )
  add(
    "dates on their own line",
    places((row) => row.kind === "company"),
    (at) => {
      const [, name, period] = rows[at].text.match(/^(.*) ((?:January|February|March) \d{4} - .*)$/)!
      const split = [...rows.slice(0, at), { ...rows[at], text: name }, { ...rows[at], text: period, gap: usual }, ...rows.slice(at + 1)]
      return [split, pageAt > at ? pageAt + 1 : pageAt, `${named(rows[at])} is not a printed line of its own`]
    },
  )
  add(
    "no dates",
    places((row) => row.kind === "company"),
    (at) => [change(at, { text: rows[at].text.replace(/ (January|February|March) \d{4} - .*$/, "") }), pageAt, `${named(rows[at])} is not a printed line of its own`],
  )
  add(
    "roles close together",
    places((row, at) => row.kind === "company" && row.role! > 0 && at !== pageAt),
    (at) => [change(at, { gap: pick([usual, usual * 1.4 - 0.1]) }), pageAt, `resume.experience[${rows[at].role}] starts less than`],
  )
  add(
    "a wide gap inside a role",
    places((row, at) => row.role !== undefined && row.kind !== "company" && at !== pageAt),
    (at) => [change(at, { gap: pick([usual * 1.4 + 0.1, between(usual * 1.5, 40)]) }), pageAt, `a gap of # pt or more is inside resume.experience[${rows[at].role}]`],
  )
  add(
    "starts at the foot of a page break",
    places((row) => row.kind === "company" && row.role! > 0),
    (at) => [rows, at - pick([0, 1]), `resume.experience[${rows[at].role}] starts on page 2 after fewer than two printed lines`],
  )
  add(
    "split at a hyphen",
    places((row, at) => at < rows.length - 1 && row.kind === "other" && row.text.startsWith("\u2022")),
    (at) => [change(at, { text: `${rows[at].text} self${pick(["-", "\u2010", "\u00AD"])}` }), pageAt, `page ${at >= pageAt ? 2 : 1}, line ${at >= pageAt ? at - pageAt + 1 : at + 1} breaks at a hyphen inside a word`],
  )
  return broken
}

export { brokenLayouts, layoutOf }
