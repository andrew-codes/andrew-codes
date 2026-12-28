import { renderToStaticMarkup } from "react-dom/server"
import { createRoutesStub } from "react-router"
import { describe, expect, it } from "vitest"
import RecommendationsRoute from "../recommendations"

// The two names that swap places with the order, as the page lists them.
const listedOrder = (html: string) => Array.from(html.matchAll(/<h3[^>]*>([^<]+)<\/h3>/g), ([, name]) => name).filter((name) => name === "Keith Gargano" || name === "Denise Architetto")

describe("recommendations route", () => {
  it("renders without throwing", () => {
    const Stub = createRoutesStub([{ path: "/recommendations", Component: RecommendationsRoute }])

    const html = renderToStaticMarkup(<Stub initialEntries={["/recommendations"]} />)

    expect(html).toContain("Recommendations")
  })

  // Intent: opening /recommendations?priority=featured must not make React
  // rebuild the page. The site is prerendered without a query, so the first
  // render has to ignore it; recommendations.cy.ts owns the order visitors get.
  it("renders the prerendered order first, whatever the priority query param says", () => {
    const Stub = createRoutesStub([{ path: "/recommendations", Component: RecommendationsRoute }])

    const html = renderToStaticMarkup(<Stub initialEntries={["/recommendations?priority=featured"]} />)

    expect(listedOrder(html)).toEqual(["Keith Gargano", "Denise Architetto"])
  })

  it("does not prioritize featured recommendations when the priority query param is absent", () => {
    const Stub = createRoutesStub([{ path: "/recommendations", Component: RecommendationsRoute }])

    const html = renderToStaticMarkup(<Stub initialEntries={["/recommendations"]} />)

    expect(listedOrder(html)).toEqual(["Keith Gargano", "Denise Architetto"])
  })
})
