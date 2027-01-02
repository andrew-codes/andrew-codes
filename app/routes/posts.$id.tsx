import styled from "@emotion/styled"
import Box from "@mui/joy/Box"
import Card from "@mui/joy/Card"
import Divider from "@mui/joy/Divider"
import Stack from "@mui/joy/Stack"
import Typography from "@mui/joy/Typography"
import type { LoaderFunctionArgs, MetaFunction } from "react-router"
import { useLoaderData, useRouteLoaderData } from "react-router"
import { getMDXComponent } from "mdx-bundler/client"
import { useMemo } from "react"
import getCodePostAssetComponent, { CodePostAsset } from "../components/CodePostAsset"
import { Blockquote, CollapsibleSection, H2, H3, H4, Image, Link, OrderedList, Paragraph, Table, UnorderedList } from "../components/Post"
import NextReads from "../components/NextReads"
import PostHeader from "../components/PostHeader"
import { markdownPaths } from "../libs/agent/markdown-paths"
import { getSiteGraph } from "../libs/agent/site-graph.server"
import { getMdxPage } from "../libs/mdx.server"
import { getPostPicture } from "../libs/post-picture/picture.server"
import { buildMeta } from "../libs/meta"
import { buildBlogPostingJsonLd } from "../libs/agent/structured-data"
import { toIsoDate } from "../libs/utils"
import type { loader as postsLoader } from "./posts"

const DEFAULT_POST_DESCRIPTION = "An article by Andrew Smith on technology and software engineering."

const loader = async ({ params, request }: LoaderFunctionArgs) => {
  const { id } = params
  if (!id) {
    throw new Error("Missing id")
  }

  const [post, graph] = await Promise.all([getMdxPage(id, { request }), getSiteGraph()])

  const { picture } = await getPostPicture(id, post.frontmatter)

  // Slugs only: the parent route (posts.tsx) already loads every post's card.
  return { ...post, picture, nextReads: graph.posts.find((candidate) => candidate.slug === id)?.nextReads ?? [] }
}

const meta: MetaFunction<typeof loader> = ({ data, params }) => {
  const frontmatter = data?.frontmatter
  const title = `Andrew Smith | ${frontmatter?.title || "Post"}`
  const slug = data?.slug ?? params.id ?? ""
  const description = frontmatter?.description || DEFAULT_POST_DESCRIPTION
  const publishedTime = toIsoDate(frontmatter?.date)

  return buildMeta({
    title,
    description,
    path: `/posts/${encodeURIComponent(slug)}`,
    markdownPath: markdownPaths.post(encodeURIComponent(slug)),
    type: "article",
    picture: data?.picture,
    article: {
      publishedTime,
      tags: frontmatter?.tags,
      section: frontmatter?.category,
    },
    jsonLd: data && frontmatter
      ? [
          buildBlogPostingJsonLd({
            slug,
            title: frontmatter.title || "Post",
            description,
            image: data.picture.path,
            date: publishedTime,
            category: frontmatter.category,
            tags: frontmatter.tags,
          }),
        ]
      : [],
  })
}

const PostRoute = () => {
  const { code, frontmatter, codeAssets, readTime, nextReads } = useLoaderData<typeof loader>()
  const { posts } = useRouteLoaderData<typeof postsLoader>("routes/posts")!
  const nextPosts = nextReads.flatMap((slug) => posts.filter((post) => post.slug === slug))
  // Intentional: mdx-bundler's documented pattern for rendering compiled MDX
  // is to build the component from the bundled `code` string via useMemo, so
  // identity only changes when the post's compiled code changes.
  const Component = useMemo(() => getMDXComponent(code, { styled: styled }), [code])
  const PostCodeAsset = useMemo(() => getCodePostAssetComponent(codeAssets), [codeAssets])

  return (
    <Box sx={{ width: "100%" }}>
      <Divider sx={{ mb: 2 }} />
      <Card
        component="article"
        variant="plain"
        sx={{
          background: "none",
          width: "min(760px, 100%)",
          margin: "0 auto",
          padding: 0,
          // Breaks a file name or a command that is wider than a whole line. Tables keep their width and scroll, because break-word does not make their columns narrower.
          overflowWrap: "break-word",
        }}
      >
        <Stack direction="column" spacing={{ xs: 2.5, sm: 3 }}>
          <PostHeader title={frontmatter.title} date={frontmatter.date} readTime={readTime?.text} tags={frontmatter.tags} />
          {/* The section after the article sets the whole gap below the last line, so that line brings no margin of its own. A linked picture's margin is one level down, and reaches through the link. */}
          <Box sx={{ maxWidth: "760px", "& > *:first-child": { marginTop: 0 }, "& > *:last-child, & > a:last-child > *": { marginBottom: nextPosts.length > 0 ? 0 : undefined } }}>
            {/* eslint-disable-next-line react-hooks/static-components -- memoized on [code], see definition above */}
            <Component
              components={{
                CodePostAsset: PostCodeAsset,
                CollapsibleSection,
                a: Link,
                blockquote: Blockquote,
                h2: H2,
                h3: H3,
                img: Image,
                h4: H4,
                p: Paragraph,
                strong: (props: any) => (
                  <Typography
                    fontWeight={900}
                    sx={(theme) => ({
                      color: theme.palette.neutral.plainColor,
                    })}
                    {...props}
                  />
                ),
                ul: (props: any) => <UnorderedList root {...props} />,
                ol: (props: any) => <OrderedList root {...props} />,
                table: Table,
                pre: (props: any) => {
                  if (props.children.type === "code") {
                    return <CodePostAsset language={props.children.props.className} code={props.children.props.children} />
                  }

                  return <pre {...props} />
                },
              }}
            />
          </Box>
        </Stack>
      </Card>
      <NextReads posts={nextPosts} />
    </Box>
  )
}

export default PostRoute
export { loader, meta }
