import PersonAddIcon from "@mui/icons-material/PersonAdd"
import Box from "@mui/joy/Box"
import Button from "@mui/joy/Button"
import Stack from "@mui/joy/Stack"
import Typography from "@mui/joy/Typography"
import QRCode from "qrcode"
import type { FC } from "react"
import { FaGithub, FaLinkedin } from "react-icons/fa"
import type { LoaderFunctionArgs, MetaFunction } from "react-router"
import { useLoaderData } from "react-router"
import { contactCard, getSocialLink, profile } from "../data/profile"
import { buildMeta, toCanonicalUrl } from "../libs/meta"

// The QR code opens this page rather than a profile: only a page can offer the
// contact, LinkedIn and GitHub from one scan.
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
    description: "Save Andrew Smith's contact, connect on LinkedIn and follow on GitHub.",
    path: "/connect",
  })

const profileLinks = [
  { ...getSocialLink("linkedin"), Icon: FaLinkedin },
  { ...getSocialLink("github"), Icon: FaGithub },
]

const ConnectPageContent: FC<{ qrCodeSvg: string }> = ({ qrCodeSvg }) => (
  <Stack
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
      {/* White on the lighter hover color is hard to read. */}
      <Button component="a" href={contactCard.path} size="lg" startDecorator={<PersonAddIcon />} sx={{ "&:hover": { color: "background.body" }, "&:active": { color: "common.white" } }}>
        Save my contact
      </Button>
      {profileLinks.map(({ id, url, action, Icon }) => (
        <Button key={id} component="a" href={url} size="lg" variant="outlined" color="neutral" startDecorator={<Icon aria-hidden />}>
          {action}
        </Button>
      ))}
    </Stack>
    <Box
      role="img"
      aria-label={`QR code that opens ${profile.displayName}'s card page`}
      sx={{
        width: "10.5rem",
        maxWidth: "100%",
        mt: 2,
        borderRadius: "md",
        overflow: "hidden",
        "& svg": {
          display: "block",
          width: "100%",
          height: "auto",
        },
      }}
      dangerouslySetInnerHTML={{ __html: qrCodeSvg }}
    />
    <Typography level="body-sm" textColor="text.tertiary" sx={{ mt: 1 }}>
      Scan to open this card
    </Typography>
  </Stack>
)

const ConnectRoute = () => {
  const { qrCodeSvg } = useLoaderData<typeof loader>()

  return <ConnectPageContent qrCodeSvg={qrCodeSvg} />
}

export default ConnectRoute
export { ConnectPageContent, loader, meta }
