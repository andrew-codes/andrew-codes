import { useSyncExternalStore } from "react"

const subscribe = () => () => {}

// Empty in the prerendered page, which cannot know the visitor's keyboard.
const useShortcutName = () =>
  useSyncExternalStore(
    subscribe,
    () => (/Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent) ? "⌘K" : "Ctrl K"),
    () => "",
  )

export default useShortcutName
