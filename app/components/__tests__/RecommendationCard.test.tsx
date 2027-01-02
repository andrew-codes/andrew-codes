import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"
import { recommendations } from "../../data/recommendations"
import RecommendationCard from "../RecommendationCard"

describe("RecommendationCard", () => {
  it("renders the author, employer, every paragraph and anchor id from the data", () => {
    const [denise] = recommendations
    const html = renderToStaticMarkup(<RecommendationCard recommendation={denise} />)

    expect(html).toContain('id="denise-architetto"')
    expect(html).toContain("Denise Architetto")
    expect(html).toContain("Principal Group Engineering Manager (Director)")
    expect(html).toContain("Microsoft")
    expect(html).toContain('src="/images/denise.jpeg"')
    // Each paragraph in full, escaped as the page escapes it.
    denise.paragraphs.forEach((paragraph) => expect(html).toContain(`>${renderToStaticMarkup(<>{paragraph}</>)}</p>`))
  })
})
