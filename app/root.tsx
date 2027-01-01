import Box from "@mui/joy/Box"
import { CssVarsProvider } from "@mui/joy/styles"
import InitColorSchemeScript from "@mui/material/InitColorSchemeScript"
import { Links, Meta, Outlet, Scripts, ScrollRestoration } from "react-router"
import { type FC } from "react"
import { useAnalytics } from "./analytics/useAnalytics"
import Baseline from "./components/Baseline"
import CommandPalette from "./components/palette/CommandPalette"
import StickyHeader from "./components/StickyHeader"
import { feed, profile } from "./data/profile"
import { iPhoneAttribute, markIPhoneScript } from "./libs/iphone"
import theme from "./theme"

export function Layout({ children }: { children: React.ReactNode }) {
  return (
    // InitColorSchemeScript sets an attribute here before React starts, which React would report in development. This covers the attributes of <html> only, not what is inside.
    <html lang="en-US" {...iPhoneAttribute()} suppressHydrationWarning>
      <head>
        {/*
          Charset must be declared as a literal tag here, as the first child of
          <head>, rather than via a route's `meta` export. React Router's <Meta />
          only renders the *last matched route's* meta array (it does not merge
          route meta with parent meta unless a route explicitly re-includes it),
          so a charSet entry returned from this file's `meta` export gets silently
          dropped by every leaf route that defines its own `meta` (title, og:*,
          etc). Without an explicit charset - in neither the HTTP Content-Type
          header nor the HTML - browsers fall back to a locale-based guess (often
          windows-1252), which mangles multi-byte UTF-8 characters (em dashes,
          curly quotes) in the server-rendered HTML and causes a React hydration
          text mismatch once the client re-renders the correctly-decoded string.
        */}
        <meta charSet="utf-8" />
        <script dangerouslySetInnerHTML={{ __html: markIPhoneScript }} />
        <meta name="emotion-insertion-point" content="" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="keywords" content={`Software Engineer, ${profile.currentRole.title}, Tech Lead, Full Stack Developer, JavaScript, React, Node.js`} />
        <meta name="author" content="Andrew Smith" />
        {/* Description, canonical and og:* / article:* tags come from each route via buildMeta (app/libs/meta.ts). */}
        <Meta />
        <Links />
      </head>
      <body>
        {children}
        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  )
}

export const links = () => [
  { rel: "icon", href: "/images/favicon.ico" },
  { rel: "icon", type: "image/png", sizes: "32x32", href: "/images/favicon-32x32.png" },
  { rel: "icon", type: "image/png", sizes: "16x16", href: "/images/favicon-16x16.png" },
  { rel: "apple-touch-icon", sizes: "180x180", href: "/images/apple-touch-icon.png" },
  { rel: "alternate", type: "application/atom+xml", title: feed.title, href: feed.path },
  { rel: "preload", as: "font", type: "font/ttf", href: "/fonts/Lato-Regular.ttf", crossOrigin: "anonymous" },
  { rel: "preload", as: "font", type: "font/ttf", href: "/fonts/Lato-Bold.ttf", crossOrigin: "anonymous" },
  { rel: "preload", as: "font", type: "font/ttf", href: "/fonts/Lato-Black.ttf", crossOrigin: "anonymous" },
  { rel: "stylesheet", type: "text/css", href: "/css/fonts.css" },
  { rel: "stylesheet", type: "text/css", href: "/css/dracula.css", crossOrigin: "anonymous" },
]

const App: FC = () => {
  useAnalytics()

  return (
    <CssVarsProvider theme={theme}>
      <InitColorSchemeScript defaultMode="dark" />
      <Baseline>
        <StickyHeader />
        {/* As wide as the page without its scrollbar, which 100vw would include. Wide tables on a post measure the page by this box, in cqw. The box is not `body`, because older browsers place what is fixed to the window, such as an opened picture, inside such a box instead. */}
        <Box sx={{ containerType: "inline-size" }}>
          <Box
            sx={{
              [theme.breakpoints.down("lg")]: {
                margin: 0,
                padding: theme.spacing(4, 3),
              },
              [theme.breakpoints.up("lg")]: {
                margin: theme.spacing(2, "auto"),
                maxWidth: "960px",
                "@media print": {
                  margin: "0 auto",
                  maxWidth: "unset",
                },
              },
              "@media print": {
                margin: "0 auto",
                padding: 0,
              },
            }}
          >
            <Outlet />
          </Box>
        </Box>
        {/* Outside the box above, which would otherwise be what they are fixed to in older browsers. */}
        <CommandPalette />
      </Baseline>
    </CssVarsProvider>
  )
}

export default App
