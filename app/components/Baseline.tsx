import CssBaseline from "@mui/joy/CssBaseline"
import GlobalStyles from "@mui/joy/GlobalStyles"
import { useTheme } from "@mui/joy/styles"
import type { PropsWithChildren } from "react"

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
          // Tab scrolls the page only until the focused element touches the edge of the window, and its focus ring reaches 5px further.
          // A scroll-padding on the page would make room too, but it also shortens every Page Down.
          ":focus-visible": {
            scrollMargin: theme.spacing(1),
          },
          body: {
            margin: "0 auto",
            "@media print": {
              backgroundColor: "transparent !important",
              padding: "0 !important",
            },
          },
          "strong, b": {
            color: "#ffffff",
          },
          ".MuiCard-root": {
            border: "none !important",
          },
          html: {
            "@media print": {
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
