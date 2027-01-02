const line = "1px solid rgba(158, 155, 145, 0.25)"
const soft = "#9e9b91"
const hot = "#c97a58"
const wide = "@media (min-width: 760px)"
const touchScreen = "@media (pointer: coarse)"

const focusRing = { "&:focus-visible": { outline: "3px solid #b85c38", outlineOffset: "-3px" } }
// Brighter, for what has a fill of its own, which leaves the usual ring too faint.
const brightFocusRing = { "&:focus-visible": { outline: "3px solid #e9a386", outlineOffset: "-3px" } }

const plainButton = {
  appearance: "none",
  border: 0,
  background: "transparent",
  color: soft,
  font: "inherit",
  cursor: "pointer",
  display: "grid",
  placeItems: "center",
  minWidth: 44,
  minHeight: 44,
  p: 0,
  borderRadius: "6px",
  flexShrink: 0,
  "&:hover": { color: "#ffffff" },
  ...focusRing,
} as const

const kbd = {
  font: "400 0.75rem/1 Lato, sans-serif",
  color: soft,
  border: "1px solid rgba(158, 155, 145, 0.4)",
  borderRadius: "4px",
  padding: "4px 6px",
  whiteSpace: "nowrap",
} as const

// The dialog holds only the box, so that a click on the dialog itself is a click outside.
const dialog = {
  position: "fixed",
  // Follows the part of the window that a phone's keyboard leaves in view, which the palette measures.
  top: "calc(var(--palette-top, 0px) + 12px)",
  left: 0,
  right: 0,
  bottom: "auto",
  margin: "0 auto",
  padding: 0,
  border: 0,
  background: "transparent",
  color: "text.primary",
  width: "calc(100% - 24px)",
  maxWidth: "672px",
  maxHeight: "calc(var(--palette-height, 100dvh) - 24px)",
  overflow: "hidden",
  outline: "none",
  fontFamily: "body",
  textAlign: "left",
  "&[open]": { display: "flex", flexDirection: "column" },
  "&::backdrop": { background: "rgba(8, 8, 7, 0.7)" },
  "@media (min-width: 600px)": {
    top: "calc(var(--palette-top, 0px) + 40px)",
    maxHeight: "calc(var(--palette-height, 100dvh) - 64px)",
  },
  [wide]: { "&[data-preview]": { maxWidth: "896px" } },
  "@media print": { display: "none !important" },
} as const

const box = {
  containerType: "inline-size",
  containerName: "palette",
  outline: "none",
  display: "flex",
  flexDirection: "column",
  minHeight: 0,
  overflow: "hidden",
  backgroundColor: "background.surface",
  border: "1px solid rgba(158, 155, 145, 0.45)",
  borderRadius: "12px",
  boxShadow: "0 24px 60px rgba(0, 0, 0, 0.55)",
} as const

// A 280px screen, or a wider one with large text: the scope chip leaves the box little room.
const cramped = "@container (max-width: 17rem)"

// Large text: the chip and the box no longer fit side by side, so the box goes under the chip and Close.
// At the usual text size this is narrower than a 280px screen leaves beside a scrollbar.
const stacked = "@container palette (max-width: calc(17rem - 38px))"

// A phone's palette, at any text size: the box inside it is this wide or less.
const phone = "@container (max-width: 36rem)"

const searchIcon = { display: "flex" } as const
const searchIconInStep = { [cramped]: { display: "none" } } as const

const top = { containerType: "inline-size", display: "flex", alignItems: "center", gap: 1, pl: 2, pr: 0.75, minHeight: 60, borderBottom: line, flexShrink: 0, color: soft }
const topInStep = { [stacked]: { display: "grid", gridTemplateColumns: "minmax(0, 1fr) auto", pt: 1, pb: 0.5 } } as const

const input = {
  flex: 1,
  minWidth: 0,
  width: "100%",
  height: 56,
  border: 0,
  outline: "none",
  background: "transparent",
  color: "#f0ede4",
  // At least 16px, or iPhone zooms in on the box.
  font: "400 max(16px, 1.125rem)/1.4 Lato, sans-serif",
  px: 1.75,
  py: 0,
  caretColor: hot,
  "&:focus-visible": { outline: "2px solid #b85c38", outlineOffset: "-6px", borderRadius: "10px" },
  // The ring moves out and the box widens into the gaps beside it, so the space inside the ring costs no typing room.
  [phone]: { px: "10px", mx: "-4px", "&:focus-visible": { outlineOffset: "-2px" } },
  textOverflow: "ellipsis",
  "&::placeholder": { color: soft, opacity: 1 },
} as const

// One line cannot wrap, so its text stops growing where "Filter links" fills it.
const inputInStep = {
  [stacked]: { order: 1, gridColumn: "1 / -1", width: "calc(100% + 10px)", height: "max(56px, 1.4em)", ml: "-10px", mr: 0, fontSize: "min(max(16px, 1.125rem), 20cqi)" },
} as const

const chip = {
  ...plainButton,
  ...brightFocusRing,
  display: "inline-flex",
  gap: 0.5,
  maxWidth: "45%",
  minWidth: 0,
  flexShrink: 1,
  px: 1,
  minHeight: 32,
  fontSize: "0.875rem",
  color: "#f3cdbd",
  background: "rgba(184, 92, 56, 0.3)",
  whiteSpace: "nowrap",
  [touchScreen]: { minHeight: 44 },
  [cramped]: { maxWidth: "34%" },
  [stacked]: { maxWidth: "100%", justifySelf: "start", fontSize: "min(0.875rem, 14.5cqi)", whiteSpace: "normal", overflowWrap: "anywhere", textAlign: "left" },
} as const

const scrolls = { overflowY: "auto", overscrollBehavior: "contain", scrollbarWidth: "thin" } as const

// Too short for the list between the header and the line of keys, which wraps the most in a narrow window.
const short = "@media (max-height: 12em), (max-width: 10em) and (max-height: 16em)"

// Under the header. In a window too short for large text, the list and the line of keys scroll as one.
const under = { display: "contents", [stacked]: { [short]: { display: "block", flex: "1 1 auto", minHeight: 0, ...scrolls } } } as const

const middle = { display: "flex", minHeight: 0, flex: "1 1 auto" }

const list = { flex: 1, minWidth: 0, pb: 1, pt: 0.5, ...scrolls } as const
const listInUnder = { [stacked]: { [short]: { overflowY: "visible" } } } as const

const groupName = {
  display: "flex",
  flexWrap: "wrap",
  justifyContent: "space-between",
  columnGap: 1,
  m: 0,
  px: 2,
  pt: 1.25,
  pb: 0.5,
  fontSize: "0.8125rem",
  fontWeight: 700,
  color: soft,
  "& span": { fontWeight: 400 },
} as const

const row = {
  display: "flex",
  alignItems: "stretch",
  boxShadow: "inset 3px 0 0 transparent",
  "&[data-selected]": { background: "#3a3836", boxShadow: "inset 3px 0 0 #b85c38" },
  "&[data-selected] > [role=option] > svg": { color: "#e9a386" },
  "&[data-selected] small, &[data-selected] [data-side], &[data-selected] kbd": { color: "#cfccc2" },
} as const

const option = {
  flex: 1,
  minWidth: 0,
  display: "flex",
  alignItems: "center",
  // With large text on a narrow screen the text at a row's end goes under the title, rather than breaking it.
  flexWrap: "wrap",
  gap: 1.5,
  minHeight: 44,
  py: 0.75,
  pl: 2,
  pr: 1.5,
  color: "inherit",
  textDecoration: "none",
  cursor: "pointer",
  ...focusRing,
  "& > svg": { color: soft, fontSize: "1.25rem", flexShrink: 0 },
  "&[aria-disabled]": { cursor: "default" },
  "&[data-more] > span": { color: hot },
} as const

const optionText = {
  flex: "1 1 5em",
  minWidth: 0,
  display: "flex",
  flexDirection: "column",
  lineHeight: 1.4,
  overflowWrap: "anywhere",
  "& small": {
    fontSize: "0.875rem",
    color: soft,
    display: "-webkit-box",
    WebkitLineClamp: "2",
    WebkitBoxOrient: "vertical",
    overflow: "hidden",
    "@media (min-width: 600px)": { WebkitLineClamp: "1" },
  },
  "& small[data-whole]": { display: "block" },
  "& mark": { background: "rgba(201, 138, 42, 0.28)", color: "#ffdf9f", borderRadius: "2px" },
} as const

const into = { ...plainButton, minWidth: 44, alignSelf: "center", mr: 0.75 } as const

const note = { px: 2, py: 2, color: soft, m: 0 } as const

// A column beside the list, where there is room for one.
const sidePane = {
  display: "none",
  width: "46%",
  flexShrink: 0,
  overflowY: "auto",
  px: 2.5,
  py: 2,
  borderLeft: line,
  fontSize: "0.9375rem",
  [wide]: { display: "block" },
} as const

const pane = {
  ...sidePane,
  "& p": { m: 0, mt: 1.25 },
  "& p:first-of-type": { mt: 0, fontSize: "1.125rem", fontWeight: 700 },
} as const

const softText = { m: 0, color: soft, fontSize: "0.875rem" } as const

const walletNote = { ...softText, px: 2, py: 0.5 } as const
// Tall enough to tap. The link's own pressed color is too faint on the palette's background.
const walletNoteLink = { display: "inline-flex", alignItems: "center", minHeight: 44, fontSize: "inherit", "&:active": { color: "#e9a386" } } as const

const who = { display: "flex", flexWrap: "wrap", alignItems: "center", gap: 2, overflowWrap: "anywhere" } as const
const portrait = { borderRadius: "50%", objectFit: "cover", border: "2px solid #b85c38", p: "2px", flexShrink: 0, maxWidth: "100%" } as const
const whoName = { m: 0, fontSize: "1.25rem", fontWeight: 700, color: "#f0ede4" } as const
const blurb = { m: 0, mt: 1.5, lineHeight: 1.5, fontSize: "0.9375rem", overflowWrap: "anywhere" } as const

const intro = { px: 2, pt: 1.5, pb: 1.5, borderBottom: line, [wide]: { display: "none" } } as const

const connectPane = { ...sidePane, py: 2.5, overflowWrap: "anywhere" } as const

// A row's handle in Connect. On a phone its line of text needs the room.
const handle = { "@media (max-width: 599.95px)": { display: "none" } } as const

// Cards for a computer only: a phone on its side, or a large one, is wide enough for the pane.
const highlights = { "@media (pointer: coarse)": { display: "none" } } as const

const paneLabel = { m: 0, mt: 2, mb: 1, fontSize: "0.8125rem", fontWeight: 700, color: soft } as const

const highlightList = { display: "flex", flexDirection: "column", gap: 1, listStyle: "none", m: 0, p: 0 } as const

const highlight = {
  display: "flex",
  flexWrap: "wrap",
  alignItems: "center",
  columnGap: 1.5,
  rowGap: 0.25,
  minHeight: 62,
  px: 1.75,
  py: 1.125,
  background: "#2b2a28",
  border: "1px solid rgba(158, 155, 145, 0.3)",
  borderRadius: "8px",
  lineHeight: 1.4,
  color: "#e2e0d8",
  textDecoration: "none",
  "&:hover": { background: "#33312e", borderColor: hot },
  ...brightFocusRing,
} as const

const figure = { minWidth: "5.75rem", fontSize: "1.375rem", fontWeight: 700, lineHeight: 1.2, color: "#e9a386", whiteSpace: "nowrap" } as const
const highlightText = { flex: "1 1 10em", minWidth: 0, fontSize: "0.875rem", color: "#cfccc2" } as const

const foot = {
  display: "flex",
  flexWrap: "wrap",
  columnGap: 2.25,
  rowGap: 0.75,
  px: 2,
  py: 1.125,
  borderTop: line,
  fontSize: "0.8125rem",
  color: soft,
  flexShrink: 0,
  "& span": { display: "inline-flex", alignItems: "center", gap: 0.625 },
}

const toast = {
  position: "fixed",
  left: 16,
  right: 16,
  bottom: 16,
  width: "fit-content",
  maxWidth: "calc(100% - 32px)",
  mx: "auto",
  px: 2,
  py: 1.25,
  borderRadius: "8px",
  background: "#f0ede4",
  color: "#1a1917",
  overflowWrap: "anywhere",
  zIndex: 1100,
  "&:empty": { display: "none" },
} as const

const hidden = { position: "absolute", top: 0, left: 0, width: 1, height: 1, overflow: "hidden", clipPath: "inset(50%)", whiteSpace: "nowrap" } as const

export {
  blurb,
  box,
  chip,
  connectPane,
  dialog,
  figure,
  foot,
  groupName,
  handle,
  hidden,
  highlight,
  highlightList,
  highlightText,
  highlights,
  input,
  inputInStep,
  into,
  intro,
  kbd,
  list,
  listInUnder,
  middle,
  note,
  option,
  optionText,
  pane,
  paneLabel,
  plainButton,
  portrait,
  row,
  searchIcon,
  searchIconInStep,
  softText,
  toast,
  top,
  topInStep,
  under,
  walletNote,
  walletNoteLink,
  who,
  whoName,
}
