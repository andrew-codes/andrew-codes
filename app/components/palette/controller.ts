// Opening the palette from any Menu button, and the file it searches.
import { useSyncExternalStore, type MouseEvent } from "react"
import { SEARCH_FILE_PATH, type SearchFile } from "../../libs/palette/types"

const PALETTE_ID = "command-palette"

// `touch` is unknown for a palette that `commandfor` opened before the scripts ran.
let opener: { element: HTMLElement | null; touch?: boolean } = { element: null }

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

const openPalette = (from: HTMLElement | null, touch = false) => {
  const dialog = palette()
  if (!dialog || dialog.open) return
  opener = { element: from, touch }
  loadSearchFile()
  dialog.showModal()
}

const openedBy = () => opener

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

export { PALETTE_ID, byFinger, coarsePointer, loadSearchFile, menuButtonProps, openPalette, openedBy, useSearchFile }
