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
    <Stack direction="row" flexWrap={fitScreen ? "wrap" : "nowrap"} sx={{ "& > h2 ~ *": { marginLeft: "auto" } }}>
      <Typography
        level="h2"
        fontWeight={700}
        sx={{
          fontSize: fitScreen ? "min(var(--joy-fontSize-xl2), 10vw)" : "xl2",
          borderLeft: "3px solid #b85c38",
          paddingLeft: "0.75rem",
          color: "#f0ede4",
        }}
      >
        {title}
      </Typography>
      {children}
    </Stack>
  )
}

const Section = ({ children }: { children: React.ReactNode }) => {
  return (
    <Stack component="section" spacing={0.5} direction="column">
      {children}
    </Stack>
  )
}

export { Section, SectionHeader }
