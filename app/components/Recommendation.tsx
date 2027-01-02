import Avatar from "@mui/joy/Avatar"
import Box from "@mui/joy/Box"
import Card from "@mui/joy/Card"
import Chip from "@mui/joy/Chip"
import Link from "@mui/joy/Link"
import Stack from "@mui/joy/Stack"
import Typography from "@mui/joy/Typography"
import { visuallyHidden } from "@mui/utils"
import { FC, PropsWithChildren } from "react"
import { FaLinkedin } from "react-icons/fa"
import { Link as RemixLink } from "react-router"
import { cardWithDepth } from "../theme"
import cardLift from "./cardLift"
import narrowCardPadding from "./narrowCardPadding"
import { STICKY_HEADER_HEIGHT } from "./StickyHeader"

// A line of its own for the link would push the recommendation down here, so the link is an icon at the end of the title's line.
const phoneOrTouchScreen = "@media (max-width: 599.95px), (pointer: coarse), (hover: none)"
// A card this wide has room for the author beside the text.
const wideCard = "@container (min-width: 50rem)"
// The link's target on a phone. It reaches past the line into the card's padding, and takes no height.
const phoneTarget = { flex: "none", width: "44px", height: "44px", margin: "-12px -12px -12px auto" }

const Recommendation: FC<
  PropsWithChildren<{
    id?: string
    profileImage: string
    name: string
    title: string
    company: string
    linkedIn?: string
    // The page's address names this card.
    linked?: boolean
    // Where a press anywhere on the card leads. Without it the card is no link.
    href?: string
  }>
> = ({ id, profileImage, name, title, children, company, linkedIn, linked, href }) => (
  <Card
    id={id}
    data-recommendation=""
    data-linked={linked || undefined}
    // The list places the card before React reads it.
    suppressHydrationWarning
    className={cardWithDepth}
    sx={{
      ...narrowCardPadding,
      containerType: "inline-size",
      // Room for the ring's top edge below the sticky header.
      scrollMarginTop: "8px",
      // An outline also shows with forced colors, and leaves the card's shadow alone.
      "&[data-linked]": { outline: "3px solid #b85c38" },
      ...(href && {
        ...cardLift("[data-card-link]"),
        // The link covers the card and draws no ring of its own. The name shows it, as a post card's title does.
        "&:has([data-card-link]:focus-visible) h3": { outline: "3px solid #b85c38", outlineOffset: "2px" },
      }),
    }}
  >
    {href && (
      <Link
        component={RemixLink}
        to={href}
        // The page it opens gives the focus to the name in the card.
        state={{ focusName: true }}
        data-card-link=""
        underline="none"
        sx={{ position: "absolute", inset: 0, borderRadius: "inherit", "&:focus-visible": { outline: "none" } }}
      >
        <span style={visuallyHidden}>{name}’s recommendation</span>
      </Link>
    )}
    {/* The LinkedIn target reaches below the title's line, and no words may lie under it. */}
    <Box sx={{ display: "flex", flexDirection: "column", gap: 1.5, [wideCard]: { flexDirection: "row", gap: 3 } }}>
      <Box
        data-author=""
        sx={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "flex-start",
          columnGap: 2,
          rowGap: 1,
          // Room around the author's line when it is stuck, without moving anything at rest.
          marginBlock: "-8px",
          paddingBlock: "8px",
          // A press passes through the author's line to the card's link below it.
          ...(href && { pointerEvents: "none", "& a": { pointerEvents: "auto" } }),
          [wideCard]: { flex: "0 0 19rem", alignSelf: "flex-start" },
          // Not in a low window, such as a phone on its side, and not with large text: it would cover too much.
          "@media screen and (min-height: 32em)": {
            position: "sticky",
            top: STICKY_HEADER_HEIGHT,
            zIndex: 1,
            backgroundColor: "background.surface",
            // The text fades out as it goes under.
            "&::after": {
              content: '""',
              position: "absolute",
              top: "100%",
              left: 0,
              right: 0,
              // No taller than keeps it off the first line at rest.
              height: "8px",
              background: "linear-gradient(var(--joy-palette-background-surface), transparent)",
              pointerEvents: "none",
            },
            "[data-large-text] &": { position: "static", "&::after": { display: "none" } },
          },
        }}
      >
        <Avatar
          alt={name}
          src={profileImage}
          slotProps={{ img: { loading: "lazy", width: 56, height: 56 } }}
          sx={(theme) => ({
            width: 56,
            height: 56,
            [theme.breakpoints.down("sm")]: { width: 45, height: 45 },
          })}
          variant="plain"
        />
        {/* With large text the photo takes a line of its own, so that the name keeps the card's whole width. */}
        <Stack direction="column" spacing={0.25} alignItems="flex-start" sx={{ flex: "1 1 11rem", minWidth: 0, textAlign: "left", overflowWrap: "break-word" }}>
          <Typography level="h3" fontSize="lg" sx={{ maxWidth: "100%" }}>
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
          <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", columnGap: 2, rowGap: 0.5, alignSelf: "stretch", [phoneOrTouchScreen]: { flexWrap: "nowrap", columnGap: 0.5 } }}>
            <Typography level="body-sm" sx={{ minWidth: 0 }}>
              {title}
            </Typography>
            {linkedIn ? (
              <Link
                href={linkedIn}
                target="_blank"
                rel="noopener noreferrer"
                level="body-sm"
                aria-label={`${name} on LinkedIn (opens in a new tab)`}
                startDecorator={<FaLinkedin aria-hidden />}
                sx={{
                  color: "primary.plainColor",
                  [phoneOrTouchScreen]: {
                    ...phoneTarget,
                    justifyContent: "center",
                    "& .MuiLink-startDecorator": { margin: 0, fontSize: "20px" },
                  },
                }}
              >
                <Box component="span" sx={{ [phoneOrTouchScreen]: { display: "none" } }}>
                  LinkedIn
                </Box>
              </Link>
            ) : (
              // The same room without a link, so that the title wraps the same.
              <Box aria-hidden sx={{ display: "none", [phoneOrTouchScreen]: { display: "block", ...phoneTarget } }} />
            )}
          </Box>
        </Stack>
      </Box>
      {/* The fallback keeps the text, and so the cards below, nearly still when the font arrives. */}
      <Box sx={{ minWidth: 0, textAlign: "left", overflowWrap: "break-word", "& .MuiTypography-root": { fontFamily: 'Lato, "Lato Fallback", sans-serif' }, "& > :not(:last-of-type)": { marginBottom: 2 } }}>{children}</Box>
    </Box>
  </Card>
)

export default Recommendation
