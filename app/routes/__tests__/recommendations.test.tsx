import { renderToStaticMarkup } from "react-dom/server"
import { createRoutesStub } from "react-router"
import { describe, expect, it } from "vitest"
import RecommendationsRoute from "../recommendations"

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

    expect(html.indexOf("Keith Gargano")).toBeLessThan(html.indexOf("Denise Architetto"))
  })

  it("does not prioritize featured recommendations when the priority query param is absent", () => {
    const Stub = createRoutesStub([{ path: "/recommendations", Component: RecommendationsRoute }])

    const html = renderToStaticMarkup(<Stub initialEntries={["/recommendations"]} />)

    expect(html.indexOf("Keith Gargano")).toBeLessThan(html.indexOf("Denise Architetto"))
  })
})
