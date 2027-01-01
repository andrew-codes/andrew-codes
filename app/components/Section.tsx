import Stack from "@mui/joy/Stack"
import Typography from "@mui/joy/Typography"
import { FC, PropsWithChildren } from "react"

// `fitScreen` is for a title with a word too long for a phone's screen when text is enlarged. One word cannot wrap, so the screen's width limits its size. Text at normal size never reaches the limit.
const SectionHeader: FC<PropsWithChildren<{ title: string; fitScreen?: boolean }>> = ({
  children,
  title,
  fitScreen = false,
}) => {
  return (
    // The margin keeps a link at the right edge, also where it wraps to its own line.
    <Stack
      direction="row"
      flexWrap={fitScreen ? "wrap" : "nowrap"}
      sx={{
        // Like an article's title, a word wider than the text column grows into the page's side margins, 24px each, before it breaks.
        alignSelf: "center",
        width: "min-content",
        minWidth: "100%",
        maxWidth: "calc(100% + 48px)",
        "& > h2 ~ *": { marginLeft: "auto" },
      }}
    >
      <Typography
        level="h2"
        fontWeight={700}
        sx={{
          fontSize: fitScreen ? "min(var(--joy-fontSize-xl2), 10vw)" : "xl2",
          minWidth: 0,
          overflowWrap: "break-word",
          borderLeft: "3px solid #b85c38",
          // The screen's width limits this gap when text is enlarged, so a long word gets the room. A 300px or wider screen never limits it at normal size.
          paddingLeft: "min(0.75rem, 4vw)",
          color: "#f0ede4",
        }}
      >
        {title}
      </Typography>
      {children}
    </Stack>
  )
}

// `cards` is for a section whose heading is followed by cards. A raised card needs the room to stay clear of the heading's bar.
const Section = ({ children, cards = false }: { children: React.ReactNode; cards?: boolean }) => {
  return (
    <Stack component="section" spacing={cards ? 1.5 : 0.5} direction="column">
      {children}
    </Stack>
  )
}

export { Section, SectionHeader }
