import Box from "@mui/joy/Box"
import Divider from "@mui/joy/Divider"
import Stack from "@mui/joy/Stack"
import Typography from "@mui/joy/Typography"
import { FC, PropsWithChildren } from "react"
import { profile } from "../data/profile"

// One factor for the name, title and company, so that they keep their proportions when it changes.
const SCALE = 5 / 6
const scaled = (rem: number) => `${rem * SCALE}rem`

// A low window, such as a phone on its side. The header is shorter there, so that more of the page shows on the first screen.
// Screens only: a short sheet of paper is not a window.
const LOW = "@media screen and (max-height: 32em)"
const low = (styles: object) => ({ [LOW]: styles })

const PageHeader: FC<PropsWithChildren> = ({ children }) => {
  return (
    <>
      <Stack
        component="header"
        sx={{
          textAlign: "center",
          // The repeated "&" outranks the spacing that the page's own Stack puts around the header.
          // Below lg the page has 32px above the header, which is halved here.
          [`${LOW} and (max-width: 1199.95px)`]: { "&&&": { marginTop: "-16px" } },
          ...low({
            "&&&": { marginBottom: "-12px" },
            "& > :not(style) ~ :not(style)": { marginTop: "8px" },
            // What a page adds: its own words, then its buttons.
            "& > p": { fontSize: "1rem" },
            "& > :last-child:not(p)": { marginTop: "12px" },
          }),
        }}
        spacing={3}
      >
        {/* In a low window the name has its own line, and the title and company share the next one when they fit. */}
        <Box sx={low({ display: "flex", flexWrap: "wrap", justifyContent: "center", alignItems: "baseline", columnGap: "0.4em" })}>
          <Typography
            level="h1"
            fontWeight={900}
            sx={(theme) => ({
              fontSize: scaled(2.25),
              [theme.breakpoints.up("sm")]: {
                fontSize: scaled(4),
              },
              ...low({ fontSize: scaled(2.25), width: "100%" }),
            })}
          >
            Andrew Smith
          </Typography>
          {/* On phones and with enlarged text, the text can need more room than the margins leave. Centering spills it evenly to both sides; the default spills it all to the right. */}
          <Divider sx={{ mx: "4rem", justifyContent: "center", ...low({ display: "contents", "&::before, &::after": { display: "none" } }) }}>
            <Typography
              level="body-lg"
              sx={(theme) => ({
                fontSize: scaled(1.5),
                // The text can use the divider's margins, up to the full header width. It wraps only past that, for example with enlarged text.
                flexShrink: 0,
                maxWidth: "calc(100% + 8rem)",
                whiteSpace: "normal",
                [theme.breakpoints.up("sm")]: {
                  fontSize: scaled(2.25),
                  lineHeight: scaled(3),
                  marginTop: `calc(-${SCALE} * ${theme.spacing(1)})`,
                },
                ...low({ fontSize: scaled(1.5), lineHeight: 1.35, marginTop: 0, maxWidth: "100%" }),
              })}
            >
              {profile.currentRole.title}
            </Typography>
          </Divider>
          <Typography
            level="body-lg"
            sx={(theme) => ({
              fontSize: scaled(1.125),
              [theme.breakpoints.up("sm")]: {
                fontSize: scaled(1.5),
              },
              ...low({ fontSize: scaled(1.125), lineHeight: 1.35 }),
            })}
          >
            @ {profile.currentRole.company}
          </Typography>
        </Box>
        {children}
      </Stack>
    </>
  )
}

export default PageHeader
