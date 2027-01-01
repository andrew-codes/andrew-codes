// Opening the palette from any Menu button, and the file it searches.
import { useSyncExternalStore, type MouseEvent } from "react"
import { SEARCH_FILE_PATH, type SearchFile } from "../../libs/palette/types"

const PALETTE_ID = "command-palette"

// `touch` is unknown for a palette that `commandfor` opened before the scripts ran.
let opener: { element: HTMLElement | null; touch?: boolean; scope?: string } = { element: null }

// A page's address with this opens Connect.
const CONNECT_HASH = "#connect"

const palette = () => document.getElementById(PALETTE_ID) as HTMLDialogElement | null

const coarsePointer = () => window.matchMedia("(pointer: coarse)").matches

// Safari's engine can name a mouse on the click a finger made, so the press is believed before the click.
let pressedWith = ""
if (typeof window !== "undefined") window.addEventListener("pointerdown", (event) => (pressedWith = event.pointerType), true)

// A button pressed by a key clicks with no count. Some browsers name no pointer on a click.
const byFinger = (event: PointerEvent) => {
  if (event.detail === 0) return false
  const pointer = pressedWith || event.pointerType
  return pointer ? pointer !== "mouse" : coarsePointer()
}

// Tells a palette that is already open to go into the step now asked for.
const STEP_EVENT = "palette-step"

const openPalette = (from: HTMLElement | null, touch = false, scope?: string) => {
  const dialog = palette()
  if (!dialog) return
  if (dialog.open) {
    if (!scope) return
    opener = { ...opener, scope }
    dialog.dispatchEvent(new Event(STEP_EVENT))
    return
  }
  opener = { element: from, touch, scope }
  // Connect's links are all in the page's scripts, so it does not wait for the search.
  if (scope !== "connect") loadSearchFile()
  dialog.showModal()
}

const openedBy = () => opener

const anotherDialogIsOpen = () => document.querySelector(`dialog[open]:not(#${PALETTE_ID}), [role="dialog"], [role="alertdialog"], [aria-modal="true"]`) !== null

const openAskedConnect = () => {
  if (window.location.hash === CONNECT_HASH && !anotherDialogIsOpen()) openPalette(null, coarsePointer(), "connect")
}

// Connect, once closed, is no longer asked for. Not through the router, which would load the page's data again.
const forgetAskedConnect = () => {
  if (window.location.hash === CONNECT_HASH) window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search)
}

type SearchFileState = { status: "idle" | "loading" | "failed" } | { status: "ready"; file: SearchFile }

const idle: SearchFileState = { status: "idle" }
let state: SearchFileState = idle
const listeners = new Set<() => void>()

const setState = (next: SearchFileState) => {
  state = next
  listeners.forEach((listener) => listener())
}

// Fetched once, when someone first reaches for Menu. A failed fetch is tried again the next time.
const loadSearchFile = () => {
  if (state.status === "loading" || state.status === "ready") return
  setState({ status: "loading" })
  fetch(SEARCH_FILE_PATH)
    .then((response) => {
      if (!response.ok) throw new Error(`${SEARCH_FILE_PATH} answered ${response.status}`)
      return response.json()
    })
    .then((file: SearchFile) => setState({ status: "ready", file }))
    .catch(() => setState({ status: "failed" }))
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

const useSearchFile = () =>
  useSyncExternalStore(
    subscribe,
    () => state,
    () => idle,
  )

// For every button that opens the palette. `commandfor` opens the dialog before
// the page's scripts have run; once they have, the click is theirs, so that the
// palette knows which button and which pointer opened it, and browsers without
// `commandfor` open it too.
const menuButtonProps = {
  commandfor: PALETTE_ID,
  command: "show-modal",
  "aria-haspopup": "dialog" as const,
  onClick: (event: MouseEvent<HTMLElement>) => {
    event.preventDefault()
    openPalette(event.currentTarget, byFinger(event.nativeEvent as PointerEvent))
  },
  onPointerEnter: loadSearchFile,
  onFocus: loadSearchFile,
}

// For a post's Share button. Before the scripts run it opens the plain Menu, which lists the places first.
const shareButtonProps = {
  ...menuButtonProps,
  onClick: (event: MouseEvent<HTMLElement>) => {
    event.preventDefault()
    openPalette(event.currentTarget, byFinger(event.nativeEvent as PointerEvent), "share")
  },
}

// For a link that opens Connect once the page's scripts run. A click that asks for another tab follows the link.
const connectLinkProps = {
  "aria-haspopup": "dialog" as const,
  onClick: (event: MouseEvent<HTMLElement>) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    event.preventDefault()
    openPalette(event.currentTarget, byFinger(event.nativeEvent as PointerEvent), "connect")
  },
}

export { PALETTE_ID, STEP_EVENT, anotherDialogIsOpen, byFinger, coarsePointer, connectLinkProps, forgetAskedConnect, loadSearchFile, menuButtonProps, openAskedConnect, openPalette, openedBy, shareButtonProps, useSearchFile }
