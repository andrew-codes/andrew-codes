import { existsSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"
import { companies } from "../companies"
import { resume } from "../resume"
import { featuredRecommendations, otherRecommendations, recommendations } from "../recommendations"

describe("recommendations", () => {
  it("keeps the featured recommendations first, in their authored order", () => {
    expect(featuredRecommendations.map((r) => r.author.name)).toEqual(["Denise Architetto", "Rick Cabrera", "Darnell Brown"])
    expect(recommendations.slice(0, featuredRecommendations.length)).toEqual(featuredRecommendations)
    expect(otherRecommendations).toHaveLength(7)
    expect(recommendations).toHaveLength(10)
  })

  it("has unique kebab-case ids", () => {
    const ids = recommendations.map((r) => r.id)

    expect(new Set(ids).size).toBe(ids.length)
    for (const id of ids) expect(id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/)
  })

  it("joins recommendation companies to resume company slugs, except organisations without a full resume entry", () => {
    const resumeSlugs = new Set(resume.experience.map((e) => e.company.slug))
    // Calendly and Amazon Studios were never employers. The published resume
    // lists Matrix as one line under additional experience, which has no slug.
    const withoutEntry = new Set(["calendly", "amazon-studios", "matrix-professional-services"])

    for (const { author } of recommendations) {
      if (withoutEntry.has(author.company.slug)) continue
      expect(resumeSlugs.has(author.company.slug)).toBe(true)
    }
  })

  it("joins every author to a registered company", () => {
    for (const { author } of recommendations) {
      expect(companies).toContainEqual(author.company)
    }
  })

  it("has a photo on disk, a title, and at least one non-empty paragraph for every recommendation", () => {
    for (const { author, paragraphs } of recommendations) {
      expect(existsSync(join(__dirname, "../../public", author.image))).toBe(true)
      expect(author.title.trim()).not.toHaveLength(0)
      expect(paragraphs.length).toBeGreaterThan(0)
      for (const paragraph of paragraphs) expect(paragraph).toBe(paragraph.trim())
      for (const paragraph of paragraphs) expect(paragraph).not.toHaveLength(0)
    }
  })

  it("exposes only the approved public fields", () => {
    for (const recommendation of recommendations) {
      expect(Object.keys(recommendation).sort()).toEqual(["author", "featured", "id", "paragraphs"])
      expect(Object.keys(recommendation.author).filter((key) => key !== "linkedIn").sort()).toEqual(["company", "image", "name", "title"])
    }
  })

  // Asked for: a link must never lead to a stranger. These pairs were read from the author links in the recommendations on
  // Andrew's own LinkedIn profile. An author whose address is unknown has no line here.
  it("links each author to the LinkedIn profile that wrote the recommendation", () => {
    const addresses = Object.fromEntries(recommendations.flatMap(({ id, author }) => (author.linkedIn ? [[id, author.linkedIn]] : [])))

    expect(addresses).toEqual({
      "denise-architetto": "https://www.linkedin.com/in/denise-architetto-8254952",
      "rick-cabrera": "https://www.linkedin.com/in/richardcabrera",
      "darnell-brown": "https://www.linkedin.com/in/darnell-brown-51825916",
      "keith-gargano": "https://www.linkedin.com/in/keith-gargano",
      "walker-smith": "https://www.linkedin.com/in/walkerrandolphsmith",
      "jamel-jenkins": "https://www.linkedin.com/in/jamel-jenkins-537a7536",
      "micah-prescott": "https://www.linkedin.com/in/micah-prescott",
      "arun-arivarasan": "https://www.linkedin.com/in/arunarivarasan",
      "maxine-quan": "https://www.linkedin.com/in/maxineq",
      "russell-thatcher": "https://www.linkedin.com/in/russell-thatcher-a7b87aa",
    })
  })

  it("contains no email, phone number, or mailto/tel values", () => {
    const serialized = JSON.stringify(recommendations)

    expect(serialized).not.toMatch(/[^\s@"]+@[^\s@"]+\.[a-z]{2,}/i)
    expect(serialized).not.toMatch(/mailto:|tel:/i)
    expect(serialized).not.toMatch(/\+?\d[\d\s().-]{8,}\d/)
  })
})
