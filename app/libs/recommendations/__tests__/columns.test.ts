import { describe, expect, it } from "vitest"
import { placeColumns } from "../columns"

const GAP = 16
const MOST_CARDS = 8
// A short, a middling and a very long card, so that either column can be the longer one by a little or a lot.
const HEIGHTS = [90, 300, 1200]

// Every list of card heights, from no card up to MOST_CARDS.
const everyList = function* (list: number[] = []): Generator<number[]> {
  yield list
  if (list.length < MOST_CARDS) for (const height of HEIGHTS) yield* everyList([...list, height])
}

describe("placeColumns", () => {
  // Rule: cards alternate left and right in code order, each directly under the
  // one before on its side, an odd last card spans both, and no two overlap.
  it(`keeps the rule for every list of up to ${MOST_CARDS} cards of ${HEIGHTS.length} heights`, () => {
    let lists = 0
    for (const heights of everyList()) {
      lists++
      const { tops, height } = placeColumns(heights, GAP)
      const cards = heights.map((own, index) => {
        const wide = index === heights.length - 1 && heights.length % 2 === 1
        return { top: tops[index], bottom: tops[index] + own, sides: wide ? [0, 1] : [index % 2] }
      })

      const broken = cards.some((card, index) => {
        const above = cards.slice(0, index).filter((other) => other.sides.some((side) => card.sides.includes(side)))
        const under = above.length ? Math.max(...above.map((other) => other.bottom)) + GAP : 0
        return card.top !== under
      })
      // A list is reported only when it breaks the rule: an expectation for each would take far longer.
      if (broken || height !== Math.max(0, ...cards.map((card) => card.bottom))) expect.fail(`${heights} placed at ${tops}, ${height} tall`)
    }
    expect(lists).toBe((HEIGHTS.length ** (MOST_CARDS + 1) - 1) / (HEIGHTS.length - 1))
  })
})
