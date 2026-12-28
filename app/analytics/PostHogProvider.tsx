import posthog from "posthog-js"
import { PostHogProvider } from "posthog-js/react"
import { FC, PropsWithChildren, useEffect } from "react"

const PHProvider: FC<PropsWithChildren<object>> = ({ children }) => {
  // In an effect because PostHog must never start while the site is prerendered.
  useEffect(() => {
    posthog.init("phc_7RJ0FZOHZHy4iaMte1XwyX7RqqqMudOq4Sv9g5fUvLC", {
      api_host: "/afph",
      defaults: "2026-01-30",
      person_profiles: "always",
    })
  }, [])

  // The provider wraps the page from the first render on. Adding it only after
  // mount changes the element type above the whole site, so React rebuilds every
  // DOM node just after load and the browser drops a click that is in progress.
  return <PostHogProvider client={posthog}>{children}</PostHogProvider>
}

export { PHProvider }
