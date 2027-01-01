import { businessCard } from "../../data/business-card.ts"
import { walletCard } from "../../data/wallet-card.ts"

// The site's theme colors (app/theme.ts), in the only form a pass accepts.
const BACKGROUND = "rgb(26, 25, 23)"
const TEXT = "rgb(226, 224, 216)"
const LABEL = "rgb(158, 155, 145)"

type PassIdentity = { passTypeIdentifier: string; teamIdentifier: string }

// Words only the Apple card shows after its update month, from the proof that an
// installed card updates. Take them out when the card's details next change.
const APPLE_NOTE = " (second update)"

const detail = ({ key, label, url, words }: { key: string; label: string; url: string; words: string }) => ({
  key,
  label,
  value: words,
  attributedValue: `<a href='${url}'>${words}</a>`,
})

const buildPass = ({ passTypeIdentifier, teamIdentifier }: PassIdentity) => {
  const card = businessCard()
  const { website, linkedin, github, posts, resumePdf } = card.links

  const name = { key: "name", value: card.name }
  const role = { key: "title", label: "Title", value: card.title }
  const employer = { key: "company", label: "Company", value: card.company }
  const backFields = [...[website, linkedin, github, posts, resumePdf].map(detail), { key: "updated", label: "Card updated", value: `${card.updated}${APPLE_NOTE}` }]

  return {
    formatVersion: 1,
    passTypeIdentifier,
    teamIdentifier,
    // Wallet replaces an installed card with a new one only when this matches.
    serialNumber: walletCard.serialNumber,
    webServiceURL: walletCard.webServiceURL,
    authenticationToken: walletCard.authenticationToken,
    organizationName: card.name,
    description: `${card.name}'s business card`,
    backgroundColor: BACKGROUND,
    foregroundColor: TEXT,
    labelColor: LABEL,
    barcodes: [{ format: "PKBarcodeFormatQR", message: card.pageUrl, messageEncoding: "iso-8859-1" }],
    // iOS 27 draws posterGeneric; earlier versions skip it and draw generic.
    // The name is drawn into this layout's picture (images.server.ts), so that
    // the company can caption the title. Wallet shows no caption over the bottom
    // row and only one line in it.
    posterGeneric: {
      primaryFields: [{ ...role, label: card.company }],
      // Words only: Wallet shows HTML there as its markup, and an address there
      // does not open when tapped. The links that do open are in the details.
      additionalInfoFields: [{ key: "connect", label: "Connect with me", value: "Tap ••• above, then Pass Details" }],
      backFields,
    },
    generic: {
      primaryFields: [name],
      secondaryFields: [employer],
      auxiliaryFields: [role],
      backFields,
    },
  }
}

export { buildPass }
export type { PassIdentity }
