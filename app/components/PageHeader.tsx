import Box from "@mui/joy/Box"
import Divider from "@mui/joy/Divider"
import Stack from "@mui/joy/Stack"
import Typography from "@mui/joy/Typography"
import { FC, PropsWithChildren } from "react"
import { profile } from "../data/profile"

// One factor for the name, title and company, so that they keep their proportions when it changes.
const SCALE = 5 / 6
const scaled = (rem: number) => `${rem * SCALE}rem`

const PageHeader: FC<PropsWithChildren> = ({ children }) => {
  return (
    <>
      <Stack
        component="header"
        sx={{
          textAlign: "center",
        }}
        spacing={3}
      >
        <Box>
          <Typography
            level="h1"
            fontWeight={900}
            sx={(theme) => ({
              fontSize: scaled(2.25),
              [theme.breakpoints.up("sm")]: {
                fontSize: scaled(4),
              },
            })}
          >
            Andrew Smith
          </Typography>
          {/* On phones and with enlarged text, the text can need more room than the margins leave. Centering spills it evenly to both sides; the default spills it all to the right. */}
          <Divider sx={{ mx: "4rem", justifyContent: "center" }}>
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
