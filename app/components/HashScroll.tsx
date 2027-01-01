import { useLayoutEffect } from "react"
import { useLocation } from "react-router"

// The history entry the browser made last, and where it put the page for it.
let made: { key: string; scrollY?: number } | undefined

const namesElement = (hash: string) => {
  try {
    return document.getElementById(decodeURIComponent(hash.slice(1))) !== null
  } catch {
    return false
  }
}

// React Router remembers how far each history entry was scrolled by the key in
// its state. When only the # part of the address changes outside the router, by
// typing or a plain link, the browser makes the entry, without a state. All such
// entries then share one key, so a new one is scrolled to where the last one was
// left, and not to the part of the page it names.
//
// Call it before the router starts: the router reads the key in a listener of its
// own, and Chrome and Firefox run the two in the order they were added.
const keyHashEntries = () => {
  // Newer than the types of the installed TypeScript, and than some browsers.
  const { navigation } = window as { navigation?: EventTarget }
  let leftAt: number | undefined
  navigation?.addEventListener("navigate", (event) => {
    leftAt = (event as Event & { hashChange: boolean }).hashChange ? window.scrollY : undefined
  })
  window.addEventListener("popstate", () => {
    const top = leftAt
    leftAt = undefined
    if (window.history.state) return
    made = { key: Math.random().toString(36).slice(2) }
    // With no `idx` at all, the router would count its next entry as NaN.
    window.history.replaceState({ key: made.key, idx: null }, "")
    // Firefox has already gone to the element, and the router is about to save this
    // as the place to come back to. It then goes to the element itself.
    if (namesElement(window.location.hash)) window.scrollTo({ top, behavior: "instant" })
  })
}

// React Router goes to the top for a # that names no element. The browser knows
// better: it stays for #connect, and goes to the words of a link to a highlight.
// Goes after <ScrollRestoration>, so that its layout effect runs second.
const HashScroll = () => {
  const location = useLocation()

  useLayoutEffect(() => {
    if (made?.key === location.key) {
      if (!namesElement(location.hash)) window.scrollTo({ top: made.scrollY, behavior: "instant" })
      made = undefined
    }
    // For the next location, this runs before the router scrolls.
    return () => {
      if (made) made.scrollY = window.scrollY
    }
  }, [location])

  return null
}

export default HashScroll
export { keyHashEntries }
