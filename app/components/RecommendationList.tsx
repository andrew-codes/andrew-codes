import Box from "@mui/joy/Box"
import { Component, FC, useEffect, useLayoutEffect, useRef } from "react"
import { useLocation } from "react-router"
import type { Recommendation } from "../data/recommendations"
import { placeColumns, watchColumns, type Watched } from "../libs/recommendations/columns"
import focusRecommendation from "../libs/recommendations/focus"
import useHydrated from "../libs/use-hydrated"
import RecommendationCard from "./RecommendationCard"

// Places the cards as soon as the browser has parsed them, before it paints them.
const placeBeforeScriptsLoad = `(${watchColumns})(document.currentScript.previousElementSibling,${placeColumns})`
// For a featured-order address that names a card, the browser's own scroll
// restoration runs after load, over a reader who has scrolled meanwhile, and by
// a card that the order is about to move. <ScrollRestoration> restores from its
// own record, so the browser's is turned off only when that record has the place.
const restoreOnce = `if(new URLSearchParams(location.search).get("priority")==="featured"&&document.getElementById(location.hash.slice(1))?.hasAttribute("data-recommendation"))try{if(typeof JSON.parse(sessionStorage.getItem("react-router-scroll-positions"))[history.state.key]==="number")history.scrollRestoration="manual"}catch{}`

// Two columns from a 768px window, a scrollbar's width included, unless large
// text leaves the list too few rem. The grid and the placed cards end together.
const inTwoColumns = (media: "" | "screen and ", styles: object) => ({ [`@media ${media}(min-width: 768px)`]: { "@container (min-width: 43rem)": styles } })

// `nth-of-type`, because the prerendered page holds style tags between the cards.
const oddLast = "& > div:last-of-type:nth-of-type(odd)"

// Only a class is told of a new order before the DOM has it. Moving the cards
// can scroll the page, so the reader's place is read before that.
class BeforeNewOrder extends Component<{ order: string; read: () => void }> {
  getSnapshotBeforeUpdate(previous: { order: string }) {
    if (previous.order !== this.props.order) this.props.read()
    return null
  }
  componentDidUpdate() {}
  render() {
    return null
  }
}

const RecommendationList: FC<{
  recommendations: readonly Recommendation[]
  // Each card then opens itself on this page.
  linksTo?: string
}> = ({ recommendations, linksTo }) => {
  const list = useRef<HTMLDivElement & Watched>(null)
  const hydrated = useHydrated()
  const { hash, key, state } = useLocation()
  const order = recommendations.map(({ id }) => id).join()

  // Run again on a new order, such as ?priority=featured, which moves the card that the address names.
  useLayoutEffect(() => watchColumns(list.current!, placeColumns), [order])

  // A press on a home card asks for the focus on the page that it opens.
  useEffect(() => {
    if (!linksTo && state?.focusName) focusRecommendation(hash)
  }, [key, hash, linksTo, state])

  return (
    // The list counts its columns by this box's width, in rem, so that large text gets one.
    <Box sx={{ containerType: "inline-size" }}>
      <BeforeNewOrder order={order} read={() => list.current?.stopColumns?.(true)} />
      <Box
        ref={list}
        // The first script places the cards before React reads them.
        suppressHydrationWarning
        sx={{
          display: "grid",
          gap: 2,
          alignItems: "start",
          // Never three columns.
          "--columns": "1",
          gridTemplateColumns: "minmax(0, 1fr)",
          ...inTwoColumns("", { "--columns": "2", gridTemplateColumns: "repeat(2, minmax(0, 1fr))" }),
          [oddLast]: { gridColumn: "1 / -1" },
          // Print has no script to follow its page size, so it keeps the grid's rows.
          ...inTwoColumns("screen and ", {
            "&[data-placed]": { display: "block", position: "relative", height: "var(--height)" },
            "&[data-placed] > div": { position: "absolute", top: "var(--top)", left: 0, width: "calc(50% - 8px)" },
            "&[data-placed] > div:nth-of-type(even)": { left: "auto", right: 0 },
            "&[data-placed] > div:last-of-type:nth-of-type(odd)": { width: "100%" },
          }),
        }}
      >
        {recommendations.map((recommendation) => (
          <RecommendationCard key={recommendation.id} recommendation={recommendation} linked={hydrated && hash === `#${recommendation.id}`} href={linksTo && `${linksTo}#${recommendation.id}`} />
        ))}
      </Box>
      {!hydrated && <script dangerouslySetInnerHTML={{ __html: linksTo ? placeBeforeScriptsLoad : `${placeBeforeScriptsLoad};${restoreOnce}` }} />}
    </Box>
  )
}

export default RecommendationList
