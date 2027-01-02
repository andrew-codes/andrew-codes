import PersonAddIcon from "@mui/icons-material/PersonAdd"
import Box from "@mui/joy/Box"
import Button from "@mui/joy/Button"
import Link from "@mui/joy/Link"
import Stack from "@mui/joy/Stack"
import Typography from "@mui/joy/Typography"
import QRCode from "qrcode"
import type { FC } from "react"
import { FaBars, FaFileAlt, FaGithub, FaLinkedin } from "react-icons/fa"
import type { LoaderFunctionArgs, MetaFunction } from "react-router"
import { useLoaderData } from "react-router"
import AddToWalletBadge from "../components/AddToWalletBadge"
import { menuButtonProps } from "../components/palette/controller"
import { contactCard, getSocialLink, profile } from "../data/profile"
import { onIPhone } from "../libs/iphone"
import { buildMeta, toCanonicalUrl } from "../libs/meta"
import { resumeHref } from "../libs/resume"

// The QR code opens this page rather than a profile: only a page can offer the
// contact, the profiles, the resume and the posts from one scan.
const CARD_URL = toCanonicalUrl("/connect")

const loader = async (_args: LoaderFunctionArgs) => {
  const qrCodeSvg = await QRCode.toString(CARD_URL, {
    type: "svg",
    // The blank border scanners expect, in modules.
    margin: 4,
  })

  return { qrCodeSvg }
}

const meta: MetaFunction = () =>
  buildMeta({
    title: "Andrew Smith | Connect",
    description: "Save Andrew Smith's contact, connect on LinkedIn, follow on GitHub, see the resume and read the posts.",
    path: "/connect",
  })

// Short names, so that each pair shares a row and the card still fits a phone screen.
const secondaryLinks = [
  { ...getSocialLink("linkedin"), accessibleName: "LinkedIn (opens in a new tab)", Icon: FaLinkedin },
  { ...getSocialLink("github"), accessibleName: "GitHub (opens in a new tab)", Icon: FaGithub },
  { id: "resume", label: "Resume", url: resumeHref, accessibleName: "Resume (PDF, opens in a new tab)", Icon: FaFileAlt },
]

// Keeps the card open for the next button. Not for the contact file: an iPhone
// leaves an empty tab behind after saving it.
const newTab = { target: "_blank", rel: "noopener" }

// Narrow screens tighten a button so its words stay on one line beside a scrollbar.
const smallButton = { px: 1, "@media (max-width: 359px)": { px: 0.5, "--Button-gap": "0.5rem" } }

const ConnectPageContent: FC<{ qrCodeSvg: string }> = ({ qrCodeSvg }) => (
  <Stack
    component="main"
    direction="column"
    alignItems="center"
    sx={{
      alignSelf: "center",
      width: "calc(100% - 2rem)",
      // The name is larger from tablets up and needs the room to stay on one line.
      maxWidth: { xs: "20rem", sm: "32rem" },
      mx: "auto",
      textAlign: "center",
    }}
  >
    <Box
      component="img"
      src={profile.image}
      alt={profile.displayName}
      sx={{
        width: "6.5rem",
        height: "6.5rem",
        borderRadius: "50%",
        objectFit: "cover",
        mb: 1,
      }}
    />
    <Typography
      level="h1"
      fontWeight={900}
      sx={(theme) => ({
        [theme.breakpoints.up("sm")]: {
          fontSize: "4rem",
        },
      })}
    >
      {profile.displayName}
    </Typography>
    <Typography level="body-lg">{profile.currentRole.title}</Typography>
    <Typography level="body-lg">@ {profile.currentRole.company}</Typography>
    <Stack spacing={1.5} sx={{ width: "100%", maxWidth: "20rem", mt: 2 }}>
      {/* A plain link with no `download`: an iPhone then previews the contact instead of filing it. */}
      <Button component="a" href={contactCard.path} size="lg" startDecorator={<PersonAddIcon />}>
        Save my contact
      </Button>
      {/* Two equal columns, and one when enlarged text leaves no room for two. The narrowest screens tighten both so "LinkedIn" stays on one line beside a scrollbar; a smaller column anywhere wider lets enlarged text fit three. */}
      <Box sx={{ display: "grid", gap: 1.5, gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 7rem), 1fr))", "@media (max-width: 359px)": { gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 6.5rem), 1fr))" } }}>
        {secondaryLinks.map(({ id, url, label, accessibleName, Icon }) => (
          <Button key={id} component="a" href={url} {...newTab} aria-label={accessibleName} size="lg" variant="outlined" color="neutral" startDecorator={<Icon aria-hidden />} sx={smallButton}>
            {label}
          </Button>
        ))}
        <Button type="button" data-page-menu="" size="lg" variant="outlined" color="neutral" startDecorator={<FaBars aria-hidden />} sx={smallButton} {...menuButtonProps}>
          Menu
        </Button>
      </Box>
    </Stack>
    <AddToWalletBadge />
    <Box
      role="img"
      aria-label={`QR code that opens ${profile.displayName}'s card page`}
      sx={{
        width: "10.5rem",
        maxWidth: "100%",
        mt: 2,
        // Smaller below the Wallet badge, so that the card still fits an iPhone screen.
        [onIPhone]: { width: "9rem", mt: 1.5 },
        borderRadius: "md",
        overflow: "hidden",
        "& svg": {
          display: "block",
          width: "100%",
          height: "auto",
        },
      }}
    >
      {/* Hidden, because Chrome shows screen readers a drawing in a named picture as a second picture, one without a name. */}
      <div aria-hidden dangerouslySetInnerHTML={{ __html: qrCodeSvg }} />
    </Box>
    <Stack direction="row" flexWrap="wrap" justifyContent="center" sx={{ mt: 1, columnGap: 3 }}>
      <Typography level="body-sm" textColor="text.tertiary">
        Scan to open this card
      </Typography>
      {/* One line of text to see, 44px tall to press with a finger. The extra is all below the link, because the QR code is right above it, or the words before it once they wrap. */}
      <Link level="body-sm" href="/privacy/" {...newTab} aria-label="Privacy (opens in a new tab)" underline="always" sx={{ "@media (pointer: coarse)": { "&::after": { content: '""', position: "absolute", inset: "0 0 min(0px, 100% - 44px)" } } }}>
        Privacy
      </Link>
    </Stack>
  </Stack>
)

const ConnectRoute = () => {
  const { qrCodeSvg } = useLoaderData<typeof loader>()

  return <ConnectPageContent qrCodeSvg={qrCodeSvg} />
}

export default ConnectRoute
export { ConnectPageContent, loader, meta }
