import CssBaseline from "@mui/joy/CssBaseline"
import GlobalStyles from "@mui/joy/GlobalStyles"
import { useTheme } from "@mui/joy/styles"
import type { PropsWithChildren } from "react"
import { STICKY_HEADER_HEIGHT } from "./StickyHeader"
import { cardWithDepth } from "../theme"

const Baseline = ({ children }: PropsWithChildren) => {
  const theme = useTheme()
  return (
    <>
      <CssBaseline />
      <GlobalStyles
        styles={{
          "*": {
            textSizeAdjust: "100%",
          },
          // The browser's own focus ring, on a table or code that scrolls, reaches 2px in Chrome. In Firefox it reaches 3px, but Firefox scrolls to the middle of the window.
          // The site's ring brings its own margin, in theme.ts.
          ":focus-visible": {
            scrollMargin: "2px",
          },
          body: {
            margin: "0 auto",
            "@media print": {
              backgroundColor: "transparent !important",
              padding: "0 !important",
            },
          },
          // Every color scheme of the site is light text on dark surfaces. On paper all text takes the body's black instead, and no surface is filled, because not every browser prints backgrounds.
          // A text that keeps a color of its own on paper sets it with !important, and what it holds follows.
          "@media print": {
            // In the dark scheme the browser fills the margins of the paper with black.
            html: {
              colorScheme: "light !important",
            },
            body: {
              color: "#000 !important",
            },
            "body *, body *::marker": {
              color: "inherit !important",
            },
            // A dividing line and the marks of a search are drawn with a background.
            "body :not(hr, mark)": {
              backgroundColor: "transparent !important",
            },
          },
          // A new page's heading takes the focus after a choice in the palette, to be announced and not to be ringed.
          "[data-quiet-focus]:focus": {
            outline: "none",
          },
          "strong, b": {
            color: "#ffffff",
          },
          ".MuiCard-root": {
            border: "none !important",
          },
          // Forced colors drop a card's shadow. Written here and not in the theme, where a class would be added to the selector: with no specificity, any other outline on a card wins over this one.
          "@media (forced-colors: active)": {
            [`:where(.${cardWithDepth})`]: { outline: "1px solid CanvasText" },
          },
          html: {
            // A link to a spot on a page, or the focus moving up, stops below the sticky header.
            scrollPaddingTop: STICKY_HEADER_HEIGHT,
            "@media print": {
              scrollPaddingTop: 0,
              background: "#fff",
              padding: "0 !important",
              "@page": {
                size: "8.5in 11in",
                margin: "0.25in",
              },
            },
            scrollbarWidth: "thin",
            scrollbarColor: `${theme.palette.text.tertiary} transparent`,
            "&::-webkit-scrollbar": {
              width: theme.spacing(0.5),
            },
            "&::-webkit-scrollbar-thumb": {
              backgroundColor: theme.palette.text.tertiary,
              borderRadius: "3px",
            },
            "&::--webkit-scrollbar-track": {
              background: "transparent",
            },
          },
        }}
      />
      {children}
    </>
  )
}

export default Baseline
