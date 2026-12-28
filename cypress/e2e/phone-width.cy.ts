import { showScrollbar } from "../support/scrollbar"
import { enlargeText, setBrowserTextSize, textLines } from "../support/text"

const sitemapPaths = () =>
  cy.request("/sitemap.xml").then((response) => Array.from((response.body as string).matchAll(/<loc>([^<]+)<\/loc>/g), ([, url]) => new URL(url).pathname))

const articlePaths = () =>
  sitemapPaths().then((listed) => {
    const articles = listed.filter((path) => path.startsWith("/posts/"))
    expect(articles, "articles in the sitemap").to.include.members(["/posts/devtools-declared", "/posts/software-craftsmanship"])
    return articles
  })

const sectionButtons = "article [aria-expanded]"

const whereSectionsExist = (check: () => void) => {
  cy.contains("h1", "Andrew Smith")
  cy.document().then((page) => {
    if (page.querySelector(sectionButtons) !== null) check()
  })
}

// A click does nothing until the page's code has started. React adds its keys to the button then.
const startedSectionButtons = () =>
  cy.get(sectionButtons).should(($buttons) => {
    $buttons.each((_, button) => expect(Object.keys(button).join(), "keys React added").to.contain("__reactProps"))
  })

const openSections = () => whereSectionsExist(() => startedSectionButtons().click({ multiple: true }))

const expectToFit = (path: string, width: number) => {
  cy.document().should(({ documentElement }) => {
    expect(documentElement.scrollWidth, `width ${path} scrolls to on a ${width}px wide screen`).to.be.at.most(width)
  })

  // An open section cuts off what does not fit, and the page stays as wide as the screen. So its content is measured too.
  whereSectionsExist(() => {
    cy.get('article [role="region"] > *')
      .should("be.visible")
      .and(($contents) => {
        $contents.each((_, content) => expect(content.scrollWidth, `width of an open section on ${path}`).to.be.at.most(content.clientWidth))
      })
  })
}

const expectWholeWord = (title: HTMLElement, word: string, width: number) => {
  const text = title.firstChild as Text
  const range = title.ownerDocument.createRange()
  range.setStart(text, text.data.indexOf(word))
  range.setEnd(text, text.data.indexOf(word) + word.length)
  const lines = Array.from(range.getClientRects())
  expect(lines, `lines "${word}" takes`).to.have.length(1)
  expect(lines[0].left, `left edge of "${word}"`).to.be.at.least(0)
  expect(lines[0].right, `right edge of "${word}"`).to.be.at.most(width)
}

// Content wider than the box around it is still in view, unless that box cuts it off.
const visibleUpTo = (element: HTMLElement) => {
  let edge = element.ownerDocument.documentElement.clientWidth
  for (let box = element.parentElement; box !== null; box = box.parentElement) {
    if (getComputedStyle(box).overflowX !== "visible") edge = Math.min(edge, box.getBoundingClientRect().right)
  }
  return edge
}

const wideTable = () => cy.contains("th", "Extension Name").closest("table").parent()

describe("pages on a 360px wide phone", () => {
  // Many Android phones are this wide.
  const width = 360

  it("fit the screen without scrolling sideways", () => {
    cy.viewport(width, 780)
    sitemapPaths().then((listed) => {
      expect(listed, "pages in the sitemap").to.include.members(["/", "/posts", "/recommendations"])

      // The sitemap leaves out /connect.
      listed.concat("/connect").forEach((path) => {
        cy.visit(path)
        openSections()
        expectToFit(path, width)
      })
    })
  })
})

describe("articles", () => {
  it("fit a 320px wide phone without scrolling sideways", () => {
    const width = 320
    cy.viewport(width, 780)
    articlePaths().then((articles) => {
      articles.forEach((path) => {
        cy.visit(path)
        openSections()
        expectToFit(path, width)
      })
    })
  })

  // Full size and whole words were chosen over smaller titles and over broken words. At double size "Craftsmanship" is wider than the text column and narrower than the screen.
  it("keep their title at full size and its words whole on a 390px wide phone when text is enlarged to 200%", () => {
    cy.viewport(390, 844)
    cy.visit("/posts/software-craftsmanship")
    enlargeText()
    cy.get("article header h2")
      .should("have.css", "font-size", "60px")
      .and(([title]) => expectWholeWord(title, "Craftsmanship", 390))
  })

  // This table needs more room than a picture gets here, and less than the screen has.
  it("show all of a wide table that fits a 675px wide screen", () => {
    cy.viewport(675, 900)
    cy.visit("/posts/devtools")
    wideTable()
      .find("table")
      .should(([table]) => {
        expect(table.getBoundingClientRect().right, "right edge of the table").to.be.at.most(visibleUpTo(table))
      })
  })

  // The outer screen of a folding phone is this narrow. The column wraps for enlarged text only.
  it("keep the first column of a table on one line on a 280px wide phone", () => {
    cy.viewport(280, 653)
    cy.visit("/posts/devtools-declared")
    cy.contains("article td", "The configuration is").should(([cell]) => {
      expect(textLines(cell), "lines the first cell takes").to.have.length(1)
    })
  })
})

describe("pages with text enlarged to 200%", () => {
  it("fit phones and tablets without scrolling sideways", () => {
    sitemapPaths().then((listed) => {
      expect(listed, "pages in the sitemap").to.include.members(["/posts/devtools", "/posts/voice-assistant", "/tags/craftsmanship"])

      listed.concat("/connect").forEach((path) => {
        cy.visit(path)
        enlargeText()
        // An article's own text has to grow too. A page whose text stays small would fit without showing anything.
        cy.get(path.startsWith("/posts/") ? "article time" : "html").should("have.css", "font-size", "32px")
        openSections()
        // The tablet layout starts at 600px, where content side by side has the least room. 700px catches a layout that stacks at 600px and goes back to side by side too early.
        ;[320, 360, 390, 600, 700, 768].forEach((width) => {
          cy.viewport(width, 844)
          expectToFit(path, width)
        })
      })
    })
  })

  it("keep a topic's title at full size and its words whole on a 320px wide phone", () => {
    cy.viewport(320, 780)
    cy.visit("/tags/craftsmanship")
    enlargeText()
    cy.contains("h2", "Posts tagged")
      .should("have.css", "font-size", "48px")
      .and(([title]) => expectWholeWord(title, "craftsmanship", 320))
  })

  ;[320, 360].forEach((width) => {
    it(`open and close a section with its arrow on a ${width}px wide phone`, () => {
      const arrow = `${sectionButtons} svg`
      const content = 'article [role="region"] > *'
      cy.viewport(width, 780)
      cy.visit("/posts/voice-assistant")
      enlargeText()
      startedSectionButtons().should("have.css", "font-size", "48px")
      cy.get(arrow)
        .should("be.visible")
        .and(([icon]) => {
          const { left, right } = icon.getBoundingClientRect()
          expect(left, "left edge of the arrow").to.be.at.least(0)
          expect(right, "right edge of the arrow").to.be.at.most(width)
        })
      cy.get(arrow).click()
      cy.get(content).should("be.visible")
      cy.get(arrow).click()
      cy.get(content).should("not.be.visible")
    })
  })

  it("let a wide table scroll to its last column on a 768px wide tablet", () => {
    cy.viewport(768, 1024)
    cy.visit("/posts/devtools")
    enlargeText()
    wideTable()
      .scrollTo("right")
      .should(([box]) => {
        const column = box.querySelector("th:last-child")!.getBoundingClientRect()
        const { left, right } = box.getBoundingClientRect()
        expect(column.left, "left edge of the last column").to.be.at.least(left)
        // A box scrolls by whole pixels, and a column can end between two.
        expect(column.right, "right edge of the last column").to.be.at.most(right + 1)
      })
  })
})

// Only Chromium has the command that sets its text size.
describe("tables in articles", { browser: { family: "chromium" } }, () => {
  afterEach(() => {
    setBrowserTextSize(16)
  })

  it("keep their text size, and double it when the browser's text size is doubled", () => {
    cy.viewport(390, 844)
    cy.visit("/posts/devtools-declared")
    const heading = () => cy.contains("article th", "Ansible")
    const cell = () => cy.contains("article td", "The configuration is")
    cell().should("have.css", "font-size", "14px")
    heading().should("have.css", "font-size", "11px")
    setBrowserTextSize(32)
    cell().should("have.css", "font-size", "28px")
    heading().should("have.css", "font-size", "22px")
  })

  // A first column on one line fills the screen at double size. Nothing then shows that the table has more columns.
  it("show their second column on a 390px wide phone when the browser's text size is doubled", () => {
    cy.viewport(390, 844)
    cy.visit("/posts/devtools-declared")
    setBrowserTextSize(32)
    cy.contains("article td", "a list of tasks to run")
      .should("have.css", "font-size", "28px")
      .and(([cell]) => {
        const edge = visibleUpTo(cell)
        const inView = textLines(cell).filter(({ left, right }) => right > 0 && left < edge)
        expect(inView, `lines of the second column that start before ${edge}px`).not.to.have.length(0)
      })
  })
})

// Asked for: no sideways scrollbar at 853px and 1000px where the scrollbar takes up space. A 1280px window zoomed to 150% is 853px wide.
// The range from 599px to 1000px guards against a regression: the connect page showed the same fault at every width in it.
describe("pages beside a scrollbar that takes up space", { browser: { family: "chromium" } }, () => {
  const scrollbar = 15

  const readEveryWidth = (view: Window, page: HTMLElement, from: number, to: number) => {
    // The frame Cypress shows the page in. This many widths would take cy.viewport() minutes.
    const frame = window.parent.document.querySelector<HTMLElement>("iframe.aut-iframe")!
    const notApplied = []
    const sideways = []
    for (let width = from; width <= to; width++) {
      frame.style.width = `${width}px`
      if (view.innerWidth !== width || view.innerWidth - page.clientWidth !== scrollbar) notApplied.push(width)
      if (page.scrollWidth > page.clientWidth) sideways.push(width)
    }
    frame.style.width = ""
    return { notApplied, sideways }
  }

  const expectToFitEveryWidth = (path: string, from: number, to: number) =>
    cy.document().should(({ defaultView, documentElement }) => {
      const { notApplied, sideways } = readEveryWidth(defaultView!, documentElement, from, to)
      expect(notApplied, `widths from ${from}px to ${to}px at which ${path} is not that wide or has no ${scrollbar}px scrollbar`).to.deep.equal([])
      expect(sideways, `widths from ${from}px to ${to}px at which ${path} scrolls sideways`).to.deep.equal([])
    })

  it("fit every window from 599px to 1000px wide without scrolling sideways", () => {
    sitemapPaths().then((listed) => {
      expect(listed, "pages in the sitemap").to.include.members(["/", "/posts", "/recommendations", "/connect-with-me", "/posts/devtools"])

      listed.concat("/connect").forEach((path) => {
        cy.visit(path)
        showScrollbar(scrollbar)
        expectToFitEveryWidth(path, 599, 1000)
        // A wide table then grows to the edge of the page.
        enlargeText()
        expectToFitEveryWidth(path, 768, 1000)
      })
    })
  })
})
