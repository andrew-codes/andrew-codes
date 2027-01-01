import Button from "@mui/joy/Button"
import Card from "@mui/joy/Card"
import CardContent from "@mui/joy/CardContent"
import Divider from "@mui/joy/Divider"
import Link from "@mui/joy/Link"
import Stack from "@mui/joy/Stack"
import Typography from "@mui/joy/Typography"
import { visuallyHidden } from "@mui/utils"
import { Link as RemixLink } from "react-router"
import { FC } from "react"
import { MdxListItem } from "types"
import { cardWithDepth, keyboardInside, mouse } from "../theme"
import { tryFormatDate } from "../libs/utils"

// Only post cards move up, because they open something. The title link's press area keeps reaching down to where the card was, so a mouse on the bottom edge does not drop the card and raise it again.
const lift = { transform: "translateY(-3px)" }
const motion = "@media screen and (prefers-reduced-motion: no-preference)"

// `fill` is for a layout that sizes the card itself. Without it, the card takes its share of a wrapping row.
const PostCard: FC<{ post: MdxListItem; fill?: boolean; hidden?: boolean }> = ({ post, fill = false, hidden }) => {
  return (
    <Card
      key={post.slug}
      className={cardWithDepth}
      hidden={hidden}
      sx={(theme) => ({
        display: "flex",
        flexDirection: "column",
        "&[hidden]": { display: "none" },
        [motion]: {
          [mouse]: { "&:hover": { ...lift, "& a::after": { bottom: "-3px" } } },
          [keyboardInside]: lift,
        },
        ...(!fill && {
          maxWidth: `calc(33% - ${theme.spacing(2)})`,
          [theme.breakpoints.down("md")]: {
            maxWidth: `calc(50% - ${theme.spacing(2)})`,
          },
          [theme.breakpoints.down("sm")]: {
            maxWidth: `100%`,
          },
        }),
      })}
    >
      <CardContent sx={{ flex: 1 }}>
        {/* With enlarged text the two can be wider than the card. The date then takes its own line instead of running past the edge. */}
        <Stack direction="row" flexWrap="wrap" columnGap={2} justifyContent="space-between">
          <Typography level="body-xs" sx={{ textTransform: "uppercase", letterSpacing: "0.05em" }}>
            {post.frontmatter.category}
          </Typography>
          {post.frontmatter.date && (
            <Typography level="body-xs">
              <time>{tryFormatDate(post.frontmatter.date)}</time>
            </Typography>
          )}
        </Stack>
        {/* Covers the whole card, so a press anywhere on it opens the post. */}
        <Link
          component={RemixLink}
          to={`/posts/${post.slug}`}
          underline="none"
          sx={{ mt: 1, display: "block", position: "static", "&::after": { content: '""', position: "absolute", inset: 0 } }}
        >
          <Typography level="h3" fontSize="lg">
            {post.frontmatter.title}
          </Typography>
        </Link>
        <Typography level="body-md">{post.frontmatter.description}</Typography>
      </CardContent>
      <Divider />
      <Stack
        direction="row"
        justifyContent="space-between"
        alignItems="center"
        sx={{
          mx: "calc(-1 * var(--Card-padding))",
          my: "calc(-1 * var(--Card-padding))",
          px: "var(--Card-padding)",
          py: "var(--Card-padding)",
        }}
      >
        {post.readTime && (
          <Typography level="body-xs">
            {post.readTime.text}
          </Typography>
        )}
        <Button component={RemixLink} to={`/posts/${post.slug}`} variant="plain" color="primary" size="sm" sx={{ ml: "auto", position: "relative", zIndex: 1, "&:hover": { backgroundColor: "rgba(201, 122, 88, 0.12)" } }}>
          {/* Text and not an aria-label, because Lighthouse judges a link by its text alone. */}
          Read more <span style={visuallyHidden}>about {post.frontmatter.title}</span>
        </Button>
      </Stack>
    </Card>
  )
}

export default PostCard
