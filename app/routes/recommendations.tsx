import Stack from "@mui/joy/Stack"
import Typography from "@mui/joy/Typography"
import { useSyncExternalStore } from "react"
import { MetaFunction, useLocation } from "react-router"
import CallToAction from "../components/CallToAction"
import PageHeader from "../components/PageHeader"
import RecommendationCard from "../components/RecommendationCard"
import { Section, SectionHeader } from "../components/Section"
import { featuredRecommendations, otherRecommendations, recommendations } from "../data/recommendations"
import { markdownPaths } from "../libs/agent/markdown-paths"
import { buildReviewJsonLd } from "../libs/agent/structured-data"
import { buildMeta } from "../libs/meta"

const meta: MetaFunction = () => [
  ...buildMeta({
    title: "Andrew Smith | Recommendations",
    description: "Recommendations from my peers, managers, and leaders in the industry.",
    path: "/recommendations",
    markdownPath: markdownPaths.recommendations,
  }),
  { "script:ld+json": buildReviewJsonLd(recommendations) },
]

const subscribeToNothing = () => () => {}
// False in the prerendered page and while the browser hydrates it, then true.
const useHydrated = () =>
  useSyncExternalStore(
    subscribeToNothing,
    () => true,
    () => false,
  )

const RecommendationsRoute = () => {
  const location = useLocation()
  // The page is prerendered once, without a query. Applying the query before
  // hydration ends would not match that HTML, and React would throw error #418
  // and rebuild the whole page.
  const hydrated = useHydrated()
  const query = new URLSearchParams(location.search)
  const prioritizeFeatured = hydrated && query.get("priority") === "featured"

  const displayed = prioritizeFeatured ? [...featuredRecommendations, ...otherRecommendations] : [...otherRecommendations, ...featuredRecommendations]

  return (
    <Stack direction="column" spacing={4}>
      <PageHeader>
        <Typography
          level="body-md"
          sx={(theme) => ({
            [theme.breakpoints.up("sm")]: {
              fontSize: "1.5rem",
            },
          })}
        >
          Here’s what my peers, managers, and leaders have to say about me.
        </Typography>
        <CallToAction />
      </PageHeader>
      <Stack component="main" direction="column" spacing={4}>
        <Section cards>
          <SectionHeader title="Recommendations" fitScreen />
          <Stack direction="column" spacing={2}>
            {displayed.map((recommendation) => (
              // A search result's address asks for the whole text. A plain #id link only goes to the card.
              <RecommendationCard key={recommendation.id} recommendation={recommendation} openKey={hydrated && query.get("open") === recommendation.id ? location.key : undefined} />
            ))}
          </Stack>
        </Section>
      </Stack>
    </Stack>
  )
}

export default RecommendationsRoute
export { meta }
