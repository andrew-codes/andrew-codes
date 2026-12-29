// Single source of truth for Andrew's public profile and social accounts.
// Read by the pages, the page header, MainNav, the contact file, and the site
// graph (app/libs/agent/site-graph.server.ts) that feeds the machine-readable
// endpoints. Public fields only - never add email, phone, or address, and
// keep `location` to the city.

import type { TopicSlug } from "./topics"

type SocialLink = {
  id: string
  label: string
  handle: string
  url: string
  description: string
  action: string
}

// The job held now. Everything on the site that names it reads it from here;
// app/data/resume.ts mirrors the resume PDF, and a test keeps the two agreeing.
const currentRole = { title: "Principal Software Engineer", company: "Atlassian" }

const profile = {
  name: "James Andrew Smith",
  displayName: "Andrew Smith",
  // One line, for places that have no separate field for the company.
  headline: `${currentRole.title} at ${currentRole.company}`,
  currentRole,
  bio: "I create robust, scalable applications and drive engineering teams.",
  url: "https://andrew.codes",
  image: "/images/andrew-smith.webp",
  imageAlt: "Andrew Smith, smiling, wearing glasses and a green jacket",
  imageWidth: 768,
  imageHeight: 768,
  location: "Atlanta, GA",
  resumeUrl: "/James Andrew Smith - Resume.pdf",
  // Topic slugs (see ./topics) the site's own posts back up.
  expertise: ["react", "graphql", "javascript", "tdd", "craftsmanship", "agile-estimation", "forecasting", "devtools", "automation", "home-assistant", "ai"] satisfies TopicSlug[],
}

const socialLinks: SocialLink[] = [
  {
    id: "linkedin",
    label: "LinkedIn",
    handle: "JamesAndrewSmith",
    url: "https://linkedin.com/in/JamesAndrewSmith",
    description: "Send me a connection request and tell me what you are working on.",
    action: "Connect on LinkedIn",
  },
  {
    id: "github",
    label: "GitHub",
    handle: "andrew-codes",
    url: "https://github.com/andrew-codes",
    description: "See what I am building and follow along with my open source work.",
    action: "Follow on GitHub",
  },
]

// The Atom feed of posts: emitted by app/routes/feed.xml.ts and advertised to
// feed readers by the autodiscovery link in app/root.tsx.
const feed = { path: "/feed.xml", title: "Andrew Smith" }

// The contact file behind "Save my contact", written by the build
// (app/libs/contact-card/).
const contactCard = { path: "/andrew-smith.vcf" }

// The Apple Wallet card behind the badge on the card page, signed by
// scripts/sign-wallet-card.ts and committed.
const walletCard = { path: "/andrew-smith.pkpass" }

const getSocialLink = (id: string) => {
  const link = socialLinks.find((l) => l.id === id)
  if (!link) throw new Error(`Unknown social link: ${id}`)
  return link
}

export { contactCard, feed, getSocialLink, profile, socialLinks, walletCard }
export type { SocialLink }
