import Box from "@mui/joy/Box"
import Link from "@mui/joy/Link"
import Stack from "@mui/joy/Stack"
import Typography from "@mui/joy/Typography"
import type { FC } from "react"
import { Link as RemixLink } from "react-router"
import type { MdxListItem } from "../types"
import PostCard from "./PostCard"

const NextReads: FC<{ posts: MdxListItem[] }> = ({ posts }) => {
  if (posts.length === 0) return null

  return (
    <Box component="section" aria-labelledby="read-next" sx={{ width: "min(760px, 100%)", margin: "48px auto 0", "@media print": { display: "none" } }}>
      {/* Wraps the link below the heading where enlarged text leaves no room beside it. */}
      <Stack direction="row" flexWrap="wrap" justifyContent="space-between" alignItems="baseline" columnGap={2} sx={{ mb: 2 }}>
        <Typography id="read-next" level="h2" fontSize="xl2">
          Read next
        </Typography>
        <Link component={RemixLink} to="/posts" level="body-md">
          All posts
        </Link>
      </Stack>
      <Box sx={(theme) => ({ display: "grid", gap: 2, gridTemplateColumns: "minmax(0, 1fr)", ...(posts.length > 1 && { [theme.breakpoints.up("sm")]: { gridTemplateColumns: "repeat(2, minmax(0, 1fr))" } }) })}>
        {posts.map((post) => (
          <PostCard key={post.slug} post={post} fill />
        ))}
      </Box>
    </Box>
  )
}

export default NextReads
