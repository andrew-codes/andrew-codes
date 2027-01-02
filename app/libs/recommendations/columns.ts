// The two close columns of recommendation cards. The first, third and so on go
// left and the others right, each directly under the one before in its column.
// An odd last card spans both, below the longer column.
//
// The prerendered page runs both functions from their source, before React
// loads, so neither may use anything declared outside its own body.
const placeColumns = (heights: readonly number[], gap: number) => {
  const bottoms = [0, 0]
  const tops = heights.map((height, index) => {
    const wide = index % 2 === 0 && index === heights.length - 1
    const side = index % 2
    const top = wide ? Math.max(bottoms[0], bottoms[1]) : bottoms[side]
    bottoms[side] = top + height + gap
    return top
  })
  return { tops, height: Math.max(0, Math.max(bottoms[0], bottoms[1]) - gap) }
}

// Places the cards of `list` whenever CSS gives it two columns, and again when a
// card's size changes. With one column, and in print, the grid lays them out.
// `stopColumns` answers whether the reader was then where the browser or the
// site put them for the card that the address names, and before a new order, the
// position to keep.
type Held = { there: boolean; back?: number }
type Watched = HTMLElement & { stopColumns?: (reordering?: boolean) => Held }

const watchColumns = (list: Watched, place: typeof placeColumns) => {
  // The page's first script leaves a watcher, which React's takes over from.
  let carried = list.stopColumns?.()
  const view = list.ownerDocument.defaultView!
  const root = list.ownerDocument.documentElement
  // Only the cards: before React loads, the prerendered page holds style tags between them.
  const cards = Array.from(list.children).filter((child): child is HTMLElement => child.tagName === "DIV")
  const sizes = () => cards.map((card) => `${card.offsetWidth}x${card.offsetHeight}`).join()
  let arranged = ""

  // The card that the address names, and the scroll position a link to it leads
  // to: below the sticky header, or as near as the end of the page allows.
  const linked = () => cards.find((card) => `#${card.id}` === view.location.hash)
  const target = () => {
    const card = linked()
    if (!card) return
    const stop = parseFloat(view.getComputedStyle(root).scrollPaddingTop) + parseFloat(view.getComputedStyle(card).scrollMarginTop)
    const top = card.getBoundingClientRect().top + view.scrollY - stop
    return { hash: view.location.hash, top: Math.max(0, Math.min(top, root.scrollHeight - view.innerHeight)) }
  }
  // Where the link led when last seen: noted on each scroll and each placing,
  // before anything can move the card.
  let leads: ReturnType<typeof target>
  const note = () => void (leads = target())
  const atTheLink = () => leads !== undefined && leads.hash === view.location.hash && Math.abs(view.scrollY - leads.top) < 2
  // Where <ScrollRestoration> saved the reader before a reload, by its own key.
  const saved = (): number | undefined => {
    try {
      return JSON.parse(view.sessionStorage.getItem("react-router-scroll-positions")!)[view.history.state.key]
    } catch {
      return undefined
    }
  }

  const arrange = () => {
    // A reader still where the link led is brought there again. One who has scrolled on is not.
    const held = carried?.there || atTheLink()
    const back = carried?.back
    carried = undefined
    // A media query cannot see this size, and an author's line covers too much at it.
    list.toggleAttribute("data-large-text", parseFloat(view.getComputedStyle(root).fontSize) >= 24)
    const style = view.getComputedStyle(list)
    // CSS decides the columns. A placed card is as wide as a column of the grid, so its height can be read where it is.
    if (style.getPropertyValue("--columns").trim() === "2") {
      const { tops, height } = place(
        cards.map((card) => card.getBoundingClientRect().height),
        parseFloat(style.rowGap),
      )
      cards.forEach((card, index) => card.style.setProperty("--top", `${tops[index]}px`))
      list.style.setProperty("--height", `${height}px`)
      list.setAttribute("data-placed", "")
    } else list.removeAttribute("data-placed")
    arranged = sizes()
    if (held) {
      if (back === undefined) linked()?.scrollIntoView({ behavior: "instant" })
      else view.scrollTo({ top: back, behavior: "instant" })
    }
    note()
  }

  let frame = 0
  // Watching stops while the cards are placed, which can resize them. The browser reports that as a loop.
  const observer = new view.ResizeObserver(() => {
    if (sizes() === arranged) return
    observer.disconnect()
    arrange()
    frame = view.requestAnimationFrame(observe)
  })
  const observe = () => cards.forEach((card) => observer.observe(card))
  view.addEventListener("scroll", note, { passive: true })
  // Firefox can go to the linked card while the page still loads, before the cards are first placed.
  // A watcher before this one has already answered, from before a new order moved the cards.
  if (!carried) note()
  arrange()
  observe()

  // Asked once: a later call gets the first answer, from before the cards moved.
  let answer: Held | undefined
  list.stopColumns = (reordering) => {
    if (answer) return answer
    view.cancelAnimationFrame(frame)
    observer.disconnect()
    view.removeEventListener("scroll", note)
    // When a reload is then put in a new order, the browser's jump to the card can
    // override the saved position. A reader who has scrolled since is at neither.
    const back = reordering && linked() ? saved() : undefined
    return (answer = { there: atTheLink() || (back !== undefined && Math.abs(view.scrollY - back) < 2), back })
  }
  return () => void list.stopColumns!()
}

export { placeColumns, watchColumns }
export type { Watched }
