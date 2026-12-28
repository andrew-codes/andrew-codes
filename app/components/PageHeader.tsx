import Avatar from "@mui/joy/Avatar"
import Box from "@mui/joy/Box"
import Divider from "@mui/joy/Divider"
import Stack from "@mui/joy/Stack"
import Typography from "@mui/joy/Typography"
import { FC, PropsWithChildren } from "react"

type Portrait = { src: string; alt: string }

// `portrait` renders a prominent profile photo above the heading. It is a real
// <img> in the prerendered HTML (eager, high priority) so search engines see
// it as the page's primary image.
const PageHeader: FC<PropsWithChildren<{ portrait?: Portrait }>> = ({ children, portrait }) => {
  return (
    <>
      <Stack
        component="header"
        sx={{
          textAlign: "center",
        }}
        spacing={3}
      >
        {portrait && (
          <Avatar
            alt={portrait.alt}
            src={portrait.src}
            variant="plain"
            slotProps={{ img: { width: 768, height: 768, loading: "eager", fetchPriority: "high" } }}
            sx={(theme) => ({
              width: 160,
              height: 160,
              alignSelf: "center",
              [theme.breakpoints.up("sm")]: {
                width: 200,
                height: 200,
              },
            })}
          />
        )}
        <Box>
          <Typography
            level="h1"
            fontWeight={900}
            sx={(theme) => ({
              [theme.breakpoints.up("sm")]: {
                fontSize: "4rem",
              },
            })}
          >
            Andrew Smith
          </Typography>
          {/* On phones the text is wider than the margins leave room for. Centering spills it evenly to both sides; the default spills it all to the right. */}
          <Divider
            sx={(theme) => ({
              mx: "4rem",
              [theme.breakpoints.down("sm")]: {
                justifyContent: "center",
              },
            })}
          >
            <Typography
              level="body-lg"
              sx={(theme) => ({
                fontSize: "1.5rem",
                // The text can use the divider's margins, up to the full header width. It wraps only past that, for example with enlarged text.
                [theme.breakpoints.down("sm")]: {
                  flexShrink: 0,
                  maxWidth: "calc(100% + 8rem)",
                  whiteSpace: "normal",
                },
                [theme.breakpoints.up("sm")]: {
                  fontSize: "2.25rem",
                  lineHeight: "3rem",
                  marginTop: `calc(-1 * ${theme.spacing(1)})`,
                },
              })}
            >
              Staff Software Engineer
            </Typography>
          </Divider>
        </Box>
        {children}
      </Stack>
    </>
  )
}

export default PageHeader
