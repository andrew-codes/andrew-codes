import Button from "@mui/joy/Button"
import Card from "@mui/joy/Card"
import Stack from "@mui/joy/Stack"
import Typography from "@mui/joy/Typography"
import type { MetaFunction } from "react-router"
import AddToWalletBadge from "../components/AddToWalletBadge"
import CallToAction from "../components/CallToAction"
import narrowCardPadding from "../components/narrowCardPadding"
import PageHeader from "../components/PageHeader"
import { Section, SectionHeader } from "../components/Section"
import { socialLinks } from "../data/profile"
import { buildMeta } from "../libs/meta"

const description = "Connect with Andrew Smith on LinkedIn or follow along on GitHub."

const meta: MetaFunction = () =>
  buildMeta({
    title: "Andrew Smith | Connect with Me",
    description,
    path: "/connect-with-me",
  })

// rem follows the text size, so a tablet reaches this only with enlarged text. A card's text and button need about 24rem to sit side by side.
const noRoomBesideText = "@container (max-width: 24rem)"
const stacked = { flexDirection: "column", alignItems: "stretch" }

const ConnectWithMeRoute = () => {
  return (
    <Stack direction="column" spacing={4}>
      <PageHeader>
        <Typography
          level="body-md"
          sx={(theme) => ({
            [theme.breakpoints.up("sm")]: {
              fontSize: "1.5rem",
            },
          })}
        >
          I like meeting people who care about building software well. Say hello, or follow along.
        </Typography>
        <CallToAction variant="connect" />
      </PageHeader>
      <Section>
        <SectionHeader title="Connect with Me" />
        <Stack component="ul" direction="column" spacing={2} sx={{ listStyle: "none", m: 0, p: 0, containerType: "inline-size" }}>
          {socialLinks.map((link) => (
            <Card
              key={link.id}
              component="li"
              variant="outlined"
              orientation="horizontal"
              sx={(theme) => ({
                ...narrowCardPadding,
                // These stay flat. Only post cards and recommendations have depth.
                "&&&": { boxShadow: "none" },
                alignItems: "center",
                justifyContent: "space-between",
                gap: 2,
                [theme.breakpoints.down("sm")]: stacked,
                [noRoomBesideText]: stacked,
              })}
            >
              <Stack direction="column" spacing={0.5} sx={{ minWidth: 0, overflowWrap: "anywhere" }}>
                <Typography level="h3">{link.label}</Typography>
                <Typography level="body-sm">{link.handle}</Typography>
                <Typography level="body-md">{link.description}</Typography>
              </Stack>
              <Button
                component="a"
                href={link.url}
                target="_blank"
                rel="noopener noreferrer"
                size="lg"
                variant="solid"
                color="primary"
                sx={(theme) => ({ [theme.breakpoints.up("sm")]: { minWidth: "13rem" }, [noRoomBesideText]: { minWidth: 0 } })}
                aria-label={`${link.action} (opens in a new tab)`}
              >
                {link.action}
              </Button>
            </Card>
          ))}
        </Stack>
        <AddToWalletBadge withPrivacyLink />
      </Section>
    </Stack>
  )
}

export default ConnectWithMeRoute
export { meta }
