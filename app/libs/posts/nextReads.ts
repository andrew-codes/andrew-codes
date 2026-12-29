// The next reads of a post whose writer picked none. Only posts dated strictly
// earlier are candidates, so that publishing a post never changes what an
// older one shows.

type NextReadCandidate = {
  slug: string
  date?: string
  category: string
  topics: readonly string[]
  projects: readonly string[]
}

const MAX_NEXT_READS = 2

const countShared = (a: readonly string[], b: readonly string[]) => new Set(a.filter((value) => b.includes(value))).size

const score = (post: NextReadCandidate, candidate: NextReadCandidate) => 3 * countShared(post.projects, candidate.projects) + 2 * countShared(post.topics, candidate.topics) + (post.category === candidate.category ? 1 : 0)

const automaticNextReads = (post: NextReadCandidate, posts: readonly NextReadCandidate[]): string[] => {
  const { date } = post
  if (!date) return []

  const ranked = posts
    .filter((candidate) => candidate.date !== undefined && candidate.date < date)
    .map((candidate) => ({ slug: candidate.slug, date: candidate.date as string, score: score(post, candidate) }))
    .sort((a, b) => b.score - a.score || b.date.localeCompare(a.date) || a.slug.localeCompare(b.slug))
  const related = ranked.filter((candidate) => candidate.score > 0).slice(0, MAX_NEXT_READS)
  if (related.length > 0) return related.map((candidate) => candidate.slug)

  // With every score at 0, the order above is newest first.
  return ranked.slice(0, 1).map((candidate) => candidate.slug)
}

export { MAX_NEXT_READS, automaticNextReads }
export type { NextReadCandidate }
