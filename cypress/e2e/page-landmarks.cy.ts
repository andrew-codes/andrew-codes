import { namesOf } from "../support/accessibility"
import { sitePages } from "../support/pages"

// The English phrases that Lighthouse's "Links do not have descriptive text" refuses.
const genericPhrases = ["click here", "click this", "go", "here", "information", "learn more", "more", "more info", "more information", "right here", "read more", "see more", "start", "this"]

// Lighthouse lets this one pass, and it says just as little. The link above home's recommendations still has it.
const isBareViewAll = (path: string, text: string, href: string | null) => text.toLowerCase() === "view all" && !(path === "/" && href === "/recommendations")

// The drawings in the QR code and the Apple Wallet badge on /connect. Each is listed as one more picture, without a name, inside the picture that has one.
const knownUnnamedPictures = '[aria-label^="QR code that opens"] svg, [aria-label="Add to Apple Wallet"] svg'

const withoutName = (names: string[]) => names.filter((name) => name.trim() === "").length

// Written out, because a check that looked for these tables in the page could miss the same ones as the code that marks them.
const rowLabels: Record<string, string[]> = {
  "/posts/devtools-declared": ["The configuration is", "Idempotency comes from", "A run that fails halfway", "Deleting a line"],
  "/posts/who-is-driving": ["Cost per run", "Reply varies", "Accounts", "A pass means"],
  "/posts/workflow-delegated": ["A new worktree costs", "Knowing a thread is stuck", "Scheduling the work is"],
}

describe("every built page", () => {
  // Read from the page as the browser shows it: a landmark can be hidden, and so can the words that make a link descriptive.
  it("has one main landmark below its banner, and names its links, pictures and the rows of its comparison tables", () => {
    const problems: string[] = []

    sitePages().then((paths) => {
      expect(paths, "pages").to.include.members(["/", "/posts", ...Object.keys(rowLabels), "/posts/voice-assistant", "/tags/home-assistant", "/recommendations", "/connect", "/privacy"])

      for (const path of paths) {
        cy.visit(path)
        namesOf("main").then((landmarks) => {
          if (landmarks.length !== 1) problems.push(`${path}: ${landmarks.length} main landmarks`)
        })
        // A header inside the main landmark is not a banner. The card page has no header.
        namesOf("banner").then((landmarks) => {
          const expected = path === "/connect" ? 0 : 1
          if (landmarks.length !== expected) problems.push(`${path}: ${landmarks.length} banners, not ${expected}`)
        })
        namesOf("rowheader").then((rows) => {
          const labels = rowLabels[path] ?? []
          if (rows.join("\n") !== labels.join("\n")) problems.push(`${path}: row headers are [${rows.join(", ")}], not [${labels.join(", ")}]`)
        })
        if (path === "/") {
          namesOf("link", 'main a[href="/posts"]').then((links) => {
            if (links.join("\n") !== "View All posts") problems.push(`${path}: the link to all posts is named [${links.join(", ")}], not "View All posts"`)
          })
        }
        namesOf("image").then((pictures) => {
          namesOf("image", knownUnnamedPictures).then((known) => {
            const unnamed = withoutName(pictures) - (path === "/connect" ? withoutName(known) : 0)
            if (unnamed > 0) problems.push(`${path}: ${unnamed} pictures without a name`)
          })
        })
        cy.document().then((page) => {
          if (!page.querySelector("main :is(h1, h2)")) problems.push(`${path}: no heading in the main landmark`)
          const banner = page.querySelector("header:not(article *, aside *, main *, nav *, section *)")
          const main = page.querySelector("main")
          if (banner && main && !(banner.compareDocumentPosition(main) & Node.DOCUMENT_POSITION_FOLLOWING)) problems.push(`${path}: the main landmark comes before the banner`)
          if (page.querySelector("main [data-sticky-header]")) problems.push(`${path}: the sticky header is in the main landmark`)

          const links = Array.from(page.querySelectorAll<HTMLElement>("a[href]"), (link) => ({ text: link.innerText.replace(/\s+/g, " ").trim(), href: link.getAttribute("href") }))
          if (links.length === 0) problems.push(`${path}: no links to read`)
          for (const { text, href } of links) {
            if (genericPhrases.includes(text.toLowerCase()) || isBareViewAll(path, text, href)) problems.push(`${path}: "${text}" goes to ${href}`)
          }
        })
      }
    })

    cy.then(() => expect(problems, "problems").to.deep.equal([]))
  })
})
