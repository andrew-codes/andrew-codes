import { sitePages } from "../support/pages"

// Asserts on the prerendered HTML itself (cy.request), not the hydrated DOM:
// crawlers and agents read the static page and never run the app.

// The English phrases that Lighthouse's "Links do not have descriptive text" refuses.
const genericPhrases = ["click here", "click this", "go", "here", "information", "learn more", "more", "more info", "more information", "right here", "read more", "see more", "start", "this"]

// Takes a callback rather than yielding the page: Cypress wraps a yielded DOM
// element in jQuery, which would hide the plain DOM API used below.
const onEveryPage = (assertions: (page: Document, path: string) => void) =>
  sitePages().then((paths) => {
    expect(paths, "pages").to.include.members(["/", "/posts", "/posts/devtools-declared", "/tags/home-assistant", "/recommendations", "/connect", "/privacy"])

    for (const path of paths) {
      cy.request({ url: path, log: false }).then(({ body }) => {
        const page = new DOMParser().parseFromString(body, "text/html")
        // The built page keeps its styles beside the elements they style.
        page.querySelectorAll("style").forEach((style) => style.remove())
        assertions(page, path)
      })
    }
  })

describe("every built page", () => {
  it("has one main landmark, which holds the page's heading and not the sticky header", () => {
    onEveryPage((page, path) => {
      const landmarks = page.querySelectorAll("main, [role='main']")
      expect(landmarks.length, `main landmarks on ${path}`).to.equal(1)
      expect(landmarks[0].querySelectorAll("h1").length, `h1 in the main landmark of ${path}`).to.equal(1)
      expect(landmarks[0].querySelector("[data-sticky-header]"), `sticky header in the main landmark of ${path}`).to.equal(null)
    })
  })

  it("has no link whose text is only a generic phrase", () => {
    onEveryPage((page, path) => {
      const links = Array.from(page.querySelectorAll("a[href]"))
      expect(links.length, `links on ${path}`).to.be.greaterThan(0)
      const generic = links.filter((link) => genericPhrases.includes(link.textContent!.trim().toLowerCase())).map((link) => `${link.textContent!.trim()} -> ${link.getAttribute("href")}`)
      expect(generic, `links with a generic text on ${path}`).to.deep.equal([])
    })
  })
})
