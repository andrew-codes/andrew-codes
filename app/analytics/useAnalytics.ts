import posthog from "posthog-js"
import { useEffect } from "react"

// A hook and not a provider, because no component reads PostHog from React. A
// provider that is added around the site after mount makes React rebuild every
// page just after it loads, and the browser drops a click that is in progress.
const useAnalytics = () => {
  // In an effect because PostHog must never start while the site is prerendered.
  useEffect(() => {
    posthog.init("phc_7RJ0FZOHZHy4iaMte1XwyX7RqqqMudOq4Sv9g5fUvLC", {
      api_host: "/afph",
      defaults: "2026-01-30",
      person_profiles: "always",
    })
  }, [])
}

export { useAnalytics }
