// The next reads of a post whose writer picked none. Posts dated strictly
// earlier are the candidates, so that publishing a newer post leaves them as
// they are. A post with nothing earlier gets the nearest later-dated one rather
// than ending empty. That pick moves only for a later post dated closer, or a
// better match on the same date.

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

  const dated = posts.flatMap((candidate) => (candidate.date === undefined ? [] : [{ slug: candidate.slug, date: candidate.date, score: score(post, candidate) }]))
  const ranked = dated.filter((candidate) => candidate.date < date).sort((a, b) => b.score - a.score || b.date.localeCompare(a.date) || a.slug.localeCompare(b.slug))
  if (ranked.length === 0) {
    const later = dated.filter((candidate) => candidate.date > date).sort((a, b) => a.date.localeCompare(b.date) || b.score - a.score || a.slug.localeCompare(b.slug))
    return later.slice(0, 1).map((candidate) => candidate.slug)
  }
  const related = ranked.filter((candidate) => candidate.score > 0).slice(0, MAX_NEXT_READS)
  if (related.length > 0) return related.map((candidate) => candidate.slug)

  // With every score at 0, the order above is newest first.
  return ranked.slice(0, 1).map((candidate) => candidate.slug)
}

export { MAX_NEXT_READS, automaticNextReads }
export type { NextReadCandidate }
