import { keyboardInside, mouse } from "../theme"

// Only cards that open something move up. The link's press area keeps reaching down to where the card was, so a mouse on the bottom edge does not drop the card and raise it again.
const lift = { transform: "translateY(-3px)" }
const motion = "@media screen and (prefers-reduced-motion: no-preference)"

// `pressArea` selects what is stretched over the card.
const cardLift = (pressArea: string) => ({
  [motion]: {
    [mouse]: { "&:hover": { ...lift, [`& ${pressArea}`]: { bottom: "-3px" } } },
    [keyboardInside]: lift,
  },
})

export default cardLift
