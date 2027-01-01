import { getSocialLink, profile } from "../../data/profile.ts"
import { walletCard } from "../../data/wallet-card.ts"
import { toAbsoluteUrl, toCanonicalUrl } from "../meta.ts"

const CARD_PAGE_URL = toCanonicalUrl("/connect")
const CARD_PAGE_WORDS = "Contact and all my links"

// The site's theme colors (app/theme.ts), in the only form a pass accepts.
const BACKGROUND = "rgb(26, 25, 23)"
const TEXT = "rgb(226, 224, 216)"
const LABEL = "rgb(158, 155, 145)"

type PassIdentity = { passTypeIdentifier: string; teamIdentifier: string }

const link = (key: string, label: string, url: string, words: string) => ({
  key,
  label,
  value: words,
  attributedValue: `<a href='${url}'>${words}</a>`,
})

const buildPass = ({ passTypeIdentifier, teamIdentifier }: PassIdentity) => {
  const { title, company } = profile.currentRole
  const linkedin = getSocialLink("linkedin")
  const github = getSocialLink("github")

  const name = { key: "name", value: profile.displayName }
  const role = { key: "title", label: "Title", value: title }
  const employer = { key: "company", label: "Company", value: company }
  // Links show what they do rather than their address: the LinkedIn address
  // and the resume's file name spell a name the card does not use.
  const backFields = [
    link("website", "Start here", CARD_PAGE_URL, CARD_PAGE_WORDS),
    link("linkedin", linkedin.label, linkedin.url, linkedin.action),
    link("github", github.label, github.url, github.action),
    link("posts", "Blog", toCanonicalUrl("/posts"), "Read my posts"),
    link("resume", "Resume", toAbsoluteUrl(profile.resumeUrl), "View my resume"),
    { key: "updated", label: "Card updated", value: "January 2027 (second update)" },
  ]

  return {
    formatVersion: 1,
    passTypeIdentifier,
    teamIdentifier,
    // Wallet replaces an installed card with a new one only when this matches.
    serialNumber: walletCard.serialNumber,
    webServiceURL: walletCard.webServiceURL,
    authenticationToken: walletCard.authenticationToken,
    organizationName: profile.displayName,
    description: `${profile.displayName}'s business card`,
    backgroundColor: BACKGROUND,
    foregroundColor: TEXT,
    labelColor: LABEL,
    barcodes: [{ format: "PKBarcodeFormatQR", message: CARD_PAGE_URL, messageEncoding: "iso-8859-1" }],
    // iOS 27 draws posterGeneric; earlier versions skip it and draw generic.
    // The name is drawn into this layout's picture (images.server.ts), so that
    // the company can caption the title. Wallet shows no caption over the bottom
    // row and only one line in it.
    posterGeneric: {
      primaryFields: [{ ...role, label: company }],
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
