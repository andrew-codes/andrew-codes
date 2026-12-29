import { describe, expect, it } from "vitest"
import { automaticNextReads, type NextReadCandidate } from "../nextReads"

const post = (slug: string, date: string | undefined, { topics = [], projects = [], category = "engineering" }: Partial<NextReadCandidate> = {}): NextReadCandidate => ({ slug, date, category, topics, projects })

// Asked for: a post without picks scores only strictly earlier posts, 3 per shared project, 2 per shared topic and 1 for the same category. The top two above 0 win, newer wins ties, then slug. If none score, it gets the newest earlier post.
describe("automaticNextReads", () => {
  const subject = post("subject", "2024-06-01", { topics: ["ai", "nix"], projects: ["tool"] })
  const unrelated = (slug: string, date: string) => post(slug, date, { category: "agility" })

  it("ranks a shared project (3) over a shared topic (2) over the same category (1)", () => {
    const posts = [subject, post("category", "2024-03-01"), post("topic", "2024-02-01", { topics: ["ai"], category: "agility" }), post("project", "2024-01-01", { projects: ["tool"], category: "agility" })]

    expect(automaticNextReads(subject, posts)).toEqual(["project", "topic"])
  })

  it("adds up every shared topic", () => {
    const posts = [post("two-topics", "2023-01-01", { topics: ["ai", "nix"], category: "agility" }), post("project", "2024-01-01", { projects: ["tool"], category: "agility" }), post("one-topic", "2024-02-01", { topics: ["ai"], category: "agility" })]

    expect(automaticNextReads(subject, posts)).toEqual(["two-topics", "project"])
  })

  it("breaks a tie by the newer date, then by slug", () => {
    const posts = [post("older", "2023-01-01"), post("b", "2024-01-01"), post("a", "2024-01-01")]

    expect(automaticNextReads(subject, posts)).toEqual(["a", "b"])
  })

  it("shows one post when only one scores", () => {
    expect(automaticNextReads(subject, [unrelated("newer", "2024-05-01"), post("related", "2023-01-01")])).toEqual(["related"])
  })

  it("shows the newest earlier post when none scores", () => {
    expect(automaticNextReads(subject, [unrelated("older", "2022-01-01"), unrelated("newer", "2023-01-01")])).toEqual(["newer"])
  })

  it("ignores posts dated the same day, later or not at all", () => {
    const posts = [post("same-day", "2024-06-01"), post("later", "2025-01-01"), post("undated", undefined)]

    expect(automaticNextReads(subject, posts)).toEqual([])
    expect(automaticNextReads(post("undated-subject", undefined), [post("old", "2020-01-01")])).toEqual([])
  })
})

// Asked for: no post recommends itself, a missing post or the same post twice, and a later post never changes an earlier post's automatic set.
// Every set of one to four posts, where each post has one of three dates and may or may not share a project, a topic and the category.
describe("automaticNextReads on every set of up to four posts", () => {
  const variants = ["2024-01-01", "2024-02-01", "2024-03-01"].flatMap((date) =>
    [[], ["tool"]].flatMap((projects) => [[], ["ai"]].flatMap((topics) => ["engineering", "agility"].map((category) => ({ date, projects, topics, category })))),
  )

  const sets = function* (size: number, set: NextReadCandidate[] = []): Generator<NextReadCandidate[]> {
    if (set.length === size) {
      yield set
      return
    }
    for (const variant of variants) yield* sets(size, [...set, { slug: `post-${set.length}`, ...variant }])
  }

  it.each([1, 2, 3, 4])("holds for every set of %i", (size) => {
    const broken: unknown[] = []
    for (const posts of sets(size)) {
      for (const subject of posts) {
        const picks = automaticNextReads(subject, posts)
        const real = picks.every((pick) => pick !== subject.slug && posts.some((candidate) => candidate.slug === pick))
        if (picks.length > 2 || !real || new Set(picks).size !== picks.length) broken.push({ rule: "real, distinct, not itself", subject, posts, picks })

        // Publishing each later post is the reverse of taking it away.
        for (const later of posts.filter((candidate) => candidate.date! > subject.date!)) {
          const before = automaticNextReads(
            subject,
            posts.filter((candidate) => candidate !== later),
          )
          if (before.join() !== picks.join()) broken.push({ rule: "unchanged by a later post", subject, later, before, picks })
        }
      }
      if (broken.length > 0) break
    }

    expect(broken.slice(0, 2)).toEqual([])
  })
})
