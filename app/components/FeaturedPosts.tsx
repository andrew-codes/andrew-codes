import Stack from "@mui/joy/Stack"
import { FC, useState } from "react"
import type { MdxListItem } from "types"
import pickFeatured from "../libs/posts/pickFeatured"
import useHydrated from "../libs/use-hydrated"
import PostCard from "./PostCard"

declare global {
  interface Window {
    // The places of the featured posts picked for this page load.
    featuredPicks?: number[]
  }
}

const SHOWN = 3

// The built page holds every featured post. This runs while the page is read and picks before the cards are seen.
const pickBeforeDrawing = (of: number) =>
  `(()=>{const p=window.featuredPicks=(${pickFeatured.toString()})(${of},${SHOWN});const list=document.currentScript.previousElementSibling;[...list.children].forEach((card,i)=>{card.hidden=!p.includes(i)});list.dataset.picked=""})()`

// The same posts stay until the page is loaded again, so Back from a post leads to the posts that were there.
// The prerender takes the newest ones, which is what a visitor without scripts sees.
const picks = (of: number) => {
  if (typeof window === "undefined") return pickFeatured(of, SHOWN, () => 0)
  return (window.featuredPicks ??= pickFeatured(of, SHOWN))
}

const FeaturedPosts: FC<{ posts: readonly MdxListItem[] }> = ({ posts }) => {
  const hydrated = useHydrated()
  const [shown] = useState(() => picks(posts.length))

  return (
    <div>
      <Stack
        // The script below sets this before React takes over, so every render in a browser has to expect it.
        data-picked={typeof window === "undefined" ? undefined : ""}
        direction="row"
        flexWrap="wrap"
        gap={2}
        justifyContent="space-between"
        sx={{
          // A browser may draw the cards before it reaches the script below. Until the pick is made they stay unseen, so that none is swapped for another.
          "@media (scripting: enabled)": { "&:not([data-picked]) > *": { visibility: "hidden" } },
        }}
      >
        {posts.map((post, index) => (
          <PostCard key={post.slug} post={post} hidden={!shown.includes(index)} />
        ))}
      </Stack>
      {!hydrated && <script suppressHydrationWarning dangerouslySetInnerHTML={{ __html: pickBeforeDrawing(posts.length) }} />}
    </div>
  )
}

export default FeaturedPosts
