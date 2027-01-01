// The Google Wallet Generic pass of the business card: one class and one object
// that everyone who saves it shares, so that a change reaches saved copies.
// It carries no image, and nothing about whoever saves it.
// https://developers.google.com/wallet/reference/rest/v1/genericobject
//
// The extensions let scripts load this under plain Node.
import { businessCard } from "../../data/business-card.ts"

// Identifiers, not credentials.
const ISSUER_ID = "3388000000023272188"
// The demo's own class and object, so that it can be retired on its own.
const DEMO_IDS = { classId: `${ISSUER_ID}.business-card-demo`, objectId: `${ISSUER_ID}.andrew-smith-demo` }

// The site's background (app/theme.ts).
const BACKGROUND = "#1a1917"

type PassIds = typeof DEMO_IDS

const words = (value: string) => ({ defaultValue: { language: "en-US", value } })

const row = (moduleId: string) => ({
  oneItem: { item: { firstValue: { fields: [{ fieldPath: `object.textModulesData['${moduleId}']` }] } } },
})

const buildClass = ({ classId }: PassIds) => ({
  id: classId,
  multipleDevicesAndHoldersAllowedStatus: "MULTIPLE_HOLDERS",
  // The role and employer go on the front; the rest stays in the details.
  classTemplateInfo: { cardTemplateOverride: { cardRowTemplateInfos: [row("title"), row("company")] } },
})

const buildObject = ({ classId, objectId }: PassIds, { updated }: { updated?: string } = {}) => {
  const card = businessCard()
  // No resume: the only one the site has now is the PDF with private contact
  // details.
  const { website, linkedin, github, posts } = card.links
  const detail = (id: string, header: string, body: string) => ({ id, header, body })

  return {
    id: objectId,
    classId,
    genericType: "GENERIC_OTHER",
    state: "ACTIVE",
    cardTitle: words("andrew.codes"),
    header: words(card.name),
    textModulesData: [detail("title", "Title", card.title), detail("company", "Company", card.company), detail("updated", "Card updated", updated ?? card.updated)],
    linksModuleData: { uris: [website, linkedin, github, posts].map(({ key, url, words }) => ({ id: key, uri: url, description: words })) },
    barcode: { type: "QR_CODE", value: card.pageUrl },
    hexBackgroundColor: BACKGROUND,
  }
}

export { buildClass, buildObject, DEMO_IDS }
export type { PassIds }
