import { describe, expect, it } from "vitest"
import homePosts from "../posts/homePosts"
import pickFeatured from "../posts/pickFeatured"

// Bounded check of the ask for home's Featured Posts: three different posts picked at random from all featured posts, each equally likely, never one already under Latest Posts. All of them when there are three or fewer.
const MOST_POSTS = 12

// The draw at step i chooses among `of - i` places, each by an equal share of 0 to 1. These are the draws just inside both ends of every share, in every combination.
const everyDraw = (of: number, steps: number): number[][] =>
  steps === 0 ? [[]] : everyDraw(of, steps - 1).flatMap((draws) => Array.from({ length: of - steps + 1 }, (_, choice) => [choice + 1e-9, choice + 1 - 1e-9].map((draw) => [...draws, draw / (of - steps + 1)])).flat())

const choose = (of: number, count: number): number => (count === 0 ? 1 : (choose(of - 1, count - 1) * of) / count)

describe("home posts", () => {
  it(`lists every featured post but the latest three, whichever of up to ${MOST_POSTS} posts are featured`, () => {
    for (let total = 0; total <= MOST_POSTS; total++) {
      for (let flags = 0; flags < 1 << total; flags++) {
        const posts = Array.from({ length: total }, (_, place) => ({ place, featured: Boolean(flags & (1 << place)) }))
        const { latest, featured } = homePosts(posts, (post) => post.featured)

        expect(latest).toEqual(posts.slice(0, 3))
        expect(featured).toEqual(posts.filter((post) => post.featured && post.place >= 3))
      }
    }
  })

  it(`picks three different posts, or all, with every set equally likely, from up to ${MOST_POSTS}`, () => {
    for (let of = 0; of <= MOST_POSTS; of++) {
      const shown = Math.min(3, of)
      const times = new Map<string, number>()
      for (const draws of everyDraw(of, shown)) {
        let step = 0
        const picked = pickFeatured(of, 3, () => draws[step++])

        expect(new Set(picked).size).toBe(shown)
        expect(picked.every((place, i) => place >= 0 && place < of && (i === 0 || place > picked[i - 1]))).toBe(true)
        times.set(picked.join(), (times.get(picked.join()) ?? 0) + 1)
      }

      expect(times.size).toBe(choose(of, shown))
      expect(new Set(times.values()).size).toBe(1)
    }
  })
})
