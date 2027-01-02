import { useLayoutEffect } from "react"
import { useLocation } from "react-router"
import { readFragment } from "../libs/fragment"

// The history entry the browser made last, and where it put the page for it.
let made: { key: string; scrollY?: number } | undefined

// True only while an entry that the browser just made is drawn for the first time,
// and not when Back leads to it or after a reload.
const isNewHashEntry = (key: string) => made?.key === key

// React Router remembers how far each history entry was scrolled by the key in
// its state. When only the # part of the address changes outside the router, by
// typing or a plain link, the browser makes the entry, without a state. All such
// entries then share one key, so a new one is scrolled to where the last one was
// left, and not to the part of the page it names.
//
// Call it before the router starts: the router reads the key in a listener of its
// own, and Chrome and Firefox run the two in the order they were added.
const keyHashEntries = () => {
  let { scrollY } = window
  const note = () => {
    scrollY = window.scrollY
  }
  // A scroll event comes a frame late. `navigate` does not, but Safari leaves it
  // out for a typed address. The installed TypeScript has no type for it yet.
  window.addEventListener("scroll", note, { passive: true })
  ;(window as { navigation?: EventTarget }).navigation?.addEventListener("navigate", note)

  window.addEventListener("popstate", (event) => {
    if (window.history.state) return
    const leftAt = scrollY
    const landedAt = window.scrollY
    made = { key: Math.random().toString(36).slice(2) }
    // With no `idx` at all, the router would count its next entry as NaN.
    window.history.replaceState({ key: made.key, idx: null }, "")
    if (landedAt === leftAt) return
    // Firefox and Safari have already scrolled. The router saves where the page is
    // as the place to come back to, so it hears of the change with the page back
    // where the reader left it.
    event.stopImmediatePropagation()
    window.scrollTo({ top: leftAt, behavior: "instant" })
    window.dispatchEvent(new PopStateEvent("popstate", { state: window.history.state }))
    window.scrollTo({ top: landedAt, behavior: "instant" })
  })
}

// React Router goes to the top for a # that names no element. The browser knows
// better: it stays for #connect, and goes to the words of a link to a highlight.
// Goes after <ScrollRestoration>, so that its layout effect runs second.
const HashScroll = () => {
  const location = useLocation()

  useLayoutEffect(() => {
    if (made?.key === location.key) {
      if (!document.getElementById(readFragment(location.hash))) window.scrollTo({ top: made.scrollY, behavior: "instant" })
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
export { isNewHashEntry, keyHashEntries }
