import Button from "@mui/joy/Button"
import Stack from "@mui/joy/Stack"
import { Link as RemixLink } from "react-router"
import { FC, MouseEventHandler } from "react"
import { connectLinkProps } from "./palette/controller"
import MenuButton from "./palette/MenuButton"

// Where Connect / Resume leads until the page's scripts run.
const CONNECT_PATH = "/connect"

// The buttons that end a page's header: Menu, and beside it from tablets up one
// link, which opens Connect. With `connectOnly` that link is outlined, for a page
// whose one filled button is elsewhere. Menu comes last, because the sticky header appears
// once it has scrolled away.
const CallToAction: FC<{
  primaryTitle?: string
  primaryAction?: string | MouseEventHandler
  connectOnly?: boolean
}> = ({ primaryTitle, primaryAction, connectOnly = false }) => {
  const primaryProps = () => {
    if (primaryAction) {
      return typeof primaryAction === "string" ? { component: RemixLink, to: primaryAction, children: primaryTitle } : { onClick: primaryAction, children: primaryTitle }
    }
    const look = connectOnly ? { children: "Connect with me", variant: "outlined", color: "neutral" } : { children: "Connect / Resume" }
    return { component: "a", href: CONNECT_PATH, ...look, ...connectLinkProps }
  }

  return (
    <Stack direction={{ xs: "column", sm: "row" }} alignItems={{ xs: "stretch", sm: "center" }} justifyContent="center" flexWrap="wrap" sx={{ mt: 2, gap: 2 }}>
      <Button size="lg" {...(primaryProps() as object)} sx={{ display: { xs: "none", sm: "inline-flex" } }} />
      <MenuButton data-page-menu="" />
    </Stack>
  )
}

export default CallToAction
