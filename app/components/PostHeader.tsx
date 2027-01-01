import Box from "@mui/joy/Box"
import Typography from "@mui/joy/Typography"
import type { FC } from "react"
import { toIsoDate, tryFormatDate } from "../libs/utils"
import Tags from "./Tags"

// rem follows the text size, so a 320px or wider screen reaches this only with enlarged text.
const enlargedText = "@container (max-width: 16rem)"

const PostHeader: FC<{ title?: string; date?: string; readTime?: string; tags?: string[] }> = ({ title, date, readTime, tags = [] }) => (
  <Box component="header" sx={{ containerType: "inline-size", display: "flex", flexDirection: "column" }}>
    {/* With enlarged text, one long word can be wider than the text column. The title then grows into the page's side margins, 24px each, and a word breaks only when the screen itself is too narrow. */}
    <Typography level="h2" sx={{ fontSize: { xs: "1.75rem", sm: "2rem" }, lineHeight: 1.25, textWrap: "balance", [enlargedText]: { alignSelf: "center", width: "min-content", minWidth: "100%", maxWidth: "calc(100% + 48px)" }, "@media print": { color: "#1a1917" } }}>
      {title}
    </Typography>
    <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "0.5rem", mt: "0.5rem", fontSize: "0.9375rem", color: "#b8b5aa", "@media print": { color: "#4a4943" } }}>
      {!!date && (
        <Box component="time" dateTime={toIsoDate(date)} sx={{ mr: "0.375rem" }}>
          {tryFormatDate(date, { month: "long", year: "numeric" })}
        </Box>
      )}
      {!!readTime && (
        <Box component="span" sx={{ mr: "0.5rem" }}>
          {readTime}
        </Box>
      )}
      {tags.length > 0 && <Tags tags={tags} />}
    </Box>
  </Box>
)

export default PostHeader
