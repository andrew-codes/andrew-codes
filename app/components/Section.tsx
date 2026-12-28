import Stack from "@mui/joy/Stack"
import Typography from "@mui/joy/Typography"
import { FC, PropsWithChildren } from "react"

const SectionHeader: FC<PropsWithChildren<{ title: string }>> = ({
  children,
  title,
}) => {
  return (
    // Where the title and a link do not fit side by side, for example with enlarged text, the link takes its own line and stays at the right edge.
    <Stack direction="row" flexWrap="wrap" sx={{ "& > h2 ~ *": { marginLeft: "auto" } }}>
      <Typography
        level="h2"
        fontWeight={700}
        sx={{
          // "Recommendations" is one word and cannot wrap. The screen's width limits its size, so that enlarged text stays whole and on a phone's screen. Text at normal size never reaches the limit.
          fontSize: "min(var(--joy-fontSize-xl2), 10vw)",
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
