import ShareIcon from "@mui/icons-material/Share"
import Box from "@mui/joy/Box"
import Typography from "@mui/joy/Typography"
import type { FC } from "react"
import { toIsoDate, tryFormatDate } from "../libs/utils"
import { shareButtonProps } from "./palette/controller"
import * as paletteStyles from "./palette/styles"
import Tags from "./Tags"

// rem follows the text size, so a 320px or wider screen reaches this only with enlarged text.
const enlargedText = "@container (max-width: 16rem)"
// On a narrow screen the button is its icon alone, until enlarged text moves it under the title.
const iconOnly = "@media (max-width: 599.95px)"
const roomForTitle = "@container (min-width: 16.001rem)"
// On a wide screen the column holds 30rem until the text is enlarged by half or more.
const wideScreen = "@media (min-width: 600px)"
const enlargedOnWide = "@container (max-width: 30rem)"

const buttonUnderTitle = { alignSelf: "flex-start", mt: 0, px: "0.875rem", py: "0.25rem" } as const
const rowUnderTitle = { flexDirection: "column", alignItems: "stretch", gap: 1 } as const

const shareButton = {
  appearance: "none",
  boxSizing: "border-box",
  position: "relative",
  flexShrink: 0,
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  gap: "0.5rem",
  minWidth: 36,
  minHeight: 36,
  m: 0,
  // Centred on the title's first line.
  mt: { xs: 0, sm: "2px" },
  py: 0,
  px: { xs: 0, sm: "0.875rem" },
  border: "1px solid rgba(158, 155, 145, 0.65)",
  borderRadius: "6px",
  background: "transparent",
  color: "#f0ede4",
  fontFamily: "body",
  fontSize: "0.9375rem",
  fontWeight: 700,
  lineHeight: 1.25,
  cursor: "pointer",
  // 36px to see, 44px to press.
  "&::after": { content: '""', position: "absolute", inset: "-5px" },
  "@media screen and (hover: hover)": { "&:hover": { borderColor: "#c97a58", backgroundColor: "rgba(201, 122, 88, 0.12)" } },
  "&:active": { borderColor: "#b85c38" },
  "&:focus-visible": { outline: "3px solid #b85c38", outlineOffset: "2px", scrollMargin: "5px" },
  [enlargedText]: buttonUnderTitle,
  [wideScreen]: { [enlargedOnWide]: buttonUnderTitle },
  "@media print": { display: "none" },
} as const

const PostHeader: FC<{ title?: string; date?: string; readTime?: string; tags?: string[] }> = ({ title, date, readTime, tags = [] }) => (
  <Box component="header" sx={{ containerType: "inline-size", display: "flex", flexDirection: "column" }}>
    <Box sx={{ display: "flex", alignItems: "flex-start", gap: 2, [enlargedText]: rowUnderTitle, [wideScreen]: { [enlargedOnWide]: rowUnderTitle } }}>
      {/* With enlarged text, one long word can be wider than the text column. The title then grows into the page's side margins, 24px each, and a word breaks only when the screen itself is too narrow. */}
      <Typography level="h2" sx={{ flex: "1 1 0", minWidth: 0, fontSize: { xs: "1.75rem", sm: "2rem" }, lineHeight: 1.25, textWrap: "balance", [wideScreen]: { [enlargedOnWide]: { flex: "none" } }, [enlargedText]: { flex: "none", alignSelf: "center", width: "min-content", minWidth: "100%", maxWidth: "calc(100% + 48px)" }, "@media print": { color: "#1a1917" } }}>
        {title}
      </Typography>
      {/* Its presses are not counted. */}
      <Box component="button" type="button" className="ph-no-capture" data-share-post="" aria-label="Share this post" sx={shareButton} {...shareButtonProps}>
        <ShareIcon aria-hidden style={{ fontSize: "1.125rem", color: "#cfccc2" }} />
        <Box component="span" sx={{ [iconOnly]: { [roomForTitle]: paletteStyles.hidden } }}>
          Share
        </Box>
      </Box>
    </Box>
    <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "0.5rem", mt: "0.5rem", fontSize: "0.9375rem", color: "#b8b5aa", "& > time": { mr: "0.375rem" }, "& > span": { mr: "0.5rem" }, "@media print": { color: "#4a4943" } }}>
      {!!date && <time dateTime={toIsoDate(date)}>{tryFormatDate(date, { month: "long", year: "numeric" })}</time>}
      {!!readTime && <span>{readTime}</span>}
      {tags.length > 0 && <Tags tags={tags} />}
    </Box>
  </Box>
)

export default PostHeader
