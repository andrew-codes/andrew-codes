import { describe, expect, it } from "vitest"
import { find, mark, snippet, toWords, type Fields } from "../search"

// Intent: the site is searched by the words a visitor types, a title match
// comes before a match in the text, and a result shows where the words are.

const item = (title: string, body: string) => ({
  title,
  fields: [
    [title, 100],
    [body, 6],
  ] satisfies Fields,
})

const posts = [
  item("Agile Forecasting", "Estimation feeds a forecast of when the work is done."),
  item("Agile Estimation", "Story points and bucketing for a team."),
  item("Jest vs. Mocha: Why Jest Wins", "Comparing two test runners for JavaScript."),
]

const found = (query: string) => find(posts, toWords(query)).map((post) => post.title)

describe("find", () => {
  it("puts a match in a title above a match in the text", () => {
    expect(found("estimation")).toEqual(["Agile Estimation", "Agile Forecasting"])
  })

  it("asks for every word typed", () => {
    expect(found("agile bucketing")).toEqual(["Agile Estimation"])
  })

  it("matches the start of a word only", () => {
    expect(found("script")).toEqual([])
    expect(found("java")).toEqual(["Jest vs. Mocha: Why Jest Wins"])
  })

  it("puts a title first for its start as typed, not for a letter that only folds to it", () => {
    const roles = [item("Senior Software Engineer", ""), item("Software Engineer", "")]
    const first = (query: string) => find(roles, toWords(query))[0].title

    expect(first("software")).toBe("Software Engineer")
    expect(first("ſoftware")).toBe("Senior Software Engineer")
  })

  it("keeps the order given when nothing is typed", () => {
    expect(found("  ")).toEqual(["Agile Forecasting", "Agile Estimation", "Jest vs. Mocha: Why Jest Wins"])
  })

  it("takes a dot or a bracket as text", () => {
    expect(found("vs.")).toEqual(["Jest vs. Mocha: Why Jest Wins"])
    expect(found("(")).toEqual([])
  })
})

describe("mark", () => {
  it("marks each word typed where a word starts", () => {
    expect(mark("Jest vs. Mocha", ["mo", "je"])).toEqual([
      { text: "Je", hit: true },
      { text: "st vs. ", hit: false },
      { text: "Mo", hit: true },
      { text: "cha", hit: false },
    ])
  })

  it("marks the synonym that stands where the typed word does not", () => {
    expect(mark("Principal Engineer", toWords("staff eng", ["staff", "principal"]))).toEqual([
      { text: "Principal", hit: true },
      { text: " ", hit: false },
      { text: "Eng", hit: true },
      { text: "ineer", hit: false },
    ])
  })
})

describe("snippet", () => {
  const short = "How my team sizes work."
  const whole = "We had a meeting about planning every sprint, and it ran long. Then someone suggested bucketing, which sorts stories by relative size."

  it("shows the text around a word that only the whole text holds", () => {
    expect(snippet("Agile Estimation", short, whole, ["bucketing"])).toBe("… long. Then someone suggested bucketing, which sorts stories by relative size.")
  })

  it("keeps the short text when the word is in it", () => {
    expect(snippet("Agile Estimation", short, whole, ["team"])).toBe(short)
  })
})
