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
  const prioritizeFeatured = hydrated && new URLSearchParams(location.search).get("priority") === "featured"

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
      <Section>
        <SectionHeader title="Recommendations" fitScreen />
        <Stack direction="column" spacing={2}>
          {displayed.map((recommendation) => (
            // An address that names a recommendation, such as a search result, opens its whole text.
            <RecommendationCard key={recommendation.id} recommendation={recommendation} openKey={hydrated && location.hash === `#${recommendation.id}` ? location.key : undefined} />
          ))}
        </Stack>
      </Section>
    </Stack>
  )
}

export default RecommendationsRoute
export { meta }
