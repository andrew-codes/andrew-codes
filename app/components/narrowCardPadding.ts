// A card's side padding is in rem, so enlarged text doubles it, and on a narrow phone a word is then left too little room.
// Text at the usual size keeps its full padding from 267px up.
const narrowCardPadding = { paddingInline: "min(var(--Card-padding), 6vw)" }

export default narrowCardPadding
