import { extendTheme } from "@mui/joy/styles"

// A card is raised under a mouse, and while the keyboard is inside it. A tap does not count as a mouse, so it leaves no card raised.
const mouse = "@media (hover: hover) and (pointer: fine)"
const keyboardInside = "&:has(:focus-visible)"

// The light line around a card is what shows it on the dark page. A black shadow alone hardly does.
const restingShadow = "0 -1px 0 rgba(240, 237, 228, 0.12), 0 0 0 1px rgba(158, 155, 145, 0.17), 0 1px 2px rgba(0, 0, 0, 0.45), 0 6px 18px rgba(0, 0, 0, 0.5)"
const raisedShadow = "0 -1px 0 rgba(240, 237, 228, 0.27), 0 0 0 1px rgba(158, 155, 145, 0.39), 0 1px 2px rgba(0, 0, 0, 0.63), 0 13px 32px rgba(0, 0, 0, 0.7)"

// Post cards and recommendations ask for depth with this class. Other cards, such as around a post's text or a contact link, stay flat.
const cardWithDepth = "card-depth"
const cardDepth = {
  // Keeps what is stacked inside a card from cutting through a neighbor's shadow.
  isolation: "isolate",
  transition: "box-shadow 180ms, transform 180ms",
  "@media (prefers-reduced-motion: reduce)": { transition: "none" },
  "@media screen": {
    boxShadow: restingShadow,
    [mouse]: { "&:hover": { boxShadow: raisedShadow } },
    [keyboardInside]: { boxShadow: raisedShadow },
  },
  // The theme's tint behind a plain button leaves its usual color too faint on a card.
  "& .MuiButton-variantPlain:hover": { color: "#d08e70" },
} as const

const theme = extendTheme({
  colorSchemes: {
    dark: {
      palette: {
        primary: {
          plainColor: "#c97a58",
          solidBg: "#b85c38",
          // Darker, not lighter: white text on the lighter orange is too faint.
          solidHoverBg: "#a34f2f",
          solidActiveBg: "#8f4426",
          mainChannel: "210 70 4",
        },
        background: {
          body: "#1a1917",
          surface: "#222120",
          level1: "#1a1917",
        },
        neutral: {
          plainColor: "#ffffff",
          plainHoverBg: "rgba(201, 122, 88, 0.12)",
          outlinedColor: "#fff",
          outlinedHoverColor: "rgb(26, 25, 23)",
          outlinedHoverBg: "#ffffff",
          solidBg: "#222120",
          solidDisabledBg: "#B0B0B0",
        },
        text: {
          primary: "#e2e0d8",
          secondary: "#9e9b91",
          tertiary: "#f0ede4",
        },
      },
    },
    light: {
      palette: {
        primary: {
          plainColor: "#c97a58",
          solidBg: "#b85c38",
          solidHoverBg: "#a34f2f",
          solidActiveBg: "#8f4426",
        },
        background: {
          body: "#1a1917",
          surface: "#222120",
          level1: "#1a1917",
        },
        neutral: {
          plainColor: "#ffffff",
          plainHoverBg: "rgba(201, 122, 88, 0.12)",
          outlinedColor: "#fff",
          outlinedHoverColor: "rgb(26, 25, 23)",
          outlinedHoverBg: "#ffffff",
          solidBg: "#222120",
          solidDisabledBg: "#B0B0B0",
          outlinedBorder: "#9e9b91",
        },
        text: {
          primary: "#e2e0d8",
          secondary: "#f0ede4",
          tertiary: "#9e9b91",
        },
      },
    },
  },
  focus: {
    default: {
      outlineWidth: "3px",
      outlineColor: "#b85c38",
      // Tab scrolls the page only until the element with this margin is in view. The margin is exactly what the ring needs: its width, and Joy's gap around the element.
      // With less, the edge of the window cuts the ring. With more, it cuts the ring of a picture that only just fits the window.
      scrollMargin: "calc(3px + var(--focus-outline-offset, var(--joy-focus-thickness)))",
    },
  },
  fontFamily: {
    display: "Lato-Bold, sans-serif",
    body: "Lato, sans-serif",
  },
  typography: {},
  components: {
    JoyCard: {
      styleOverrides: {
        root: {
          border: "none",
          [`&.${cardWithDepth}`]: cardDepth,
        },
      },
    },
    JoyListItem: {
      styleOverrides: {
        root: {
          "&::marker": { color: "#ffffff" },
        },
      },
    },
    JoyLink: {
      styleOverrides: {
        root: {
          color: "#ffffff",
          textDecorationColor: "#c97a58",
          "&:hover": {
            color: "#c97a58",
          },
          // Not the darker orange, which is too faint to read on a card or a page.
          "&:active": {
            color: "#c97a58",
          },
        },
      },
    },
    JoyMenu: {
      styleOverrides: {
        root: {
          backgroundColor: "#222120",
          border: "1px solid #9e9b91",
          "--ListItem-minHeight": "48px",
          "--joy-palette-text-primary": "#e2e0d8",
          "--joy-palette-neutral-plainHoverBg": "#2e2c2b",
          "--joy-palette-neutral-plainActiveBg": "#3a3836",
        },
      },
    },
    JoyMenuItem: {
      styleOverrides: {
        root: {
          color: "#e2e0d8",
        },
      },
    },
    JoyButton: {
      styleOverrides: {
        root: ({ ownerState }) => ({
          boxShadow: "0 1px 0 0 rgba(27, 31, 35, 0.04)",
          transition: "80ms cubic-bezier(0.33, 1, 0.68, 1)",
          transitionProperty: "color,background-color,box-shadow,border-color",
          // neutral outlined: solid bg with dark text on hover, and on a press without hover, such as with Space (e.g. header CTA buttons)
          ...(ownerState.color === "neutral" &&
            ownerState.variant === "outlined" && {
              // Text and fill trade light for dark, so they switch at once: halfway through a fade both are the same grey.
              transitionProperty: "box-shadow,border-color",
              "&:active": { boxShadow: "none" },
              "&:hover, &:active": {
                backgroundColor: "#ffffff",
                color: "rgb(26, 25, 23)",
              },
            }),
          // plain variant (any color): warm orange tint on hover (e.g. "View All", "Read more" buttons)
          ...(ownerState.variant === "plain" && {
            "&:hover": {
              backgroundColor: "rgba(201, 122, 88, 0.12)",
              color: "#c97a58",
            },
            // Also for a press without hover, as on a touch screen, where Joy's own pressed fill is a light blue.
            "&:active": { color: "#d08e70", backgroundColor: "rgba(201, 122, 88, 0.16)" },
          }),
        }),
      },
    },
  },
})

export default theme
export { cardWithDepth, keyboardInside, mouse }
