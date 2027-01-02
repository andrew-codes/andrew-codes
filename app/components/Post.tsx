import Accordion from "@mui/joy/Accordion"
import AccordionDetails from "@mui/joy/AccordionDetails"
import AccordionSummary from "@mui/joy/AccordionSummary"
import MuiLink from "@mui/joy/Link"
import List from "@mui/joy/List"
import ListItem from "@mui/joy/ListItem"
import ListItemContent from "@mui/joy/ListItemContent"
import Modal, { modalClasses } from "@mui/joy/Modal"
import ModalClose from "@mui/joy/ModalClose"
import ModalDialog from "@mui/joy/ModalDialog"
import { useTheme } from "@mui/joy/styles"
import styled from "@mui/joy/styles/styled"
import Typography from "@mui/joy/Typography"
import { alpha } from "@mui/material/styles"
import { Link as RemixLink } from "react-router"
import { FC, FocusEvent, Fragment, MouseEvent, PropsWithChildren, ReactNode, RefCallback, useEffect, useRef, useState } from "react"

// Image (below) renders a block-level <div> wrapper for its full-bleed
// breakout positioning. MDX/remark still wraps a markdown paragraph that
// contains only an image - `![alt](src)` on its own line - in a <p>, and a
// <div> is not permitted inside <p> per the HTML5 content model. A browser
// parsing server-rendered HTML auto-closes the <p> before that <div>, so the
// DOM it builds doesn't match the tree React asked for, and hydration fails
// with a text/HTML structure mismatch. Any element whose children include an
// image needs to skip its normal wrapper and pass the image through as-is.
const hasImageChild = (children: PropsWithChildren<object>["children"]): boolean => {
  if (children == null) return false
  const nodes = Array.isArray(children) ? children : [children]
  return nodes.some((node: any) => !!node?.props?.src || hasImageChild(node?.props?.children))
}

// A block, because an element without a box, such as display: contents, cannot
// take the focus. The block is as wide as the text column, which is wider than
// the picture on a tablet and narrower on a desktop. So the picture and not the
// link takes the mouse and shows the focus ring.
const PictureLink = styled("a")(({ theme }) => ({
  display: "block",
  pointerEvents: "none",
  "& > *": {
    pointerEvents: "auto",
  },
  [theme.focus.selector]: {
    outline: "none",
    scrollMargin: theme.focus.default.scrollMargin,
    "& > *": {
      borderRadius: theme.radius.md,
      ...theme.focus.default,
    },
  },
}))

const Link: FC<PropsWithChildren<{ href: string }>> = (props) => {
  if (hasImageChild(props.children)) {
    return <PictureLink href={props.href}>{props.children}</PictureLink>
  }

  return (
    <MuiLink
      {...props}
      component={RemixLink}
      to={props.href}
      // Joy's own Typography and Table pass their text size on to a link. The table in an article is a plain one, and a link in it would get Joy's default size, body-md.
      level="inherit"
      sx={(theme) => ({
        textDecoration: "underline",
        // Joy's own value, inline-flex, makes the link one box. It then moves to the next line as a whole, and a line can break before the comma after it.
        display: "inline",
        [theme.focus.selector]: {
          // The site's focus ring would cover the comma after the link. It is transparent and not gone, because Windows contrast themes take the background away and draw the ring in a color of their own.
          outlineColor: "transparent",
          color: theme.vars.palette.background.body,
          backgroundColor: theme.vars.palette.neutral.plainColor,
          textDecorationColor: theme.focus.default.outlineColor,
          textDecorationThickness: "3px",
          // Puts the underline and the tails of letters on the background too.
          paddingBottom: "3px",
        },
      })}
    >
      {props.children}
    </MuiLink>
  )
}

const H2: FC<PropsWithChildren<object>> = (props) => {
  return (
    <Typography
      {...props}
      level="h2"
      fontSize="xl2"
      fontWeight={700}
      sx={{
        // Like the article's title, a word wider than the text column grows into the page's right margin, 24px, before it breaks.
        width: "min-content",
        minWidth: "100%",
        maxWidth: "calc(100% + 24px)",
        lineHeight: 1.3,
        marginTop: "3rem",
        marginBottom: "0.75rem",
        paddingBottom: "0.4rem",
        borderBottom: "2px solid",
        borderColor: "divider",
      }}
    />
  )
}
const H3: FC<PropsWithChildren<object>> = (props) => {
  return (
    <Typography
      {...props}
      level="h3"
      fontSize="lg"
      fontWeight={600}
      sx={{
        lineHeight: 1.3,
        marginTop: "2rem",
        marginBottom: "0.6rem",
        display: "flex",
        alignItems: "center",
        gap: "0.5rem",
      }}
    />
  )
}

const H4: FC<PropsWithChildren<object>> = (props) => {
  return <Typography {...props} level="h2" fontSize="xl" fontWeight={700} sx={{ lineHeight: 1.3, marginTop: "2rem", marginBottom: "0.6rem" }} />
}

// Where the browser knows cqw, a table is as wide as a picture, in the middle of the
// page. One that needs more room first grows to the right edge of the screen, and only
// then scrolls. cqw measures the box around every page (root.tsx), and unlike vw it
// leaves out the scrollbar.
const TableWrapper = styled("div")(({ theme }) => ({
  // For a browser without cqw: a table reaches at most 24px past the article, which is the page's side margin on a narrow screen. That never reaches the scrollbar, but the table can be narrower than a picture and scrolls sooner.
  "--half-width": "min(calc(min(50vw, 683px) - 3rem), calc(50% + 24px))",
  margin: "1.5rem 0 1.5rem calc(50% - var(--half-width))",
  width: "min-content",
  minWidth: "calc(2 * var(--half-width))",
  maxWidth: "calc(50% + var(--half-width) + 24px)",
  // Not a second maxWidth: with var() in it, such a browser would accept the value and then drop the limit.
  "@supports (width: 1cqw)": {
    "--half-width": "calc(min(50vw, 683px) - 3rem)",
    maxWidth: "calc(50cqw + var(--half-width))",
  },
  overflowX: "auto",
  // An edge glows while more of the table lies past it. The two glows stay at the edges of the box. Each has a cover in the page's color that moves with the table, and lies over the glow once the table ends there.
  // The first 16px of a cover hide a glow, and are as wide as a cell's padding. So the glow shows as soon as text is cut off, and it stays faint where only padding is.
  // A glow keeps 1px away from the edges of the box. On a screen scaled to 150%, for example, a browser can round a cover to one pixel less than the box, and a line of the glow would then show on every table.
  "--glow": "rgba(201, 122, 88, 0.6)",
  "--cover": "var(--joy-palette-background-body)",
  // Lies over the glow behind the headings. Their grey is too dark to read on all of it, and has 4.5:1 contrast on what is left. On the page itself it changes nothing.
  // Not color-mix(): Safari before 16.2 shows the glow and does not know that function.
  "--heading-cover": alpha(theme.palette.background.body, 0.65),
  background: `
    linear-gradient(to left, var(--cover) 16px, transparent) right / 24px 100% no-repeat local,
    linear-gradient(to right, var(--cover) 16px, transparent) left / 24px 100% no-repeat local,
    linear-gradient(to left, var(--glow), transparent) right 1px top 1px / 15px calc(100% - 2px) no-repeat scroll,
    linear-gradient(to right, var(--glow), transparent) left 1px top 1px / 15px calc(100% - 2px) no-repeat scroll
  `,
  // A scrollbar that takes up space, as on Linux and Windows, lies over the glows but not over their covers. The site's other scrollbars have a transparent track. Through one here, both glows would show all the time.
  scrollbarColor: `${theme.palette.text.tertiary} var(--cover)`,
  // Where a reader has set their own contrast colors, a browser removes every gradient unless the element opts out. The table inside takes the reader's colors as before.
  "@media (forced-colors: active)": {
    "--glow": "Highlight",
    "--cover": "Canvas",
    forcedColorAdjust: "none",
    scrollbarColor: "auto",
    "& > table": {
      forcedColorAdjust: "auto",
    },
  },
  // The page's color is not printed, so a cover would be a dark bar on white paper.
  "@media print": {
    "--glow": "transparent",
    "--cover": "transparent",
    "--heading-cover": "transparent",
  },
  "@media (max-width: 640px)": {
    marginLeft: 0,
    minWidth: "100%",
    maxWidth: "100%",
  },
}))

const Table = styled("table")({
  width: "100%",
  borderCollapse: "collapse",
  fontSize: "0.875rem",
  lineHeight: 1.6,

  "& thead": {
    background: "var(--heading-cover)",
  },

  "& thead th": {
    textAlign: "left",
    padding: "10px 16px",
    fontSize: "0.6875rem",
    fontWeight: 500,
    textTransform: "uppercase",
    letterSpacing: "0.06em",
    color: "#9e9b91",
    borderBottom: "1px solid #2e2b28",
    whiteSpace: "nowrap",
  },

  "& tbody tr > *": {
    textAlign: "left",
    padding: "12px 16px",
    color: "#e2e0d8",
    verticalAlign: "top",
    borderBottom: "0.5px solid #2a2724",
  },

  "& tbody tr:nth-child(even) > *": {
    background: "rgba(255, 255, 255, 0.03)",
  },

  "& tbody tr:hover > *": {
    background: "rgba(201, 122, 88, 0.06)",
  },

  "& tbody tr > :first-child": {
    color: "#f0ede4",
    fontWeight: 500,
    whiteSpace: "nowrap",
  },

  // On one line, an enlarged first column would fill a phone's screen and leave no room for the second.
  // An em is the browser's own text size here. The second condition is false for every screen until that size is above 16px.
  "@media (max-width: 18em) and (max-width: calc(1000em - 16000px))": {
    "& tbody tr > :first-child": {
      whiteSpace: "normal",
    },
  },
})

const Paragraph: FC<PropsWithChildren<object>> = (props) => {
  if (hasImageChild(props.children)) {
    return <>{props.children}</>
  }

  return (
    <Typography
      {...props}
      level="body-lg"
      sx={{
        lineHeight: 1.8,
        marginBottom: "1.5rem",
      }}
    />
  )
}

const StyledBlockquote = styled("blockquote")({
  position: "relative",
  margin: "1.5rem 0",
  padding: "0.75rem 1.25rem",
  background: "rgba(184, 92, 56, 0.15)",
  borderLeft: "3px solid #b85c38",
  borderRadius: "0 6px 6px 0",
  color: "#f0d4c4",

  "p:last-child": {
    marginBottom: "0 !important",
  },

  "&::before": {
    display: "none",
  },
})

// MDX always includes the raw whitespace around a blockquote's content as a
// leading/trailing string child, so `children.length > 1` is true even for a
// blockquote around a single paragraph - this renders each non-string child
// individually rather than trying to tell "one real child" apart from "more
// than one" by counting.
const renderBlockquoteChild = (child: any, key: number) => {
  // A blockquote whose only content is a list ("> - one\n> - two") must be
  // passed through as-is rather than unwrapped into Typography's <p> below:
  // a <ul>/<ol> is not valid content for a <p>, and nesting one there causes
  // the same class of hydration mismatch as the image-in-paragraph bug
  // above - the browser's parser auto-closes the <p> before the block
  // element, producing a DOM shape React didn't ask for. A paragraph
  // child's type is our Paragraph component (MDX substitutes `p` uniformly),
  // so this only affects genuinely non-paragraph block content.
  if (child?.type && child.type !== Paragraph) {
    return <Fragment key={key}>{child}</Fragment>
  }

  return <Typography key={key} {...child.props} level="body-md" sx={{ marginBottom: 3 }} />
}

const Blockquote: FC<PropsWithChildren<{ children: Array<{ props: Record<string, any> }> }>> = (props) => {
  if (props.children.length > 1) {
    return <StyledBlockquote>{props.children.filter((child: any) => typeof child !== "string").map(renderBlockquoteChild)}</StyledBlockquote>
  }

  const [child] = Array.isArray(props.children) ? props.children : [props.children]

  if ((child as any)?.type && (child as any).type !== Paragraph) {
    return <blockquote>{child as ReactNode}</blockquote>
  }

  return (
    <blockquote>
      <Typography {...props} level="body-md" sx={{ marginBottom: 3 }} />
    </blockquote>
  )
}

// Set --post-image-width on a surrounding element to size a picture in the article without changing its enlarged width.
const PICTURE_WIDTH = "calc(min(100vw, 1366px) - 6rem)"

const ImageWrapper = styled("div")({
  position: "relative",
  left: "50%",
  transform: "translateX(-50%)",
  width: `var(--post-image-width, ${PICTURE_WIDTH})`,
  margin: "1.5rem 0",
  "@media (max-width: 640px)": {
    width: "100%",
    left: "unset",
    transform: "none",
  },
})

// Lies over the picture so that its focus ring surrounds it. The mouse passes
// through to the picture, which a right-click can then still save or copy.
const EnlargeButton = styled("button")(({ theme }) => ({
  position: "absolute",
  inset: 0,
  padding: 0,
  border: "none",
  borderRadius: theme.radius.md,
  background: "none",
  pointerEvents: "none",
  userSelect: "none",
  [theme.focus.selector]: theme.focus.default,
}))

// A real text instead of an aria-label. Without one, the Orca screen reader fails
// in Chromium when the focus returns to the button, and says nothing.
const ButtonName = styled("span")({
  position: "absolute",
  width: 1,
  height: 1,
  overflow: "hidden",
  clipPath: "inset(50%)",
  whiteSpace: "nowrap",
})

// Keeps the close button in view while an opened picture scrolls.
const CloseButtonHolder = styled("div")({
  position: "sticky",
  top: 0,
  zIndex: 1,
  height: 0,
})

// Scrolling on past the end of a picture that is higher than the window must not move the page behind it.
// Set only for such a picture, because in Chrome it also stops the page behind a picture that fits.
const keepScrollInside: RefCallback<HTMLImageElement> = (opened) => {
  const modal = opened?.closest<HTMLElement>(`.${modalClasses.root}`)
  if (!opened || !modal) return
  const observer = new ResizeObserver(() => {
    modal.style.overscrollBehavior = modal.scrollHeight > modal.clientHeight ? "contain" : ""
  })
  observer.observe(modal)
  observer.observe(opened)
  return () => observer.disconnect()
}

const Image: FC<PropsWithChildren<{ src: string; alt: string }>> = (props) => {
  const theme = useTheme()
  const picture = useRef<HTMLImageElement>(null)
  const [isOpen, setIsOpen] = useState(false)
  // Width divided by height, unknown until the picture has loaded.
  const [ratio, setRatio] = useState<number>()
  // The picture or its button: the one that has the focus, or gets it back on closing.
  const [focused, setFocused] = useState<HTMLElement>()
  const [isLargeScreen, setIsLargeScreen] = useState(false)
  const [mounted, setMounted] = useState(false)
  const description = props.alt.trim()

  // Zooming the browser can make the window narrow while a picture is open or its
  // button has the focus. The button then stays until the focus leaves it.
  const hasButton = isLargeScreen || !!focused?.matches("button")
  const action = isLargeScreen ? "Enlarge picture" : "Window too narrow to enlarge picture"

  const readRatio = ({ naturalWidth, naturalHeight }: HTMLImageElement) => setRatio(naturalWidth / naturalHeight || undefined)

  const keepFocused = (event: FocusEvent<HTMLElement>) => setFocused(event.currentTarget)

  const enlarge = (event: MouseEvent<HTMLElement>) => {
    if (!isLargeScreen) return
    // A screen reader can click without moving the focus.
    setFocused(event.currentTarget)
    if (picture.current) readRatio(picture.current)
    setIsOpen(true)
  }

  const forgetFocused = (event: FocusEvent<HTMLElement>) => {
    // The opened picture takes the focus too, and so does another tab or window.
    // The browser gives it back when the person returns to this page.
    if (isOpen || document.activeElement === event.currentTarget) return
    setFocused(undefined)
  }

  useEffect(() => {
    if (!isOpen) return
    // The dialog's own way of returning the focus always scrolls to it. That
    // moves the page after a click on a picture that is partly out of view.
    // From the keyboard it is wanted: keys can scroll the page behind the dialog.
    const preventScroll = focused === picture.current
    return () => focused?.focus({ preventScroll })
  }, [isOpen, focused])

  useEffect(() => {
    // Intentional: `window.matchMedia` only exists client-side, so this mount
    // flag and the initial media-query state can only be read after mount -
    // triggering the one extra client-only render this rule normally warns
    // against.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMounted(true)
    // A picture inside a link follows the link instead of opening.
    if (picture.current?.closest("a")) return
    const mq = window.matchMedia("(min-width: 1024px)")
    setIsLargeScreen(mq.matches)
    const handler = (e: MediaQueryListEvent) => setIsLargeScreen(e.matches)
    mq.addEventListener("change", handler)
    return () => mq.removeEventListener("change", handler)
  }, [])

  return (
    <ImageWrapper>
      <img
        ref={picture}
        src={props.src}
        alt={props.alt}
        tabIndex={isLargeScreen || focused ? -1 : undefined}
        onClick={enlarge}
        onFocus={keepFocused}
        onBlur={forgetFocused}
        style={{
          width: "100%",
          height: "auto",
          display: "block",
          borderRadius: theme.radius.md,
          border: "4px solid rgba(0, 0, 0, 0.8)",
          boxShadow: "0 0 0.5rem rgba(0, 0, 0, 0.3)",
          cursor: isLargeScreen ? "zoom-in" : undefined,
          outline: "none",
        }}
      />
      {hasButton && (
        <EnlargeButton type="button" aria-disabled={!isLargeScreen} onClick={enlarge} onFocus={keepFocused} onBlur={forgetFocused}>
          <ButtonName>{description ? `${action}: ${description}` : action}</ButtonName>
        </EnlargeButton>
      )}
      {mounted && (
        <Modal
          open={isOpen}
          onClose={() => setIsOpen(false)}
          disableScrollLock
          disableRestoreFocus
          // A picture that is higher than the window on the post is so here too, and scrolls. Joy's
          // ModalOverflow does this as well, but it takes the focus from the dialog, which names the picture.
          sx={{ display: "flex", overflow: "auto" }}
        >
          <ModalDialog
            // ModalDialog's own label points at a DialogTitle, and there is none here.
            aria-labelledby={undefined}
            aria-label={description || "Enlarged picture"}
            layout="center"
            sx={{
              // In the flow, so that the window scrolls to both ends of the picture.
              position: "static",
              transform: "none",
              margin: "auto",
              maxHeight: "none",
              gap: 0,
              background: "transparent",
              border: "none",
              boxShadow: "none",
              p: 0,
            }}
          >
            <CloseButtonHolder>
              <ModalClose variant="solid" aria-label="Close" />
            </CloseButtonHolder>
            <img
              ref={keepScrollInside}
              src={props.src}
              alt={props.alt}
              onLoad={(event) => readRatio(event.currentTarget)}
              style={{
                minWidth: PICTURE_WIDTH,
                // 90% of the window's height as a width, because a maxHeight beside the minWidth would distort the picture. The 8px are its border.
                maxWidth: ratio ? `min(90vw, calc((90vh - 8px) * ${ratio} + 8px))` : "90vw",
                borderRadius: theme.radius.md,
                border: "4px solid rgba(0, 0, 0, 0.8)",
                boxShadow: "0 0 0.5rem rgba(0, 0, 0, 0.3)",
                filter: "drop-shadow(0 12px 24px rgba(0, 0, 0, 0.45))",
                display: "block",
              }}
            />
          </ModalDialog>
        </Modal>
      )}
    </ImageWrapper>
  )
}

const UnorderedList: FC<object> = (props: any) => {
  return (
    <List marker={"disc"} sx={{ marginBottom: props.root ? 2 : 0, marginTop: props.root ? -2 : 0 }}>
      {props.children
        .filter((child: any) => typeof child !== "string")
        .map((child: any, index: number) => {
          return (
            <ListItem key={index} nested={child.type !== "li"} {...child.props}>
              {child.type === "li" && (
                <ListItemContent>
                  <Typography level="body-md">{child.props.children}</Typography>
                </ListItemContent>
              )}
              {child.type === "ul" && <UnorderedList {...child.props.children.props} />}
              {child.type === "ul" && <OrderedList {...child.props.children.props} />}
            </ListItem>
          )
        })}
    </List>
  )
}
const OrderedList: FC<object> = (props: any) => {
  return (
    <List marker={"decimal"} sx={{ marginBottom: props.root ? 2 : 0 }}>
      {props.children
        .filter((child: any) => typeof child !== "string")
        .map((child: any, index: number) => {
          return (
            <ListItem key={index} nested={child.type !== "li"} {...child.props}>
              {child.type === "li" && (
                <ListItemContent>
                  <Typography level="body-md">{child.props.children}</Typography>
                </ListItemContent>
              )}
              {child.type === "ul" && <UnorderedList {...child.props.children.props} />}
              {child.type === "ul" && <OrderedList {...child.props.children.props} />}
            </ListItem>
          )
        })}
    </List>
  )
}

const TableContainer: FC<PropsWithChildren<object>> = ({ children }) => (
  <TableWrapper>
    <Table>{children}</Table>
  </TableWrapper>
)

const CollapsibleSection: FC<PropsWithChildren<{ title: string }>> = ({ title, children }) => {
  const [expanded, setExpanded] = useState(false)

  return (
    <Accordion
      expanded={expanded}
      onChange={(_, isExpanded) => setExpanded(isExpanded)}
      sx={{
        marginTop: "3rem",
        "--Accordion-padding": "0",
        border: "none",
        background: "transparent",
      }}
    >
      <AccordionSummary
        slotProps={{
          button: { sx: { flexWrap: "wrap", rowGap: 0 } },
          indicator: { sx: { marginLeft: "auto" } },
        }}
        sx={{
          fontSize: "var(--joy-fontSize-xl2)",
          fontWeight: 700,
          lineHeight: 1.3,
          paddingBottom: "0.4rem",
          paddingLeft: 0,
          paddingRight: 0,
          borderBottom: "2px solid",
          borderColor: "divider",
          marginBottom: "0.75rem",
          "--variant-plainColor": "var(--joy-palette-text-primary)",
          "--variant-plainHoverBg": "rgba(201, 122, 88, 0.06)",
          "--variant-plainHoverColor": "#c97a58",
          "--variant-plainActiveBg": "rgba(201, 122, 88, 0.1)",
          "--variant-plainActiveColor": "#c97a58",
        }}
      >
        {/* As narrow as its longest word, then grown to the free space. So the arrow stays beside the title, and takes its own line only where enlarged text leaves no room for both. */}
        <span style={{ width: "min-content", maxWidth: "100%", flexGrow: 1 }}>{title}</span>
      </AccordionSummary>
      <AccordionDetails sx={{ padding: 0 }}>{children}</AccordionDetails>
    </Accordion>
  )
}

export { Blockquote, CollapsibleSection, H2, H3, H4, Image, Link, OrderedList, Paragraph, TableContainer as Table, UnorderedList }
