// Which devices Apple lets add a Wallet card from a web page, as far as a
// browser can tell: an iPhone or a Mac.
type WalletDevice = "iphone" | "mac"

// Instagram's and Facebook's built-in browsers name Safari too, beside a mark of their own.
const META_APP = /IABMV\/|FBAN\/|FBAV\/|\bInstagram\b/

const walletDevice = (): WalletDevice | undefined => {
  const { userAgent } = navigator
  // An app's built-in browser usually leaves Safari out of its name, and may not open the card.
  if (/\biPhone\b/.test(userAgent)) return userAgent.includes("Safari/") && !META_APP.test(userAgent) ? "iphone" : undefined
  // An iPad can name itself a Macintosh, but only iOS and iPadOS have this property.
  // Not touch points: there are Macs with touchscreens.
  return userAgent.includes("Macintosh") && !CSS.supports("-webkit-touch-callout", "none") ? "mac" : undefined
}

export { walletDevice }
export type { WalletDevice }
