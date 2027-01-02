import { readGlow, readHeadings } from "../support/glow"
import { showScrollbar } from "../support/scrollbar"
import { sitemapPaths } from "../support/pages"
import { enlargeText, setBrowserTextSize, textLines } from "../support/text"

const articlePaths = () =>
  sitemapPaths().then((listed) => {
    const articles = listed.filter((path) => path.startsWith("/posts/"))
    expect(articles, "articles in the sitemap").to.include.members(["/posts/devtools-declared", "/posts/software-craftsmanship"])
    return articles
  })

const sectionButtons = "article [aria-expanded]"

const whereSectionsExist = (check: () => void) => {
  cy.get("h1")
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
      .should("have.css", "font-size", "56px")
      .and(([title]) => expectWholeWord(title, "Craftsmanship", 390))
  })

  // This table needs more room than a picture gets here, and less than the screen has.
  it("show all of a wide table that fits a 645px wide screen", () => {
    cy.viewport(645, 900)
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
        if (path.startsWith("/posts/")) {
          // Each label on its own: the row around them can keep growing when a label stops.
          cy.get("article header time").should("have.css", "font-size", "30px")
          cy.get("article header time + span").should("have.css", "font-size", "30px")
        } else {
          cy.get("html").should("have.css", "font-size", "32px")
        }
        openSections()
        // The tablet layout starts at 600px, where content side by side has the least room. 700px catches a layout that stacks at 600px and goes back to side by side too early.
        ;[280, 320, 360, 390, 600, 700, 768].forEach((width) => {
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

  // Intent: a narrow card gives its text the room before it breaks a word.
  ;[
    { path: "/recommendations", box: '[id="arun-arivarasan"] p', words: ["Software", "Engineer"] },
    { path: "/#connect", box: "#command-palette [role=option] span span", words: ["LinkedIn"] },
  ].forEach(({ path, box, words }) => {
    it(`keep the words of a card on ${path} whole on a 280px wide phone`, () => {
      cy.viewport(280, 640)
      cy.visit(path)
      enlargeText()
      words.forEach((word) => {
        cy.contains(box, word).should(([element]) => expectWholeWord(element, word, 280))
      })
    })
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

const tableWith = (heading: string) => () => cy.contains("article th", heading).closest("table").parent()

// The lines between rows are drawn over a glow, so it never fills an edge.
const expectGlow = (box: () => Cypress.Chainable<JQuery<HTMLElement>>, { left, right }: { left: boolean; right: boolean }) =>
  readGlow(box).then((glow) => {
    if (left) expect(glow.left, "share of the left edge that glows").to.be.greaterThan(0.97)
    else expect(glow.left, "share of the left edge that glows").to.equal(0)
    if (right) expect(glow.right, "share of the right edge that glows").to.be.greaterThan(0.97)
    else expect(glow.right, "share of the right edge that glows").to.equal(0)
    expect(glow.scrollbar, "rows of the table's scrollbar that glow").to.equal(0)
  })

// Asked for: a table that continues past the edge of the screen shows that it does, at any text size. A glowing edge was chosen over a line of words and a position bar, because it shows at every point of a long table.
describe("a table wider than the screen", () => {
  it("glows at each edge that columns lie past, before, during and after a sideways scroll", () => {
    const table = tableWith("VS Code")
    cy.viewport(390, 600)
    cy.visit("/posts/workflow-delegated")
    table().scrollIntoView()
    expectGlow(table, { left: false, right: true })
    table().scrollTo("center")
    expectGlow(table, { left: true, right: true })
    table().scrollTo("right")
    expectGlow(table, { left: true, right: false })
  })

  it("keeps its headings readable where they cross a glow", () => {
    const table = tableWith("VS Code")
    cy.viewport(390, 600)
    cy.visit("/posts/workflow-delegated")
    table().scrollIntoView()
    table().scrollTo("center")
    readHeadings(table).then(({ left, right }) => {
      expect(left.glows, "a glow behind the heading at the left edge").to.equal(true)
      expect(left.contrast, "contrast of the heading with the left glow").to.be.at.least(4.5)
      expect(right.glows, "a glow behind the heading at the right edge").to.equal(true)
      expect(right.contrast, "contrast of the heading with the right glow").to.be.at.least(4.5)
    })
  })

  it("glows halfway down a long table", () => {
    cy.viewport(390, 600)
    cy.visit("/posts/devtools")
    // Cypress's own scroll to a row stops at the top of the table, because the table's box can scroll too.
    wideTable()
      .find("tbody tr")
      .then(($rows) => $rows.get(Math.floor($rows.length / 2)).scrollIntoView())
    wideTable().should(([box]) => {
      const { top, bottom } = box.getBoundingClientRect()
      expect(top, "top of the table, more than a screen above").to.be.lessThan(-600)
      expect(bottom, "bottom of the table, more than a screen below").to.be.greaterThan(1200)
    })
    expectGlow(wideTable, { left: false, right: true })
  })

  it("does not glow on a screen that it fits", () => {
    const table = tableWith("VS Code")
    cy.viewport(1000, 600)
    cy.visit("/posts/workflow-delegated")
    table().scrollIntoView()
    expectGlow(table, { left: false, right: false })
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

  // A first column on one line fills the screen at double size, and leaves no room for the second.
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

  ;[
    // The edge of the screen falls exactly between two columns of these tables, so no text is cut off.
    { path: "/posts/devtools-declared", heading: "Ansible", width: 390, size: 32 },
    { path: "/posts/workflow-delegated", heading: "VS Code", width: 360, size: 32 },
    { path: "/posts/devtools", heading: "Software", width: 280, size: 32 },
    // The outer screen of a folding phone, the narrowest screen in this file.
    { path: "/posts/workflow-delegated", heading: "VS Code", width: 280, size: 16 },
    { path: "/posts/workflow-delegated", heading: "VS Code", width: 280, size: 32 },
  ].forEach(({ path, heading, width, size }) => {
    it(`glow at the right edge on ${path} on a ${width}px wide phone when the browser's text size is ${size}px`, () => {
      const table = tableWith(heading)
      cy.viewport(width, 600)
      cy.visit(path)
      setBrowserTextSize(size)
      cy.contains("article th", heading).should("have.css", "font-size", `${size * 0.6875}px`)
      table().scrollIntoView()
      expectGlow(table, { left: false, right: true })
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
      expect(listed, "pages in the sitemap").to.include.members(["/", "/posts", "/recommendations", "/privacy", "/posts/devtools"])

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
