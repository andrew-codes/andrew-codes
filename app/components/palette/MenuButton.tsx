import MenuIcon from "@mui/icons-material/Menu"
import Button, { type ButtonProps } from "@mui/joy/Button"
import Box from "@mui/joy/Box"
import type { FC } from "react"
import { menuButtonProps } from "./controller"
import useShortcutName from "./useShortcutName"

// The keys are of no use to a finger.
const noKeyboard = "@media (pointer: coarse), (hover: none)"

const MenuButton: FC<ButtonProps> = ({ sx, ...props }) => {
  const shortcut = useShortcutName()

  return (
    <Button
      type="button"
      variant="outlined"
      color="neutral"
      size="lg"
      // In the button's own text size, so that the bar's button still fits with large text.
      startDecorator={<MenuIcon aria-hidden style={{ fontSize: "1.25em" }} />}
      aria-keyshortcuts="Meta+K Control+K"
      sx={[{ minHeight: 44 }, ...(Array.isArray(sx) ? sx : [sx])]}
      {...menuButtonProps}
      {...props}
    >
      Menu
      {/* Its room is kept before the name of the keys is known, so the button does not grow once it is. */}
      <Box
        component="kbd"
        aria-hidden
        sx={{
          display: { xs: "none", sm: "inline-block" },
          [noKeyboard]: { display: "none" },
          visibility: shortcut ? "visible" : "hidden",
          minWidth: "3.5em",
          ml: 1,
          px: 0.75,
          font: "400 0.75rem/1.6 Lato, sans-serif",
          border: "1px solid rgba(158, 155, 145, 0.45)",
          borderRadius: "4px",
          opacity: 0.8,
        }}
      >
        {shortcut || "⌘K"}
      </Box>
    </Button>
  )
}

export default MenuButton
