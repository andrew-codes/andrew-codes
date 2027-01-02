import ChevronRightIcon from "@mui/icons-material/ChevronRight"
import CloseIcon from "@mui/icons-material/Close"
import SearchIcon from "@mui/icons-material/Search"
import Box from "@mui/joy/Box"
import posthog from "posthog-js"
import { Fragment, useEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent, type MouseEvent, type PointerEvent } from "react"
import { Link as RemixLink, useLocation, useMatches } from "react-router"
import { contactCard } from "../../data/profile"
import { walletCard } from "../../data/wallet-card"
import { describeStep, groupsFor, listsWallet, needsFile, pageKind, previewOf, type PageKind, type Row } from "../../libs/palette/model"
import { mark, snippet, toWords } from "../../libs/palette/search"
import focusRecommendation from "../../libs/recommendations/focus"
import { postAddress, type SharedPost } from "../../libs/share"
import { removeTrailingSlash } from "../../libs/utils"
import { walletDevice } from "../../libs/wallet-device"
import { ConnectIntro, ConnectPane, WalletNote } from "./Connect"
import { PALETTE_ID, STEP_EVENT, anotherDialogIsOpen, byFinger, coarsePointer, forgetAskedConnect, loadSearchFile, openAskedConnect, openPalette, openedBy, useSearchFile } from "./controller"
import icons from "./icons"
import * as styles from "./styles"
import useShortcutName from "./useShortcutName"

const getPalette = () => document.getElementById(PALETTE_ID) as HTMLDialogElement | null

// Closing returns the focus to the button that opened the palette.
const closePalette = () => {
  const palette = getPalette()
  if (!palette?.open) return
  const from = openedBy().element
  palette.close()
  forgetAskedConnect()
  if (from?.isConnected) from.focus({ preventScroll: true })
}

const isPlainClick = (event: MouseEvent) => event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey

const focusQuietly = (element: HTMLElement) => {
  element.tabIndex = -1
  element.dataset.quietFocus = ""
  element.focus({ preventScroll: true })
}

// A new page is announced by its heading: the article's title on a post, else the page's first.
const focusHeading = () => {
  const heading = document.querySelector<HTMLElement>("article h2") ?? document.querySelector<HTMLElement>("h1")
  if (heading) focusQuietly(heading)
}

// A result can name one entry of a page, such as a role of the resume. That entry is what was chosen.
const focusChosen = (hash: string) => {
  if (!hash) return focusHeading()
  const entry = document.getElementById(hash.slice(1))
  if (entry?.matches("[data-entry]")) focusQuietly(entry)
  else focusRecommendation(hash)
}

const Marked = ({ text, words }: { text: string; words: string[] }) => <>{mark(text, words).map(({ text: part, hit }, index) => (hit ? <mark key={index}>{part}</mark> : part))}</>

const counted = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`

type Chosen = { onNavigate: () => void; onCopy: (address: string) => void; onShare: (data: ShareData) => void }

type StackedStep = { scope: string; query: string; selected: number }

const rootStep: StackedStep = { scope: "", query: "", selected: 0 }

// What the palette shows once the page's scripts run and it is open.
const PaletteBody = ({ onCard, page, post, onNavigate, onCopy, onShare }: Chosen & { onCard: boolean; page: PageKind | undefined; post: SharedPost | undefined }) => {
  const search = useSearchFile()
  const file = search.status === "ready" ? search.file : undefined
  const shortcutName = useShortcutName()
  const [wallet] = useState(walletDevice)
  const [touch] = useState(() => openedBy().touch ?? coarsePointer())
  // A computer's own share sheet is left alone.
  const [shareSheet] = useState(() => coarsePointer() && typeof navigator.share === "function")
  // Opened straight into Connect or Share, the way back is still the whole Menu.
  const [steps, setSteps] = useState<StackedStep[]>(() => {
    const scope = openedBy().scope
    return scope ? [rootStep, { ...rootStep, scope }] : [rootStep]
  })
  const [query, setQuery] = useState("")
  const [selected, setSelected] = useState(0)
  // A live status is meant for changes. Opened straight into a step, it starts empty and is filled after it has mounted.
  const [entered, setEntered] = useState(() => !openedBy().scope)
  const input = useRef<HTMLInputElement>(null)
  // Holds the focus where the input must not, inside what listens for keys.
  const body = useRef<HTMLDivElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const under = useRef<HTMLDivElement>(null)
  const followSelection = useRef(false)

  const step = steps[steps.length - 1]
  const words = toWords(query)
  const groups = groupsFor(step, query, { file, touch, shortcutName, page, post, shareSheet, wallet })
  const rows = groups.flatMap((group) => group.rows)
  const at = Math.min(selected, Math.max(0, rows.length - 1))
  const current = rows[at]
  const description = describeStep(step.scope, file)
  const preview = previewOf(step.scope, file)
  const connecting = step.scope === "connect"
  // Only the whole-site search and the steps that list the site's content wait for the file.
  const waiting = !file && (step.scope ? needsFile(step.scope) : words.length > 0)

  useEffect(() => {
    if (!connecting) loadSearchFile()
  }, [connecting])

  useEffect(() => {
    if (connecting) posthog.capture("connect_opened")
  }, [connecting])

  useEffect(() => {
    if (entered) return
    const timer = setTimeout(() => setEntered(true), 500)
    return () => clearTimeout(timer)
  }, [entered])

  // Each link used in Connect is counted by its name. What is typed is never sent.
  const countLink = (event: MouseEvent) => {
    const link = connecting && event.button < 2 ? (event.target as Element).closest("a[href]") : null
    if (!link) return
    const name = link.getAttribute("data-link") ?? link.textContent
    posthog.capture("connect_link_used", { link: name })
  }

  // A finger that opened the palette did not ask for the keyboard, so the box is left for a tap.
  useEffect(() => {
    if (!touch || document.activeElement === input.current) input.current?.focus({ preventScroll: true })
    else body.current?.focus({ preventScroll: true })
  }, [steps.length, touch])

  // iPhone does not resize the page for its keyboard. The part of the window in view does shrink.
  useEffect(() => {
    const view = window.visualViewport
    const palette = getPalette()
    if (!view || !palette) return
    const follow = () => {
      palette.style.setProperty("--palette-height", `${view.height}px`)
      palette.style.setProperty("--palette-top", `${view.offsetTop}px`)
    }
    follow()
    view.addEventListener("resize", follow)
    view.addEventListener("scroll", follow)
    return () => {
      view.removeEventListener("resize", follow)
      view.removeEventListener("scroll", follow)
    }
  }, [])

  // The page behind stays where it was. A scrollbar that takes up space keeps its room, so nothing shifts.
  useEffect(() => {
    const { style, clientWidth } = document.documentElement
    const before = { overflow: style.overflow, scrollbarGutter: style.scrollbarGutter }
    if (window.innerWidth > clientWidth) style.scrollbarGutter = "stable"
    style.overflow = "hidden"
    return () => {
      Object.assign(style, before)
    }
  }, [])

  // The window and the text size decide which of the two scrolls.
  const scrollToTop = () => [list, under].forEach(({ current: area }) => area?.scrollTo({ top: 0 }))

  useEffect(() => {
    if (!followSelection.current) return
    followSelection.current = false
    if (at === 0) scrollToTop()
    else document.getElementById(`palette-option-${at}`)?.scrollIntoView({ block: "nearest" })
  }, [at])

  const type = (value: string) => {
    if (!step.scope && (value === "#" || value === "@")) {
      setQuery("")
      enter(value === "#" ? "topics" : "recommendations")
      return
    }
    setQuery(value)
    setSelected(0)
    scrollToTop()
  }

  const enter = (scope: string, keepQuery = false) => {
    setSteps([...steps.slice(0, -1), { ...step, query, selected: at }, { scope, query: "", selected: 0 }])
    if (!keepQuery) setQuery("")
    setSelected(0)
    scrollToTop()
  }

  useEffect(() => {
    const palette = getPalette()!
    const follow = () => {
      const { scope } = openedBy()
      if (scope && scope !== step.scope) enter(scope)
    }
    palette.addEventListener(STEP_EVENT, follow)
    return () => palette.removeEventListener(STEP_EVENT, follow)
  })

  const back = () => {
    if (steps.length < 2) {
      closePalette()
      return
    }
    const earlier = steps[steps.length - 2]
    setSteps(steps.slice(0, -1))
    setQuery(earlier.query)
    setSelected(earlier.selected)
    followSelection.current = true
  }

  const move = (by: number) => {
    if (rows.length === 0) return
    followSelection.current = true
    setSelected((at + by + rows.length) % rows.length)
  }

  const newTabFor = (row: Row) => row.newTab || (onCard && !row.download && row.href !== contactCard.path && row.href !== walletCard.path)

  const choose = (row: Row, event: MouseEvent) => {
    if (row.still) return
    if (row.scope && !row.href) {
      event.preventDefault()
      enter(row.scope, row.keepQuery)
      return
    }
    if (row.native) {
      onShare(row.native)
      closePalette()
      return
    }
    if (row.copy) {
      onCopy(row.copy)
      closePalette()
      return
    }
    // A click that opens another tab or window leaves the palette as it is.
    if (!isPlainClick(event)) return
    const leaves = !row.document && !newTabFor(row)
    // Before the router moves on, so that going back does not open Connect again.
    if (leaves) forgetAskedConnect()
    // After the click has done its work: a link that is taken off the page before then goes nowhere.
    setTimeout(() => {
      if (leaves) {
        onNavigate()
        getPalette()?.close()
      } else {
        closePalette()
      }
    })
  }

  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.nativeEvent.isComposing) return
    const target = event.target as HTMLElement
    const inBox = target === input.current || target === body.current

    switch (event.key) {
      case "Escape":
        event.preventDefault()
        back()
        return
      case "ArrowDown":
      case "ArrowUp":
        event.preventDefault()
        move(event.key === "ArrowDown" ? 1 : -1)
        return
      case "Enter":
        // A focused button or link of its own does its own thing. The rows are chosen from the box.
        if (target.closest("button, a:not([role='option'])")) return
        event.preventDefault()
        document.getElementById(`palette-option-${at}`)?.click()
        return
      case "Tab": {
        event.preventDefault()
        if (!event.shiftKey && inBox && current?.scope) {
          enter(current.scope, current.keepQuery)
          return
        }
        const stops = Array.from(getPalette()!.querySelectorAll<HTMLElement>("input, button:not([tabindex='-1']), a[href]:not([tabindex='-1'])")).filter((stop) => stop.offsetParent !== null)
        // With large text the box is drawn under Close, which then comes first.
        const box = stops.indexOf(input.current!)
        if (stops[box + 1].getBoundingClientRect().bottom <= stops[box].getBoundingClientRect().top) stops.splice(box, 2, stops[box + 1], stops[box])
        const from = stops.indexOf(document.activeElement as HTMLElement)
        stops[(from + (event.shiftKey ? -1 : 1) + stops.length) % stops.length]?.focus()
        return
      }
      case "Backspace":
        if (target === input.current && !query && steps.length > 1) {
          event.preventDefault()
          back()
        }
        return
      default:
        if (event.key.length === 1 && !event.metaKey && !event.ctrlKey && target !== input.current && !(event.key === " " && target.closest("button"))) input.current?.focus()
    }
  }

  // A group that shows its best few counts all it found.
  const found = groups.reduce((total, group) => total + (group.found ?? group.rows.length), 0)

  let index = 0

  const linkProps = (row: Row) => {
    if (row.href === undefined) return { component: "div" as const }
    return {
      ...(row.document ? { component: "a" as const, href: row.href } : { component: RemixLink, to: row.href }),
      ...(newTabFor(row) && { target: "_blank", rel: "noopener noreferrer" }),
      ...(row.external && { rel: "noopener noreferrer" }),
      ...(row.download && { download: "" }),
      ...(connecting && { "data-link": row.title }),
      onClick: (event: MouseEvent) => choose(row, event),
    }
  }

  return (
    <Box ref={body} tabIndex={-1} sx={styles.box} onKeyDown={onKeyDown} onClickCapture={countLink} onAuxClickCapture={countLink}>
      <Box sx={[styles.top, steps.length > 1 && styles.topInStep]}>
        <Box component="span" sx={[styles.searchIcon, steps.length > 1 && styles.searchIconInStep]}>
          <SearchIcon aria-hidden />
        </Box>
        {steps.length > 1 && (
          <Box component="button" type="button" sx={styles.chip} aria-label={`Leave ${description.label}`} onClick={back}>
            <Box component="span" sx={{ overflow: "hidden", textOverflow: "ellipsis" }}>
              {description.label}
            </Box>
            {/* `sx` on a @mui/icons-material icon reads the Joy theme as a Material one, and throws. */}
            <CloseIcon aria-hidden style={{ fontSize: "min(1rem, 5vw)", flexShrink: 0 }} />
          </Box>
        )}
        <Box
          component="input"
          ref={input}
          type="text"
          role="combobox"
          aria-label={description.placeholder}
          aria-expanded="true"
          aria-autocomplete="list"
          aria-controls="palette-list"
          aria-activedescendant={current ? `palette-option-${at}` : undefined}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          enterKeyHint="go"
          placeholder={description.placeholder}
          value={query}
          onChange={(event) => type(event.currentTarget.value)}
          sx={[styles.input, steps.length > 1 && styles.inputInStep]}
        />
        <Box component="button" type="button" sx={styles.plainButton} aria-label="Close" onClick={closePalette}>
          <CloseIcon aria-hidden />
        </Box>
      </Box>

      <Box ref={under} sx={styles.under}>
        <Box sx={styles.middle}>
          <Box
            ref={list}
            sx={[styles.list, styles.listInUnder]}
            // The box keeps the focus while the mouse chooses.
            onMouseDown={(event: MouseEvent) => !touch && event.button === 0 && event.preventDefault()}
          >
            {connecting && words.length === 0 && <ConnectIntro />}
            <div role="listbox" id="palette-list" aria-label="Results">
              {groups.map((group, groupIndex) => (
                <div role="group" aria-labelledby={`palette-group-${groupIndex}`} key={group.name}>
                  <Box component="p" role="presentation" id={`palette-group-${groupIndex}`} sx={styles.groupName}>
                    {group.name}
                    {group.found !== undefined && <span>{group.found} found</span>}
                  </Box>
                  {group.rows.map((row) => {
                    const position = index++
                    const Icon = row.icon ? icons[row.icon] : undefined
                    const line = row.sub && (words.length > 0 || step.scope) ? snippet(row.title, row.sub, row.body ?? "", words) : ""
                    const isMore = row.keepQuery === true
                    return (
                      <Box
                        role="presentation"
                        key={row.key}
                        sx={styles.row}
                        data-selected={position === at || undefined}
                        onPointerMove={(event: PointerEvent) => event.pointerType === "mouse" && position !== at && setSelected(position)}
                      >
                        <Box
                          {...(linkProps(row) as object)}
                          role="option"
                          id={`palette-option-${position}`}
                          tabIndex={-1}
                          aria-selected={position === at}
                          aria-disabled={row.still || undefined}
                          data-more={isMore || undefined}
                          {...(row.href === undefined && { onClick: (event: MouseEvent) => choose(row, event) })}
                          sx={styles.option}
                        >
                          {Icon && <Icon aria-hidden />}
                          <Box component="span" sx={styles.optionText}>
                            <span>{isMore ? row.title : <Marked text={row.title} words={words} />}</span>
                            {line && (
                              <small data-whole={connecting || row.wholeSub || undefined}>
                                <Marked text={line} words={words} />
                              </small>
                            )}
                          </Box>
                          {row.side && (
                            <Box component="span" data-side="" sx={[{ ml: "auto", fontSize: "0.875rem", color: "#9e9b91" }, connecting && styles.handle]}>
                              {row.side}
                            </Box>
                          )}
                          {row.shortcut && !touch && (
                            <Box component="kbd" sx={styles.kbd}>
                              {row.shortcut}
                            </Box>
                          )}
                        </Box>
                        {row.scope && !isMore && (
                          <Box component="button" type="button" tabIndex={-1} sx={styles.into} aria-label={`${row.details ? "Details of" : "Go into"} ${row.title}`} onClick={() => enter(row.scope!)}>
                            {touch ? (
                              <ChevronRightIcon aria-hidden />
                            ) : (
                              <Box component="kbd" aria-hidden sx={styles.kbd}>
                                Tab
                              </Box>
                            )}
                          </Box>
                        )}
                      </Box>
                    )
                  })}
                </div>
              ))}
            </div>
            {waiting && search.status === "failed" ? (
              <Box component="p" sx={styles.note}>
                Search could not load.{" "}
                <Box
                  component="button"
                  type="button"
                  sx={{ ...styles.plainButton, display: "inline-grid", color: "#c97a58", px: 1 }}
                  onClick={(event: MouseEvent) => {
                    // The button goes away as the search loads, and would take the focus with it.
                    const tapped = touch && byFinger(event.nativeEvent as globalThis.PointerEvent)
                    ;(tapped ? body : input).current?.focus({ preventScroll: true })
                    loadSearchFile()
                  }}
                >
                  Try again
                </Box>
              </Box>
            ) : waiting ? (
              <Box component="p" sx={styles.note}>
                Loading search…
              </Box>
            ) : (
              rows.length === 0 && (
                <Box component="p" sx={styles.note}>
                  Nothing matches “{query.trim()}”{step.scope ? " here. Go back to search the whole site." : ". Try fewer or shorter words."}
                </Box>
              )
            )}
            {listsWallet(rows) && <WalletNote />}
          </Box>
          {connecting && <ConnectPane linkProps={linkProps} />}
          {preview && (
            <Box sx={styles.pane} data-palette-preview="">
              <p>{preview.title}</p>
              {preview.meta && <p>{preview.meta}</p>}
              {preview.paragraphs.map((paragraph) => (
                <p key={paragraph}>{paragraph}</p>
              ))}
            </Box>
          )}
        </Box>

        {!touch && (
          <Box sx={styles.foot}>
            <span>
              <Box component="kbd" sx={styles.kbd}>
                ↑↓
              </Box>
              move
            </span>
            <span>
              <Box component="kbd" sx={styles.kbd}>
                Enter
              </Box>
              {current?.href ? "open" : "choose"}
            </span>
            {connecting && (
              <>
                <span>
                  <Box component="kbd" sx={styles.kbd}>
                    Tab
                  </Box>
                  move focus
                </span>
                {!query && (
                  <span>
                    <Box component="kbd" sx={styles.kbd}>
                      ⌫
                    </Box>
                    back
                  </span>
                )}
              </>
            )}
            {current?.scope && (
              <span>
                <Box component="kbd" sx={styles.kbd}>
                  Tab
                </Box>
                {current.details ? "details" : "go in"}
              </span>
            )}
            <span>
              <Box component="kbd" sx={styles.kbd}>
                Esc
              </Box>
              {step.scope ? "back" : "close"}
            </span>
          </Box>
        )}
      </Box>

      <Box role="status" sx={styles.hidden}>
        {waiting || !entered ? "" : words.length === 0 ? `${connecting ? "Connect, " : ""}${counted(rows.length, "choice")}` : rows.length === 0 ? "No results" : counted(found, "result")}
      </Box>
    </Box>
  )
}

// What the prerendered page holds: the main pages as plain links, so Menu works
// before the page's scripts have run. On a post, the places to share it come first.
const PlainMenu = ({ onCard, post }: { onCard: boolean; post: SharedPost | undefined }) => {
  const context = { file: undefined, touch: false, shortcutName: "" }
  const pages = { name: post ? "Menu" : "", rows: groupsFor({ scope: "" }, "", context)[0].rows }
  // Only links work without scripts, so Copy link is left out.
  const places = post ? [{ name: "Share this post to", rows: groupsFor({ scope: "share" }, "", { ...context, post })[0].rows.filter((row) => row.href) }] : []
  return (
    <Box sx={styles.box}>
      <Box sx={styles.top}>
        <Box component="span" sx={{ flex: 1, color: "#f0ede4", fontWeight: 700 }}>
          Menu
        </Box>
        <Box component="button" type="button" sx={styles.plainButton} aria-label="Close" {...{ commandfor: PALETTE_ID, command: "close" }}>
          <CloseIcon aria-hidden />
        </Box>
      </Box>
      <Box sx={styles.list}>
        {[...places, pages].map(({ name, rows }) => (
          <Fragment key={name}>
            {name && (
              <Box component="p" sx={styles.groupName}>
                {name}
              </Box>
            )}
            <Box component="ul" aria-label={name || undefined} sx={{ listStyle: "none", m: 0, p: 0 }}>
              {rows.map(({ key, title, href, fallback, icon, newTab, external }) => {
                const Icon = icons[icon!]
                return (
                  <li key={key}>
                    <Box component="a" href={href ?? fallback} {...((newTab || onCard) && { target: "_blank" })} {...((newTab || onCard || external) && { rel: "noopener noreferrer" })} sx={styles.option}>
                      <Icon aria-hidden />
                      <Box component="span" sx={styles.optionText}>
                        {title}
                      </Box>
                    </Box>
                  </li>
                )
              })}
            </Box>
          </Fragment>
        ))}
      </Box>
    </Box>
  )
}

const subscribeToNothing = () => () => {}
const useHydrated = () =>
  useSyncExternalStore(
    subscribeToNothing,
    () => true,
    () => false,
  )

// The post on the page, from what its route loaded.
const useSharedPost = (): SharedPost | undefined => {
  const data = useMatches().find((match) => match.id === "routes/posts.$id")?.data as { slug?: string; frontmatter?: { title?: string } } | undefined
  return data?.slug ? { title: data.frontmatter?.title || "Post", url: postAddress(data.slug) } : undefined
}

const CommandPalette = () => {
  const post = useSharedPost()
  const location = useLocation()
  // What is chosen on the card page opens in a new tab, so the card stays open. Not the
  // contact file, the resume download or the Wallet card, which would leave an empty tab.
  const onCard = removeTrailingSlash(location.pathname) === "/connect"
  const hydrated = useHydrated()
  const [open, setOpen] = useState(false)
  const [message, setMessage] = useState("")
  const [hasPreview, setHasPreview] = useState(false)
  const toHeading = useRef(false)
  const down = useRef<EventTarget | null>(null)

  // The dialog can also be opened before this code runs, by `commandfor`.
  useEffect(() => {
    const palette = getPalette()!
    const follow = () => {
      setOpen(palette.open)
      setHasPreview(palette.querySelector("[data-palette-preview]") !== null)
    }
    follow()
    const observer = new MutationObserver(follow)
    observer.observe(palette, { attributes: true, attributeFilter: ["open"], childList: true, subtree: true })
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.shiftKey || event.altKey || event.key.toLowerCase() !== "k") return
      if (getPalette()?.open) {
        event.preventDefault()
        closePalette()
      } else if (!anotherDialogIsOpen()) {
        event.preventDefault()
        openPalette(document.activeElement as HTMLElement)
      }
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [])

  // An address ending in #connect asks for Connect. A change made in the address bar may reach no router.
  useEffect(() => {
    openAskedConnect()
    window.addEventListener("hashchange", openAskedConnect)
    return () => window.removeEventListener("hashchange", openAskedConnect)
  }, [])

  // The page that the scripts start on is not one that was chosen: a Menu opened while they loaded stays open.
  const address = `${location.key}${location.hash}`
  const shownAt = useRef(address)
  useEffect(() => {
    if (shownAt.current === address) return
    shownAt.current = address
    // After the click that chose the page has closed the palette.
    const timer = setTimeout(() => {
      if (window.location.hash === "#connect") {
        // An open Menu heard the change itself. Asking again could undo a step back made since.
        if (!getPalette()?.open) openAskedConnect()
        return
      }
      getPalette()?.close()
      if (toHeading.current) focusChosen(location.hash)
      toHeading.current = false
    })
    return () => clearTimeout(timer)
  }, [address, location.hash])

  useEffect(() => {
    if (!message) return
    const timer = setTimeout(() => setMessage(""), 3200)
    return () => clearTimeout(timer)
  }, [message])

  const copy = (address: string) => {
    navigator.clipboard.writeText(address).then(
      () => setMessage(`Copied ${address.replace(/^https?:\/\//, "")}`),
      () => setMessage("Could not copy the link"),
    )
  }

  const share = (data: ShareData) => {
    navigator.share(data).catch((error: unknown) => {
      // A reader who closes the sheet rejects this too, and needs no word about it.
      if ((error as Error | undefined)?.name !== "AbortError") setMessage("Could not share. Try Copy link or another place")
    })
  }

  return (
    <>
      <Box
        component="dialog"
        id={PALETTE_ID}
        aria-label="Menu"
        tabIndex={-1}
        // Words typed here stay out of analytics.
        className="ph-no-capture"
        data-preview={hasPreview || undefined}
        sx={styles.dialog}
        onCancel={forgetAskedConnect}
        onPointerDown={(event: PointerEvent) => {
          down.current = event.target
        }}
        onClick={(event: MouseEvent) => {
          // A drag that starts inside and ends outside is not a click outside.
          if (event.target === event.currentTarget && down.current === event.currentTarget) closePalette()
        }}
      >
        {hydrated && open ? <PaletteBody onCard={onCard} page={pageKind(location.pathname)} post={post} onCopy={copy} onShare={share} onNavigate={() => (toHeading.current = true)} /> : <PlainMenu onCard={onCard} post={post} />}
      </Box>
      <Box role="status" data-palette-message="" sx={styles.toast}>
        {message}
      </Box>
    </>
  )
}

export default CommandPalette
