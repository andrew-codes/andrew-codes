import Box from "@mui/joy/Box"
import { FC, useEffect, useLayoutEffect, useRef } from "react"
import { useLocation } from "react-router"
import type { Recommendation } from "../data/recommendations"
import { placeColumns, watchColumns } from "../libs/recommendations/columns"
import focusRecommendation from "../libs/recommendations/focus"
import useHydrated from "../libs/use-hydrated"
import RecommendationCard from "./RecommendationCard"

// Places the cards as soon as the browser has parsed them, before it paints them.
const placeBeforeScriptsLoad = `(${watchColumns})(document.currentScript.previousElementSibling,${placeColumns})`

// `nth-of-type`, because the prerendered page holds style tags between the cards.
const oddLast = "& > div:last-of-type:nth-of-type(odd)"

const RecommendationList: FC<{
  recommendations: readonly Recommendation[]
  // Each card then opens itself on this page.
  linksTo?: string
}> = ({ recommendations, linksTo }) => {
  const list = useRef<HTMLDivElement>(null)
  const hydrated = useHydrated()
  const { hash, key, state } = useLocation()
  const order = recommendations.map(({ id }) => id).join()

  const placedOrder = useRef(order)

  useLayoutEffect(() => {
    const stop = watchColumns(list.current!, placeColumns)
    // ?priority=featured reorders the cards after the browser went to the one that the address names.
    if (placedOrder.current !== order && hash) document.getElementById(hash.slice(1))?.scrollIntoView({ behavior: "instant" })
    placedOrder.current = order
    return stop
  }, [order])

  // A press on a home card asks for the focus on the page that it opens.
  useEffect(() => {
    if (!linksTo && state?.focusName) focusRecommendation(hash)
  }, [key, hash, linksTo, state])

  return (
    // The list counts its columns by this box's width, in rem, so that large text gets one.
    <Box sx={{ containerType: "inline-size" }}>
      <Box
        ref={list}
        // The first script places the cards before React reads them.
        suppressHydrationWarning
        sx={{
          display: "grid",
          gap: 2,
          alignItems: "start",
          // Never three columns. Two columns of 22rem and the gap between them are 45rem.
          "--columns": "1",
          gridTemplateColumns: "minmax(0, 1fr)",
          "@container (min-width: 45rem)": { "--columns": "2", gridTemplateColumns: "repeat(2, minmax(0, 1fr))" },
          [oddLast]: { gridColumn: "1 / -1" },
          // Print has no script to follow its page size, so it keeps the grid's rows.
          "@media screen": {
            "&[data-placed]": { display: "block", position: "relative", height: "var(--height)" },
            "&[data-placed] > div": { position: "absolute", top: "var(--top)", left: 0, width: "calc(50% - 8px)" },
            "&[data-placed] > div:nth-of-type(even)": { left: "auto", right: 0 },
            "&[data-placed] > div:last-of-type:nth-of-type(odd)": { width: "100%" },
          },
        }}
      >
        {recommendations.map((recommendation) => (
          <RecommendationCard key={recommendation.id} recommendation={recommendation} linked={hydrated && hash === `#${recommendation.id}`} href={linksTo && `${linksTo}#${recommendation.id}`} />
        ))}
      </Box>
      {!hydrated && <script dangerouslySetInnerHTML={{ __html: placeBeforeScriptsLoad }} />}
    </Box>
  )
}

export default RecommendationList
