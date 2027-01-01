// The public words and links of the business card, and the month they last
// changed. The Apple Wallet card (app/libs/wallet-card/pass.ts) and the Google
// Wallet pass (app/libs/google-wallet/pass.ts) both read them from here, so the
// two cannot say different things. Public fields only.
//
// The extensions let scripts load this under plain Node.
import { toAbsoluteUrl, toCanonicalUrl } from "../libs/meta.ts"
import { getSocialLink, profile } from "./profile.ts"

// Set to the current month in the same change whenever the card's details change.
const CARD_UPDATED = "January 2027"

// Read when called, not when loaded, so that it follows the profile.
const businessCard = () => {
  const linkedin = getSocialLink("linkedin")
  const github = getSocialLink("github")

  // Links show what they do rather than their address: the LinkedIn address
  // and the resume's file name spell a name the card does not use.
  const link = (key: string, label: string, url: string, words: string) => ({ key, label, url, words })

  return {
    name: profile.displayName,
    title: profile.currentRole.title,
    company: profile.currentRole.company,
    // Also what the QR code opens.
    pageUrl: toCanonicalUrl("/connect"),
    links: {
      website: link("website", "Start here", toCanonicalUrl("/connect"), "Contact and all my links"),
      linkedin: link("linkedin", linkedin.label, linkedin.url, linkedin.action),
      github: link("github", github.label, github.url, github.action),
      posts: link("posts", "Blog", toCanonicalUrl("/posts"), "Read my posts"),
      // The page, and the PDF, which also carries private contact details.
      resumePage: link("resume", "Resume", toCanonicalUrl("/resume"), "View my resume"),
      resumePdf: link("resume", "Resume", toAbsoluteUrl(profile.resumeUrl), "View my resume"),
    },
    updated: CARD_UPDATED,
  }
}

export { businessCard }
