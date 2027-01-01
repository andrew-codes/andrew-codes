import { namesOf } from "../support/accessibility"
import { sitePages } from "../support/pages"

// The English phrases that Lighthouse's "Links do not have descriptive text" refuses.
const genericPhrases = ["click here", "click this", "go", "here", "information", "learn more", "more", "more info", "more information", "right here", "read more", "see more", "start", "this"]

// Lighthouse lets this one pass, and it says just as little. The link above home's recommendations still has it.
const isBareViewAll = (text: string, href: string | null) => text.toLowerCase() === "view all" && href !== "/recommendations"

describe("every built page", () => {
  // Read from the page as the browser shows it: a landmark can be hidden, and so can the words that make a link descriptive.
  it("has one main landmark below its banner, and names its links, pictures and table rows", () => {
    const problems: string[] = []

    sitePages().then((paths) => {
      expect(paths, "pages").to.include.members(["/", "/posts", "/posts/devtools-declared", "/tags/home-assistant", "/recommendations", "/connect", "/privacy"])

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
        namesOf("image").then((pictures) => {
          const unnamed = pictures.filter((name) => name.trim() === "").length
          if (unnamed > 0) problems.push(`${path}: ${unnamed} pictures without a name`)
        })
        cy.document().then((page) => {
          // A first column with an empty heading says what each row is about.
          const labels = Array.from(page.querySelectorAll("table"))
            .filter((table) => table.querySelector("th")?.textContent === "")
            .flatMap((table) => Array.from(table.querySelectorAll("tbody tr > :first-child"), (cell) => cell.textContent))
          namesOf("rowheader").then((rows) => {
            if (rows.join("\n") !== labels.join("\n")) problems.push(`${path}: row headers are [${rows.join(", ")}], not [${labels.join(", ")}]`)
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
            if (genericPhrases.includes(text.toLowerCase()) || isBareViewAll(text, href)) problems.push(`${path}: "${text}" goes to ${href}`)
          }
        })
      }
    })

    cy.then(() => expect(problems, "problems").to.deep.equal([]))
  })
})
