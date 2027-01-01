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
const watchColumns = (list: HTMLElement & { stopColumns?: () => void }, place: typeof placeColumns) => {
  // The page's first script leaves a watcher, which React's takes over from.
  list.stopColumns?.()
  const view = list.ownerDocument.defaultView!
  const root = list.ownerDocument.documentElement
  // Not `children`: before React loads, the prerendered page holds style tags between the cards.
  const cards = Array.from(list.children).filter((child): child is HTMLElement => child.tagName === "DIV")
  const sizes = () => cards.map((card) => `${card.offsetWidth}x${card.offsetHeight}`).join()
  let arranged = ""

  const arrange = () => {
    const linked = cards.find((card) => `#${card.id}` === view.location.hash)
    const before = linked?.getBoundingClientRect().top ?? 0
    // Where a link to the card puts it: below the sticky header, or as near as the end of the page allows.
    const stop = linked ? parseFloat(view.getComputedStyle(root).scrollPaddingTop) + parseFloat(view.getComputedStyle(linked).scrollMarginTop) : 0
    const atLink = linked !== undefined && (Math.abs(before - stop) < 2 || (view.scrollY > 0 && before > stop && view.scrollY + view.innerHeight >= root.scrollHeight - 2))

    list.removeAttribute("data-placed")
    // A media query cannot see this size, and an author's line covers too much at it.
    list.toggleAttribute("data-large-text", parseFloat(view.getComputedStyle(root).fontSize) >= 24)
    const style = view.getComputedStyle(list)
    if (style.gridTemplateColumns.split(" ").length === 2) {
      const { tops, height } = place(
        cards.map((card) => card.getBoundingClientRect().height),
        parseFloat(style.rowGap),
      )
      cards.forEach((card, index) => card.style.setProperty("--top", `${tops[index]}px`))
      list.style.setProperty("--height", `${height}px`)
      list.setAttribute("data-placed", "")
    }
    arranged = sizes()
    if (atLink) view.scrollBy({ top: linked.getBoundingClientRect().top - before, behavior: "instant" })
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
  arrange()
  observe()

  list.stopColumns = () => {
    view.cancelAnimationFrame(frame)
    observer.disconnect()
  }
  return list.stopColumns
}

export { placeColumns, watchColumns }
