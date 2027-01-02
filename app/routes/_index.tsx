import Button from "@mui/joy/Button"
import Divider from "@mui/joy/Divider"
import Stack from "@mui/joy/Stack"
import Typography from "@mui/joy/Typography"
import { visuallyHidden } from "@mui/utils"
import type { LoaderFunctionArgs, MetaFunction } from "react-router"
import { Link as RemixLink, useLoaderData } from "react-router"
import CallToAction from "../components/CallToAction"
import FeaturedPosts from "../components/FeaturedPosts"
import PageHeader from "../components/PageHeader"
import PostCard from "../components/PostCard"
import RecommendationCard from "../components/RecommendationCard"
import { Section, SectionHeader } from "../components/Section"
import { featuredRecommendations } from "../data/recommendations"
import { buildPersonJsonLd } from "../libs/agent/resume"
import { getSiteGraph } from "../libs/agent/site-graph.server"
import { markdownPaths } from "../libs/agent/markdown-paths"
import { getMdxListItems } from "../libs/mdx.server"
import { buildMeta } from "../libs/meta"
import homePosts from "../libs/posts/homePosts"
import { buildProfilePageJsonLd } from "../libs/agent/structured-data"

const loader = async ({ request }: LoaderFunctionArgs) => {
  const graph = await getSiteGraph()
  // In the site graph's order, which home's markdown version lists, so that both make the same cut also where dates tie.
  const items = new Map((await getMdxListItems({ request })).map((item) => [item.slug, item]))
  const posts = graph.posts.flatMap(({ slug }) => items.get(slug) ?? [])

  // Built here, on the server, because the Person is enriched from the resume
  // and the site graph is server-only. It reaches `meta` through loader data.
  const profilePage = buildProfilePageJsonLd(buildPersonJsonLd(graph))

  const { latest, featured } = homePosts(posts, (post) => post.frontmatter.featured === true)

  return { posts: latest, featured, profilePage }
}

const meta: MetaFunction<typeof loader> = ({ data }) =>
  buildMeta({
    title: "Andrew Smith | Home",
    description: "Professional profile of Andrew Smith. View my resume, recommendations, and featured posts.",
    path: "/",
    markdownPath: markdownPaths.home,
    jsonLd: data ? [data.profilePage] : [],
  })

const HomeRoute = () => {
  const { posts, featured } = useLoaderData<typeof loader>()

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
          I create robust, scalable applications and drive engineering teams.
        </Typography>
        <CallToAction />
      </PageHeader>
      <Stack component="main" direction="column" spacing={4}>
        <Section cards>
          <SectionHeader title="Recommendations" fitScreen>
            <Button
              variant="plain"
              component={RemixLink}
              to="/recommendations"
              size="sm"
              sx={{
                height: "1rem",
              }}
            >
              View All
            </Button>
          </SectionHeader>
          <Stack direction="column" spacing={2}>
            {featuredRecommendations.map((recommendation) => (
              <RecommendationCard key={recommendation.id} recommendation={recommendation} />
            ))}
          </Stack>
        </Section>
        <Divider />
        <Section cards>
          <SectionHeader title="Latest Posts">
            <Button
              variant="plain"
              component={RemixLink}
              to="/posts"
              size="sm"
              sx={{
                height: "1rem",
              }}
            >
              View All <span style={visuallyHidden}>posts</span>
            </Button>
          </SectionHeader>
          <Stack direction="row" flexWrap="wrap" gap={2} justifyContent="space-between">
            {posts.map((post) => (
              <PostCard key={post.slug} post={post} />
            ))}
          </Stack>
        </Section>
        {featured.length > 0 && (
          <>
            <Divider />
            <Section cards>
              <SectionHeader title="Featured Posts" />
              <FeaturedPosts posts={featured} />
            </Section>
          </>
        )}
      </Stack>
    </Stack>
  )
}

export default HomeRoute
export { loader, meta }
