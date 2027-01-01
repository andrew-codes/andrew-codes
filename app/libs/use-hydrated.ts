import { useSyncExternalStore } from "react"

const subscribeToNothing = () => () => {}

// False in the prerendered page, and until its scripts run.
const useHydrated = () =>
  useSyncExternalStore(
    subscribeToNothing,
    () => true,
    () => false,
  )

export default useHydrated
