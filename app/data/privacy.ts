// The words of the privacy page, which the site search reads too.
// Each statement describes what the code does. Keep them true when it changes:
// worker/src/wallet.ts, worker/src/wallet-signal.ts and wrangler.toml for the
// card, app/analytics for visits.
const privacySummary = "What this site keeps, and why."

const privacyTopics = [
  {
    title: "My card in Apple Wallet",
    paragraphs: [
      "If you add my card to Apple Wallet, your device sends this site two codes. One stands for your device. The other lets Apple deliver a message to it. I use them for one thing: to tell Wallet that my card changed, so it fetches the new copy. Beside them I keep which version of my card your device was last told about, or may have been given since, which version it was last sent a message about, and whether it has asked about that one.",
      "The codes do not tell me who you are. I do not keep your name, your address or a record of when your device asks for the card.",
      "When you remove the card, your device asks this site to delete both codes, and it does. Database backups hold them for up to 7 more days.",
      "To stop floods of fake requests, the site counts requests from each network address for about a minute. It does not store the address.",
    ],
  },
  {
    title: "Visits to this site",
    paragraphs: [
      "I use PostHog to see which pages people read, what they click and which errors they hit. It keeps a random ID in your browser, so a return visit counts as the same visitor. It also gets what a browser sends with any visit, such as its type, the page you came from and a network address.",
    ],
  },
]

export { privacySummary, privacyTopics }
