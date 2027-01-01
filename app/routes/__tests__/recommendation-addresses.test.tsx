import { renderToStaticMarkup } from "react-dom/server"
import { createRoutesStub } from "react-router"
import { describe, expect, it } from "vitest"
import RecommendationList from "../../components/RecommendationList"
import { featuredRecommendations, recommendations } from "../../data/recommendations"
import { buildRecommendationsDocument } from "../../libs/agent/recommendations-document"
import { buildReviewJsonLd } from "../../libs/agent/structured-data"
import { groupsFor } from "../../libs/palette/model"
import RecommendationsRoute from "../recommendations"

const Stub = createRoutesStub([{ path: "/recommendations", Component: RecommendationsRoute }])
const html = renderToStaticMarkup(<Stub initialEntries={["/recommendations"]} />)
// Each card of the page by its anchor, with the name that card shows.
const cards = new Map(Array.from(html.matchAll(/<div[^>]* id="([^"]+)"[^>]*data-recommendation[\s\S]*?<h3[^>]*>([^<]+)<\/h3>/g), ([, id, name]) => [id, name]))

// The address that the menu's search gives a person.
const menuAddress = (index: number) => {
  const { id, author, paragraphs } = recommendations[index]
  const file = { posts: [], topics: [], resume: [], privacy: "", recommendations: [{ id, name: author.name, title: author.title, company: author.company.name, paragraphs }] }
  const groups = groupsFor({ scope: "recommendations" }, "", { file, touch: false, shortcutName: "Ctrl K", siteUrl: "https://andrew.codes", page: "recommendations" })
  return groups.flatMap((group) => group.rows)[0].href!
}

// The links that the home page's cards are, each with the name it gives its card.
const HomeList = () => <RecommendationList recommendations={featuredRecommendations} linksTo="/recommendations" />
const Home = createRoutesStub([{ path: "/", Component: HomeList }])
const homeLinks = Array.from(renderToStaticMarkup(<Home />).matchAll(/<a [^>]*data-card-link[^>]*href="([^"]+)"[^>]*><span[^>]*>([^<]+?)(?:<!-- -->)?’s recommendation<\/span>/g), ([, href, name]) => ({ name, href }))

describe("a recommendation's published addresses", () => {
  // Rule: every address the site publishes for a recommendation leads to that
  // person's card. Checked for every recommendation.
  it("each name the anchor of that person's card", () => {
    const published = buildRecommendationsDocument(recommendations).data.recommendations
    const reviews = buildReviewJsonLd(recommendations)["@graph"]
    expect(cards.size).toBe(recommendations.length)

    recommendations.forEach(({ id, author }, index) => {
      for (const address of [published[index].url, reviews[index]["@id"], menuAddress(index), `/recommendations?open=${id}#${id}`]) {
        const { pathname, hash } = new URL(address, "https://andrew.codes")
        expect(pathname, address).toBe("/recommendations")
        expect(cards.get(hash.slice(1)), address).toBe(author.name)
      }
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
