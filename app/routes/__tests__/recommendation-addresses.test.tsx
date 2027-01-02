import { renderToStaticMarkup } from "react-dom/server"
import { createRoutesStub } from "react-router"
import { describe, expect, it } from "vitest"
import { featuredRecommendations, recommendations } from "../../data/recommendations"
import { buildRecommendationsDocument } from "../../libs/agent/recommendations-document"
import { buildReviewJsonLd } from "../../libs/agent/structured-data"
import { groupsFor } from "../../libs/palette/model"
import HomeRoute from "../_index"
import RecommendationsRoute, { meta } from "../recommendations"

const Stub = createRoutesStub([{ path: "/recommendations", Component: RecommendationsRoute }])
const html = renderToStaticMarkup(<Stub initialEntries={["/recommendations"]} />)
// Each card of the page by its anchor, with the name that card shows.
const cards = new Map(Array.from(html.matchAll(/<div[^>]* id="([^"]+)"[^>]*data-recommendation[\s\S]*?<h3[^>]*>([^<]+)<\/h3>/g), ([, id, name]) => [id, name]))

// What the menu lists in its search of everyone, or in one person's details.
const people = recommendations.map(({ id, author, paragraphs }) => ({ id, name: author.name, title: author.title, company: author.company.name, paragraphs }))
const file = { posts: [], topics: [], resume: [], privacy: "", recommendations: people }
const menuRows = (scope: string) => groupsFor({ scope }, "", { file, touch: false, shortcutName: "Ctrl K", page: "recommendations" }).flatMap((group) => group.rows)

// The links that the home page's cards are, each with the name it gives its card.
const Home = createRoutesStub([{ id: "home", path: "/", Component: HomeRoute }])
const home = renderToStaticMarkup(<Home hydrationData={{ loaderData: { home: { posts: [], featured: [], profilePage: {} } } }} />)
const homeLinks = Array.from(home.matchAll(/<a [^>]*data-card-link[^>]*href="([^"]+)"[^>]*><span[^>]*>([^<]+?)(?:<!-- -->)?’s recommendation<\/span>/g), ([, href, name]) => ({ name, href }))

describe("a recommendation's published addresses", () => {
  // Rule: every address the site publishes for a recommendation leads to that
  // person's card. Checked for every recommendation.
  it("each name the anchor of that person's card", () => {
    const published = buildRecommendationsDocument(recommendations).data.recommendations
    const reviews = buildReviewJsonLd(recommendations)["@graph"]
    const results = new Map(menuRows("recommendations").map((row) => [row.title, row.href!]))
    expect(cards.size).toBe(recommendations.length)

    recommendations.forEach(({ id, author }, index) => {
      for (const address of [published[index].url, reviews[index]["@id"], results.get(author.name)!, `/recommendations?open=${id}#${id}`]) {
        const { pathname, hash } = new URL(address, "https://andrew.codes")
        expect(pathname, address).toBe("/recommendations")
        expect(cards.get(hash.slice(1)), address).toBe(author.name)
      }
    })
  })

  // Rule: the link that Menu copies for a person is the page's canonical address
  // with that person's anchor, and reaches the card that the published address
  // reaches. Checked for every recommendation.
  it("reach the same card as the canonical link that Menu copies", () => {
    const published = buildRecommendationsDocument(recommendations).data.recommendations
    const canonical = meta({} as never)!.flatMap((tag) => ("rel" in tag && tag.rel === "canonical" ? [tag.href] : []))
    expect(canonical).toEqual(["https://andrew.codes/recommendations/"])

    recommendations.forEach(({ id, author }, index) => {
      const copied = menuRows(`recommendation:${id}`).flatMap((row) => row.copy ?? [])
      const { hash } = new URL(published[index].url)
      expect(copied, author.name).toEqual([`${canonical[0]}${hash}`])
      expect(cards.get(hash.slice(1)), copied[0]).toBe(author.name)
    })
  })

  it("are what each home card links to", () => {
    expect(homeLinks.length).toBe(featuredRecommendations.length)

    homeLinks.forEach(({ name, href }, index) => {
      expect(name).toBe(featuredRecommendations[index].author.name)
      expect(cards.get(new URL(href, "https://andrew.codes").hash.slice(1)), href).toBe(name)
      expect(href.split("#")[0]).toBe("/recommendations")
    })
  })
})
