import Avatar from "@mui/joy/Avatar"
import Box from "@mui/joy/Box"
import Button from "@mui/joy/Button"
import Card from "@mui/joy/Card"
import Chip from "@mui/joy/Chip"
import Link from "@mui/joy/Link"
import Modal from "@mui/joy/Modal"
import ModalClose from "@mui/joy/ModalClose"
import ModalDialog from "@mui/joy/ModalDialog"
import Stack from "@mui/joy/Stack"
import Typography from "@mui/joy/Typography"
import {
  Children,
  FC,
  PropsWithChildren,
  useCallback,
  useId,
  useRef,
  useState,
} from "react"
import { FaLinkedin } from "react-icons/fa"

const touchScreen = "@media (pointer: coarse), (hover: none)"

const Recommendation: FC<
  PropsWithChildren<{
    id?: string
    profileImage: string
    name: string
    title: string
    company: string
    linkedIn?: string
    summarized?: boolean
  }>
> = ({ id, profileImage, name, title, children, company, linkedIn, summarized }) => {
  const [isOpen, setIsOpen] = useState(false)
  const toggleOpen = useCallback(() => {
    setIsOpen((prev) => !prev)
  }, [])
  const scrollable = useRef<HTMLDivElement>(null)
  const nameId = useId()

  const cardContent = (expanded: boolean) => (
    <Stack
      direction="row"
      spacing={2}
      sx={(theme) => ({
        width: "100%",
        [theme.breakpoints.down("sm")]: {
          height: expanded ? "100%" : "unset",
        },
      })}
    >
      <Avatar
        alt={name}
        src={profileImage}
        slotProps={{ img: { loading: "lazy", width: 80, height: 80 } }}
        sx={(theme) => ({
          width: 80,
          height: 80,
          [theme.breakpoints.down("sm")]: {
            width: 45,
            height: 45,
          },
        })}
        variant="plain"
      />
      <Stack
        direction="column"
        // An enlarged word can be wider than this column on a phone. It breaks instead of widening the column past the edge of the card.
        sx={{ textAlign: "left", width: "100%", minWidth: 0, overflowWrap: "break-word" }}
        spacing={1}
      >
        <Stack direction="column" spacing={0.25}>
          {/* With enlarged text the two can be wider than the card. The company then takes its own line instead of running past the edge. */}
          <Stack
            direction="row"
            flexWrap="wrap"
            columnGap={1}
            rowGap={0.5}
            justifyContent="space-between"
          >
            <Typography level="h3" fontSize="lg" id={expanded ? nameId : undefined}>
              {name}
            </Typography>
            <Chip
              sx={{
                background: "rgba(201, 138, 42, 0.12)",
                color: "#c98a2a",
                border: "0.5px solid rgba(201, 138, 42, 0.35)",
                borderRadius: "4px",
                fontSize: "xs",
                // At 200% text the longest company fits a phone's card on one line only because this padding is in pixels and does not grow. Larger text wraps, and a word wider than the card breaks.
                paddingInline: 1,
                whiteSpace: "normal",
                maxWidth: "100%",
              }}
            >
              {company}
            </Chip>
          </Stack>
          <Stack
            direction={{ xs: "column", sm: "row" }}
            flexWrap="wrap"
            alignItems={{ xs: "flex-start", sm: "center" }}
            columnGap={2}
            rowGap={0.5}
          >
            <Typography level="body-sm">{title}</Typography>
            {linkedIn && (
              <Link
                href={linkedIn}
                target="_blank"
                rel="noopener noreferrer"
                level="body-sm"
                aria-label={`${name} on LinkedIn (opens in a new tab)`}
                startDecorator={<FaLinkedin aria-hidden />}
                sx={{
                  color: "primary.plainColor",
                  position: "relative",
                  // The minimum touch target, as an overlay so that the card grows by one line of text and the focus ring stays tight.
                  [touchScreen]: {
                    "&::after": {
                      content: '""',
                      position: "absolute",
                      top: "50%",
                      left: "-8px",
                      right: "-8px",
                      height: "max(44px, 100%)",
                      transform: "translateY(-50%)",
                    },
                  },
                }}
              >
                LinkedIn
              </Link>
            )}
          </Stack>
        </Stack>
        <Box
          ref={expanded ? scrollable : undefined}
          sx={(theme) => ({
            maxHeight: expanded ? "100%" : "calc(1.5rem * 3)",
            overflowY: expanded ? "auto" : "hidden",
            scrollbarWidth: "thin",
            scrollbarColor: `${theme.palette.text.tertiary} transparent`,
            "&::-webkit-scrollbar": {
              width: theme.spacing(0.5),
            },
            "&::-webkit-scrollbar-track": {
              background: "transparent",
            },
            textOverflow: !expanded ? "ellipsis" : "unset",
            width: "100%",
          })}
        >
          {expanded ? children : Children.toArray(children)[0]}
        </Box>
        {summarized && !expanded && (
          <Stack
            direction="row"
            spacing={1}
            sx={{ marginTop: 1 }}
            justifyContent="flex-end"
          >
            <Button
              variant="plain"
              color="primary"
              size="sm"
              onClick={toggleOpen}
            >
              Read more
            </Button>
          </Stack>
        )}
      </Stack>
    </Stack>
  )

  return (
    <Box id={id} sx={{ minHeight: "191px" }}>
      <Card>{cardContent(false)}</Card>
      {summarized && (
        <Modal open={isOpen} onClose={toggleOpen}>
          <ModalDialog
            // ModalDialog's own label points at a DialogTitle, and there is none here.
            aria-labelledby={nameId}
            layout="center"
            sx={(theme) => ({
              maxWidth: "1200px",
              width: "90%",
              maxHeight: "90vh",
              overflow: "visible",
              padding: 0,
              [theme.breakpoints.down("sm")]: {
                width: "100%",
                maxHeight: "100vh",
                borderRadius: 0,
              },
            })}
          >
            <ModalClose
              aria-label="Close"
              sx={(theme) => ({
                position: "absolute",
                top: "-1rem",
                right: "-1rem",
                zIndex: 1,
                backgroundColor: "#9e9b91",
                color: "#1a1917",
                borderRadius: "50%",
                boxShadow: "0 2px 8px rgba(0,0,0,0.4)",
                "&:hover": {
                  backgroundColor: "#b0ada3",
                },
                [theme.breakpoints.down("sm")]: {
                  // At this breakpoint ModalDialog goes edge-to-edge
                  // (width: 100%, borderRadius: 0), so there is no longer
                  // a margin around it for a negative offset to float
                  // into. Anchor inside the dialog instead.
                  top: theme.spacing(1),
                  right: theme.spacing(1),
                },
                // Sizing is governed by touch capability, not viewport
                // width, so landscape phones and touch tablets also get
                // the platform's minimum touch target regardless of
                // whether they fall under the "sm" width breakpoint.
                [touchScreen]: {
                  width: "44px",
                  height: "44px",
                  minWidth: "44px",
                  minHeight: "44px",
                },
              })}
            />
            <Box
              sx={(theme) => ({
                overflow: "auto",
                maxHeight: "90vh",
                padding: theme.spacing(2),
                [theme.breakpoints.down("sm")]: {
                  maxHeight: "100vh",
                  // Clear the close button, which now sits inside the
                  // dialog's top-right corner instead of floating above it.
                  // With a mouse the button is 2rem tall, so enlarged text
                  // makes it taller than a fixed padding.
                  paddingTop: `max(${theme.spacing(7)}, 2rem + ${theme.spacing(1.5)})`,
                  [touchScreen]: {
                    paddingTop: theme.spacing(7),
                  },
                },
              })}
            >
              {cardContent(true)}
            </Box>
          </ModalDialog>
        </Modal>
      )}
    </Box>
  )
}

export default Recommendation
