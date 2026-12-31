import Stack from "@mui/joy/Stack"
import Typography from "@mui/joy/Typography"
import type { MetaFunction } from "react-router"
import CallToAction from "../components/CallToAction"
import { Section, SectionHeader } from "../components/Section"
import { buildMeta } from "../libs/meta"

const meta: MetaFunction = () =>
  buildMeta({
    title: "Andrew Smith | Privacy",
    description: "What andrew.codes keeps when you add my card to Apple Wallet or visit the site, and when it is deleted.",
    path: "/privacy",
  })

// Each statement describes what the code does. Keep them true when it changes:
// worker/src/wallet.ts and wrangler.toml for the card, app/analytics for visits.
const topics = [
  {
    title: "My card in Apple Wallet",
    paragraphs: [
      "If you add my card to Apple Wallet, your phone sends this site two codes. One stands for your phone. The other lets Apple deliver a message to it. I use them for one thing: to tell Wallet that my card changed, so it fetches the new copy.",
      "The codes do not tell me who you are. I do not keep your name, your address or a record of when your phone asks for the card.",
      "When you remove the card, your phone asks this site to delete both codes, and it does. Database backups hold them for up to 7 more days.",
      "To stop floods of fake requests, the site counts requests from each network address for about a minute. It does not store the address.",
    ],
  },
  {
    title: "Visits to this site",
    paragraphs: [
      "I use PostHog to see which pages people read, what they click and which errors they hit. It keeps a random ID in your browser, so a return visit counts as the same visitor. It also gets what a browser sends with any visit, such as its type, the page you came from and a network address.",
    ],
  },
]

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
        What this site keeps, and why.
      </Typography>
    </Stack>
    {topics.map(({ title, paragraphs }) => (
      <Section key={title}>
        <SectionHeader title={title} />
        <Stack spacing={2} sx={{ pt: 1 }}>
          {paragraphs.map((paragraph) => (
            <Typography key={paragraph}>{paragraph}</Typography>
          ))}
        </Stack>
      </Section>
    ))}
    <CallToAction secondaryTitle="Read my Posts" secondaryAction="/posts" />
  </Stack>
)

export default PrivacyRoute
export { meta }
