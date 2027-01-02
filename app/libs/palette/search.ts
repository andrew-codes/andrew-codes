// Every word typed must match the start of a word somewhere in an item.

// Text and its weight, most telling first: a word scores by the first field that holds it.
type Fields = readonly (readonly [string, number])[]

type Span = { text: string; hit: boolean }

// A word as typed, or the synonyms it is one of, any of which will do.
type Word = string | readonly string[]

// Two names for one level of engineer. In the resume, either one typed in full finds both.
const resumeSynonyms: readonly string[] = ["staff", "principal"]

const toWords = (query: string, synonyms: readonly string[] = []): Word[] =>
  query
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => (synonyms.includes(word) ? synonyms : word))

const pattern = (word: Word) => `(?:${[word].flat().map((text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`

const startOfWord = (word: Word, flags = "iu") => new RegExp(`(^|[^\\p{L}\\p{N}])(${pattern(word)})`, flags)

// 0 when some word matches nothing.
const score = (fields: Fields, words: readonly Word[]): number => {
  let total = 0
  for (const word of words) {
    const match = startOfWord(word)
    const field = fields.find(([text]) => match.test(text))
    if (!field) return 0
    total += field[1]
  }
  const [title, weight] = fields[0]
  if (new RegExp(`^${words.map(pattern).join(" ")}`, "iu").test(title)) total += Math.min(60, weight / 4)
  return total
}

// The items that match, best first. Every item, in its own order, for an empty query.
const find = <T extends { fields: Fields; synonyms?: readonly string[] }>(items: readonly T[], query: string): T[] => {
  if (toWords(query).length === 0) return [...items]
  return items
    .map((item) => ({ item, points: score(item.fields, toWords(query, item.synonyms)) }))
    .filter(({ points }) => points > 0)
    .sort((a, b) => b.points - a.points)
    .map(({ item }) => item)
}

// The text cut into the parts that matched and the parts between them.
const mark = (text: string, words: readonly Word[]): Span[] => {
  const cuts = words.flatMap((word) => Array.from(text.matchAll(startOfWord(word, "giu")), (match) => [match.index + match[1].length, match.index + match[0].length])).sort((a, b) => a[0] - b[0])
  const spans: Span[] = []
  let at = 0
  for (const [from, to] of cuts) {
    if (to <= at) continue
    const start = Math.max(from, at)
    if (start > at) spans.push({ text: text.slice(at, start), hit: false })
    spans.push({ text: text.slice(start, to), hit: true })
    at = to
  }
  if (at < text.length) spans.push({ text: text.slice(at), hit: false })
  return spans
}

const LINE = 170

// The line under a result. It shows where the words are: in the short text when they are all there, else in the item's own text.
const snippet = (title: string, short: string, whole: string, words: readonly Word[]): string => {
  if (words.length === 0) return short
  const places = (text: string) =>
    words.flatMap((word) => {
      const match = startOfWord(word).exec(text)
      return match ? [match.index + match[1].length] : []
    })
  const inShort = places(short)
  const inWhole = places(whole)
  const useShort = inShort.length === words.length || inWhole.length === 0 || (places(title).length === words.length && inShort.length === 0) || inWhole.length <= inShort.length
  const text = (useShort ? short : whole).replace(/\s+/g, " ")
  const hits = places(text)
  if (hits.length === 0 || Math.min(...hits) < 34) return text.length > LINE ? `${text.slice(0, text.lastIndexOf(" ", LINE))} …` : text
  const from = text.indexOf(" ", Math.max(0, Math.min(...hits) - 30)) + 1
  let to = Math.min(text.length, from + LINE)
  if (to < text.length) to = text.lastIndexOf(" ", to)
  return `… ${text.slice(from, to)}${to < text.length ? " …" : ""}`
}

export { find, mark, resumeSynonyms, score, snippet, toWords }
export type { Fields, Span, Word }
