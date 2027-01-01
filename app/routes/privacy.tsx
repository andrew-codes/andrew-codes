import Stack from "@mui/joy/Stack"
import Typography from "@mui/joy/Typography"
import type { MetaFunction } from "react-router"
import CallToAction from "../components/CallToAction"
import { Section, SectionHeader } from "../components/Section"
import { privacySummary, privacyTopics } from "../data/privacy"
import { buildMeta } from "../libs/meta"

const meta: MetaFunction = () =>
  buildMeta({
    title: "Andrew Smith | Privacy",
    description: "What andrew.codes keeps when you add my card to Apple Wallet or visit the site, and when it is deleted.",
    path: "/privacy",
  })

const PrivacyRoute = () => (
  <Stack direction="column" spacing={4}>
    <Stack component="header" spacing={1} sx={{ textAlign: "center" }}>
      <Typography
        level="h1"
        fontWeight={900}
        sx={(theme) => ({
          [theme.breakpoints.up("sm")]: {
            fontSize: "4rem",
          },
        })}
      >
        Privacy
      </Typography>
      <Typography
        level="body-md"
        sx={(theme) => ({
          [theme.breakpoints.up("sm")]: {
            fontSize: "1.5rem",
          },
        })}
      >
        {privacySummary}
      </Typography>
      <CallToAction />
    </Stack>
    <Stack component="main" direction="column" spacing={4}>
      {privacyTopics.map(({ title, paragraphs }) => (
        <Section key={title}>
          <SectionHeader title={title} />
          <Stack spacing={2} sx={{ pt: 1 }}>
            {paragraphs.map((paragraph) => (
              <Typography key={paragraph}>{paragraph}</Typography>
            ))}
          </Stack>
        </Section>
      ))}
    </Stack>
  </Stack>
)

export default PrivacyRoute
export { meta }
