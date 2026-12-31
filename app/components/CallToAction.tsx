import Button from "@mui/joy/Button"
import Stack from "@mui/joy/Stack"
import { Link as RemixLink } from "react-router"
import { FC, MouseEventHandler } from "react"
import { resumeHref } from "../libs/resume"
import MenuButton from "./palette/MenuButton"

const CONNECT_PATH = "/connect-with-me"

// The buttons that end a page's header: Menu, and beside it from tablets up one
// link. On /connect-with-me itself that link offers the resume instead of a link
// back to the same page. Menu comes last, because the sticky header appears once
// it has scrolled away.
const CallToAction: FC<{
  variant?: "default" | "connect"
  primaryTitle?: string
  primaryAction?: string | MouseEventHandler
}> = ({ variant = "default", primaryTitle, primaryAction }) => {
  const primaryProps = () => {
    if (primaryAction) {
      return typeof primaryAction === "string" ? { component: RemixLink, to: primaryAction, children: primaryTitle } : { onClick: primaryAction, children: primaryTitle }
    }
    // A plain anchor, so the browser handles the PDF itself.
    if (variant === "connect") return { component: "a", href: resumeHref, target: "_blank", rel: "noopener noreferrer", children: "View Resume" }
    return { component: RemixLink, to: CONNECT_PATH, children: "Connect / Resume" }
  }

  return (
    <Stack direction={{ xs: "column", sm: "row" }} alignItems={{ xs: "stretch", sm: "center" }} justifyContent="center" flexWrap="wrap" sx={{ mt: 2, gap: 2 }}>
      <Button size="lg" {...(primaryProps() as object)} sx={{ display: { xs: "none", sm: "inline-flex" } }} />
      <MenuButton data-page-menu="" />
    </Stack>
  )
}

export default CallToAction
