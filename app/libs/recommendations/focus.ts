// A recommendation chosen in Menu or from a home card takes the focus on its author's name. Its card has the ring.
const focusRecommendation = (hash: string) => {
  const name = document.getElementById(hash.slice(1))?.closest("[data-recommendation]")?.querySelector("h3")
  if (!name) return
  name.tabIndex = -1
  name.dataset.quietFocus = ""
  name.focus({ preventScroll: true })
}

export default focusRecommendation
