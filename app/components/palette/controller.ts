// Opening the palette from any Menu button, and the file it searches.
import { useSyncExternalStore, type MouseEvent } from "react"
import { SEARCH_FILE_PATH, type SearchFile } from "../../libs/palette/types"

const PALETTE_ID = "command-palette"

let opener: { element: HTMLElement | null; touch: boolean } = { element: null, touch: false }

const palette = () => document.getElementById(PALETTE_ID) as HTMLDialogElement | null

const openPalette = (from: HTMLElement | null, pointerType?: string) => {
  const dialog = palette()
  if (!dialog || dialog.open) return
  const touch = pointerType ? pointerType !== "mouse" : window.matchMedia("(pointer: coarse)").matches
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
    openPalette(event.currentTarget, (event.nativeEvent as PointerEvent).pointerType || undefined)
  },
  onPointerEnter: loadSearchFile,
  onFocus: loadSearchFile,
}

export { PALETTE_ID, loadSearchFile, menuButtonProps, openPalette, openedBy, useSearchFile }
