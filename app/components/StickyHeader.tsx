import Box from "@mui/joy/Box"
import Link from "@mui/joy/Link"
import { useEffect, useState } from "react"
import { Link as RemixLink, useLocation } from "react-router"
import { profile } from "../data/profile"
import { removeTrailingSlash } from "../libs/utils"
import MenuButton from "./palette/MenuButton"

const STICKY_HEADER_HEIGHT = 56

// A nav and not a second header, which the page's own header is.
const StickyHeader = () => {
  const { pathname } = useLocation()
  // Kept with the page it was read on, so that a new page starts without the bar.
  const [scrolled, setScrolled] = useState({ pathname, past: false })
  const shown = scrolled.pathname === pathname && scrolled.past
  // Like every other button on /connect, the name leaves the card open.
  const newTab = removeTrailingSlash(pathname) === "/connect"

  useEffect(() => {
    const menu = document.querySelector("[data-page-menu]")
    if (!menu) return
    // The root box reaches far below the window, so the page's Menu button stops
    // intersecting it only by leaving at the top: also after a jump from below
    // the window straight past it.
    const observer = new IntersectionObserver(([entry]) => setScrolled({ pathname, past: !entry.isIntersecting }), { rootMargin: "0px 0px 1000000px 0px" })
    observer.observe(menu)
    return () => observer.disconnect()
  }, [pathname])

  return (
    <Box
      component="nav"
      aria-label="Sticky header"
      data-sticky-header=""
      data-shown={shown || undefined}
      inert={!shown}
      sx={{
        position: "fixed",
        top: 0,
        left: 0,
        right: 0,
        zIndex: 1000,
        height: STICKY_HEADER_HEIGHT,
        backgroundColor: "background.body",
        boxShadow: "0 1px 0 rgba(158, 155, 145, 0.28), 0 6px 16px rgba(0, 0, 0, 0.28)",
        visibility: "hidden",
        transform: "translateY(-110%)",
        transition: "transform 180ms cubic-bezier(.2,.7,.2,1), visibility 0s 180ms",
        "&[data-shown]": { visibility: "visible", transform: "none", transition: "transform 180ms cubic-bezier(.2,.7,.2,1), visibility 0s" },
        "@media (prefers-reduced-motion: reduce)": { transition: "none", "&[data-shown]": { transition: "none" } },
        "@media print": { display: "none" },
      }}
    >
      <Box sx={{ maxWidth: "1008px", height: "100%", mx: "auto", px: { xs: "min(24px, 4vw)", sm: 3 }, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 1 }}>
        <Link
          component={RemixLink}
          to="/"
          {...(newTab && { target: "_blank", rel: "noopener" })}
          underline="none"
          // The screen's width limits the text, so that the bar keeps its height and both ends at any text size.
          sx={{ fontFamily: "display", fontSize: "min(1.25rem, 6.5vw)", color: "#e2e0d8", whiteSpace: "nowrap", minHeight: 44 }}
        >
          {profile.displayName}
        </Link>
        {/* In the text's own size, which the screen limits: Joy gives the padding in rem, and sets the icon off from the edge by a share of it. */}
        <MenuButton sx={{ flexShrink: 0, height: 44, paddingInline: "1em", "--Button-gap": "0.5em", "& .MuiButton-startDecorator": { marginInlineStart: 0 }, fontSize: "min(1rem, 5vw)" }} />
      </Box>
    </Box>
  )
}

export default StickyHeader
export { STICKY_HEADER_HEIGHT }
