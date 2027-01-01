// Picks `count` of the places 0 to `of` - 1, each set equally likely, lowest first. All of them when there are no more than `count`.
// The home page also runs this function's own text before it is first drawn, so it must not use any name from outside itself.
const pickFeatured = (of: number, count: number, random: () => number = Math.random): number[] => {
  const places = Array.from({ length: of }, (_, place) => place)
  const taken = Math.min(count, of)
  for (let i = 0; i < taken; i++) {
    const j = i + Math.floor(random() * (of - i))
    const held = places[i]
    places[i] = places[j]
    places[j] = held
  }
  return places.slice(0, taken).sort((a, b) => a - b)
}

export default pickFeatured
