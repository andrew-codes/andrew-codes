import { namesOf, pressShiftTab, ringedIn } from "../support/accessibility"
import { enlargeText, setBrowserTextSize, textLines } from "../support/text"

// Space presses a button here, because the Enter of cy.press() does not press the button that has the focus. It does follow a link.
const { TAB, SPACE, ESC, ENTER } = Cypress.Keyboard.Keys

const visitPictures = () => {
  // Pictures open from 1024 pixels up.
  cy.viewport(1280, 900)
  cy.visit("/posts/devtools-declared")
  // The cursor changes once the page's code has started and the picture can open.
  cy.get("article img").first().should("have.css", "cursor", "zoom-in")
}

const enlargeFirstPicture = () => {
  cy.get("article img").first().click()
  cy.get('[role="dialog"]').should("be.visible")
}

// By its text, which Orca needs in Chromium to say the button when the focus returns.
const firstPictureButton = () => cy.contains("button", "Enlarge picture: Ansible versus Nix flow diagram")
const firstPictureButtonWhenNarrow = () => cy.contains("button", "Window too narrow to enlarge picture: Ansible versus Nix flow diagram")

// The button of a picture lies beside it. The page's other buttons do not count.
const pictureButtonNames = () => namesOf("button", "article img ~ button")

const linkBeforeFirstPicture = () => cy.contains("article a", "andrew-codes/devtools")

const tabToFirstPicture = () => {
  linkBeforeFirstPicture().focus()
  cy.press(TAB)
  firstPictureButton().should("have.focus")
}

// Only Chromium has the command that sets its text size.
const visitWithTextSize = (post: string, textSize: number, width: number) => {
  cy.viewport(width, 780)
  cy.visit(`/posts/${post}`)
  setBrowserTextSize(textSize)
  // A tag's text is 0.875rem.
  cy.get("article header ul a").first().should("have.css", "font-size", `${textSize * 0.875}px`)
  cy.document().its("fonts.status").should("equal", "loaded")
}

describe("posts", () => {
  it("renders the post list and opens a post's detail page", () => {
    cy.visit("/posts")

    cy.contains("h2", "All").should("be.visible")

    // Clicking "Read more" triggers a fetch for the post's .data file (plus
    // its lazy-loaded route chunk) before the detail page can render.
    // Against a live edge deployment, whether that fetch shows up as a
    // distinct network request cy.intercept can catch (vs. served from an
    // intermediate cache) isn't guaranteed the way it is on localhost, so
    // asserting on the rendered result directly - with headroom for a slow
    // fetch - is more reliable than waiting on the request (see the
    // equivalent reasoning in navigation.cy.ts).
    cy.get("a").contains("Read more").first().click()

    cy.location("pathname", { timeout: 20000 }).should("match", /^\/posts\/.+/)
    cy.get("article", { timeout: 20000 }).should("be.visible")
    cy.get("article h2").should("not.be.empty")
  })

  it("names an enlarged picture by its description and names the button that closes it", () => {
    visitPictures()
    enlargeFirstPicture()

    namesOf("dialog").should("deep.equal", ["Ansible versus Nix flow diagram"])
    namesOf("button").should("deep.equal", ["Close"])

    cy.get('[role="dialog"] button').click()
    cy.get('[role="dialog"]').should("not.exist")
  })

  // A post can leave a picture without a description, and the picture still opens.
  it("names an enlarged picture that has no description", () => {
    // Empties the description everywhere in the built page, as a post with ![](picture.png) is built.
    // Cloudflare redirects to the address with a slash at the end, and the local server does not.
    cy.intercept("GET", "/posts/devtools-declared{,/}", (req) => {
      // A 304 would have no page to change.
      delete req.headers["if-none-match"]
      req.continue((res) => {
        res.body = res.body.replaceAll("Ansible versus Nix flow diagram", "")
      })
    })
    visitPictures()
    pictureButtonNames().its(0).should("equal", "Enlarge picture")
    enlargeFirstPicture()

    cy.get('[role="dialog"] img').should("have.attr", "alt", "")
    namesOf("dialog").should("deep.equal", ["Enlarged picture"])
  })

  // Intent, for the tests below: a person who uses only the keyboard or a screen
  // reader can open a picture, close it, and land back on that picture.
  it("opens a picture from the keyboard and returns to it", () => {
    visitPictures()
    pictureButtonNames().should("deep.equal", [
      "Enlarge picture: Ansible versus Nix flow diagram",
      "Enlarge picture: home.nix symlinking of agent files",
      "Enlarge picture: Wezterm with starship prompt",
      "Enlarge picture: Terminal screenshot of darwin-rebuild --list-generations",
    ])

    tabToFirstPicture()
    cy.press(SPACE)
    cy.get('[role="dialog"]').should("be.visible").and("have.focus")
    cy.press(TAB)
    cy.get('[role="dialog"] button').should("have.focus")
    cy.press(SPACE)
    cy.get('[role="dialog"]').should("not.exist")
    firstPictureButton().should("have.focus")

    cy.press(SPACE)
    cy.get('[role="dialog"]').should("be.visible")
    cy.press(ESC)
    cy.get('[role="dialog"]').should("not.exist")
    firstPictureButton().should("have.focus")
  })

  // Some screen readers click the picture itself instead of its button.
  it("returns to a clicked picture without moving the page", () => {
    visitPictures()
    // Its top is out of view, so scrolling to it would move the page.
    cy.get("article img")
      .eq(1)
      .then(([picture]) => cy.scrollTo(0, picture.offsetParent!.getBoundingClientRect().top + picture.ownerDocument.defaultView!.scrollY + 250))
    cy.window().its("scrollY").as("before", { type: "static" })

    cy.get("article img").eq(1).click({ scrollBehavior: false })
    cy.get('[role="dialog"]').should("be.visible")
    cy.press(ESC)
    cy.get('[role="dialog"]').should("not.exist")
    cy.get("article img").eq(1).should("have.focus")
    cy.get("@before").then((before) => cy.window().its("scrollY").should("equal", before))
  })

  // Zooming the browser makes its window narrow in this way.
  it("returns to a picture when the window became narrow while it was open", () => {
    visitPictures()
    tabToFirstPicture()
    cy.press(SPACE)
    cy.get('[role="dialog"]').should("be.visible")

    // The width of a phone. A picture lies differently in the page there.
    cy.viewport(390, 900)
    cy.get("article img").eq(1).should("not.have.css", "cursor", "zoom-in")
    cy.press(ESC)
    cy.get('[role="dialog"]').should("not.exist")
    firstPictureButtonWhenNarrow()
      .should("have.focus")
      .and("have.css", "outline-style", "solid")
      .then(([button]) => {
        const { x, y, width, height } = button.ownerDocument.querySelector("article img")!.getBoundingClientRect()
        expect(button.getBoundingClientRect()).to.include({ x, y, width, height })
      })

    // It only took the focus back. A picture does not open or stop Tab at this width.
    cy.press(SPACE)
    cy.get('[role="dialog"]').should("not.exist")
    cy.press(TAB)
    firstPictureButtonWhenNarrow().should("not.exist")
    pressShiftTab()
    linkBeforeFirstPicture().should("have.focus")
  })

  it("keeps the focus on a picture when the window becomes narrow before it opens", () => {
    visitPictures()
    tabToFirstPicture()

    cy.viewport(390, 900)
    firstPictureButtonWhenNarrow().should("have.focus")
    pictureButtonNames().should("deep.equal", ["Window too narrow to enlarge picture: Ansible versus Nix flow diagram"])
    cy.press(SPACE)
    cy.get('[role="dialog"]').should("not.exist")
    cy.press(TAB)
    firstPictureButtonWhenNarrow().should("not.exist")
    pictureButtonNames().should("deep.equal", [])
  })

  // Intent: opening a picture never shows it smaller than it is on the post, at any window width where pictures open.
  for (const { kind, post, index } of [
    { kind: "wider than the window", post: "devtools-declared", index: 0 },
    { kind: "narrower than the post shows it", post: "devtools-declared", index: 2 },
    { kind: "higher than the window", post: "voice-assistant", index: -1 },
  ]) {
    it(`never shows an opened picture smaller than on the post, for a file ${kind}`, () => {
      // Until its file arrives, a picture is only its border, on the post and opened alike.
      const hasLoaded = ([picture]: JQuery<HTMLImageElement>) => expect(picture.naturalWidth).to.be.greaterThan(0)
      cy.viewport(1280, 900)
      cy.visit(`/posts/${post}`)
      cy.get<HTMLImageElement>("article img").eq(index).should("have.css", "cursor", "zoom-in").and(hasLoaded).click()
      cy.get<HTMLImageElement>('[role="dialog"] img').should("be.visible").and(hasLoaded)

      cy.get("article img")
        .eq(index)
        .then(([onPost]) => {
          const opened = onPost.ownerDocument.querySelector('[role="dialog"] img')!
          // Sizes the page's own frame, because cy.viewport() takes too long for this many windows.
          const frame = window.parent.document.querySelector<HTMLElement>("iframe.aut-iframe")!
          const frameStyle = frame.style.cssText
          const smaller: string[] = []
          for (let width = 1024; width <= 2560; width++) {
            for (const height of [600, 900, 1440]) {
              Object.assign(frame.style, { width: `${width}px`, height: `${height}px` })
              const [before, after] = [onPost, opened].map((picture) => picture.getBoundingClientRect())
              if (after.width < before.width || after.height < before.height) {
                smaller.push(`window ${width}x${height}: ${before.width}x${before.height} on the post, ${after.width}x${after.height} opened`)
              }
            }
          }
          // Cypress keeps the frame for the tests that follow.
          frame.style.cssText = frameStyle
          expect(smaller.slice(0, 5)).to.deep.equal([])
        })
    })
  }

  it("scrolls an opened picture that is higher than the window and keeps its close button in view", () => {
    cy.viewport(1280, 600)
    cy.visit("/posts/voice-assistant")
    cy.get("article img").last().should("have.css", "cursor", "zoom-in").click()
    cy.get('[role="dialog"]').should("have.focus")
    cy.window().its("scrollY").as("before", { type: "static" })

    const closeButtonIsInView = () =>
      cy.get('[role="dialog"] button').should(([button]) => {
        const { left, top, width, height } = button.getBoundingClientRect()
        expect(button.contains(button.ownerDocument.elementFromPoint(left + width / 2, top + height / 2))).to.equal(true)
      })

    cy.get('[role="dialog"] img').should(([picture]) => {
      const { top, bottom } = picture.getBoundingClientRect()
      expect(top, "top").to.be.within(0, 600)
      expect(bottom, "bottom").to.be.greaterThan(600)
    })
    closeButtonIsInView()
    cy.press(SPACE)
    // Scroll positions are whole pixels, so the end can lie a part of a pixel below the window.
    cy.get('[role="dialog"] img').should(([picture]) => expect(picture.getBoundingClientRect().bottom, "bottom").to.be.within(0, 601))
    closeButtonIsInView()
    // Pressed at the picture's end, it must not scroll the page behind instead. A page scrolls in the frames that follow the key.
    cy.press(SPACE)
    cy.window().then(async (win) => {
      for (let frame = 0; frame < 20; frame++) await new Promise((resolve) => win.requestAnimationFrame(resolve))
    })
    cy.get("@before").then((before) => cy.window().its("scrollY").should("equal", before))
  })

  // Intent: only a picture that is higher than the window keeps the scrolling to itself.
  it("scrolls the post behind an opened picture that fits the window", () => {
    visitPictures()
    cy.get("article img").eq(1).click()
    cy.get('[role="dialog"]').should("have.focus")
    cy.window().its("scrollY").as("before", { type: "static" })
    cy.press(SPACE)
    cy.get("@before").then((before) => cy.window().its("scrollY").should("be.greaterThan", before))
  })

  it("has no button for a picture that does not open", () => {
    cy.viewport(1280, 900)
    cy.visit("/posts/voice-assistant")
    cy.get("article img").last().should("have.css", "cursor", "zoom-in")
    // The first picture of this post is a link to a video.
    cy.get("article a img").should("have.length", 1)
    pictureButtonNames().should("deep.equal", ["Enlarge picture: Architecture diagram showing the Android app, Home Assistant, AI services, and Playnite Web"])

    cy.viewport(1000, 900)
    cy.get("article img").last().should("not.have.css", "cursor", "zoom-in")
    pictureButtonNames().should("deep.equal", [])
  })

  it("reaches a picture that is a link with Tab and follows it with Enter", () => {
    // Answered here, so that no run visits the video.
    cy.intercept("https://www.loom.com/share/*", { headers: { "content-type": "text/html" }, body: "<title>Video</title>" }).as("video")
    cy.viewport(1280, 900)
    cy.visit("/posts/voice-assistant")

    cy.get("article header a").last().focus()
    cy.press(TAB)
    cy.get("article a:has(img)")
      .should("have.focus")
      .then(([link]) => {
        // The link is narrower than its picture, so a ring around the link would cross the picture.
        const { x, y, width, height } = link.querySelector("img")!.getBoundingClientRect()
        const ringed = ringedIn(link)
        expect(ringed).to.have.length(1)
        expect(ringed[0].getBoundingClientRect()).to.include({ x, y, width, height })
      })

    cy.press(ENTER)
    cy.wait("@video")
  })

  // At this width the text column, and with it the link, is wider than the picture.
  it("does not follow a picture that is a link from the empty space beside it", () => {
    cy.viewport(768, 900)
    cy.visit("/posts/voice-assistant")

    cy.get("article a img")
      .scrollIntoView()
      .then(([picture]) => {
        const { left, right, top } = picture.getBoundingClientRect()
        const followsLink = [left - 5, left + 5, right - 5, right + 5].map((x) => !!picture.ownerDocument.elementFromPoint(x, top + 20)?.closest("a"))
        expect(followsLink).to.deep.equal([false, true, true, false])
      })
  })

  it("breaks a link across lines like the words around it and keeps the comma after it", () => {
    cy.viewport(320, 780)
    cy.visit("/posts/devtools-declared")
    cy.contains("article a", "My Developer Workbench, Revisited").should(([link]) => {
      const lines = textLines(link)
      expect(lines, "lines the link takes").to.have.length.above(1)
      expect(lines[0].top, "line the link starts on").to.be.closeTo(textLines(link.previousSibling as Text).at(-1)!.top, 1)
      expect(textLines(link.nextSibling as Text)[0].top, "line the comma is on").to.be.closeTo(lines.at(-1)!.top, 1)
    })
  })

  // The site's focus ring would cover the comma after the link, so the link has its own way to show the focus.
  it("shows the focus on a link by its background and a thick underline, without a ring over the comma after it", () => {
    cy.viewport(320, 780)
    cy.visit("/posts/devtools-declared")
    cy.get("article header a").last().focus()
    cy.press(TAB)
    cy.contains("article a", "My Developer Workbench, Revisited")
      .should("have.focus")
      .and("have.css", "background-color", "rgb(255, 255, 255)")
      .and("have.css", "color", "rgb(26, 25, 23)")
      .and("have.css", "text-decoration-thickness", "3px")
      .and("have.css", "outline-color", "rgba(0, 0, 0, 0)")
  })

  // Asked for: a link in a table is as large as the text around it, at normal and at enlarged text size, and links in paragraphs and lists keep the size they had, which is that of their text too.
  it("shows a link in a table, a paragraph and a list as large as the text around it, also when text is enlarged", () => {
    const expectSizeOfTextAround = () => {
      const links = [
        ["td", "git-shortcuts"],
        ["p", "entrypoint script"],
        ["li", "macOS ARM64"],
      ]
      links.forEach(([place, text]) => {
        cy.contains(`article ${place} a`, text).should(([link]) => {
          expect(getComputedStyle(link).fontSize, `text size of the link "${text}"`).to.equal(getComputedStyle(link.parentElement!).fontSize)
        })
      })
    }
    cy.visit("/posts/devtools-revisited")
    expectSizeOfTextAround()
    enlargeText()
    cy.get("html").should("have.css", "font-size", "32px")
    expectSizeOfTextAround()
  })

  // Intent: a clear gap always stands between a post's title and the date below it.
  describe("a title and the date below it", { browser: { family: "chromium" } }, () => {
    afterEach(() => {
      setBrowserTextSize(16)
    })

    for (const { textSize, gap, width } of [
      { textSize: 16, gap: 8, width: 1280 },
      { textSize: 16, gap: 8, width: 320 },
      { textSize: 32, gap: 16, width: 390 },
    ]) {
      it(`keep a gap of ${gap}px on a ${width}px screen when the browser's text size is ${textSize}px`, () => {
        visitWithTextSize("agile-forecasting", textSize, width)
        cy.get("article header h2").should(([title]) => {
          const date = title.closest("header")!.querySelector("time")!
          expect(date.getBoundingClientRect().top - title.getBoundingClientRect().bottom, "gap").to.be.at.least(gap - 0.1)
        })
      })
    }
  })

  // Intent: the month and year, and the reading time, each stay on one line while the screen has room for it.
  describe("a date and a reading time", { browser: { family: "chromium" } }, () => {
    afterEach(() => {
      setBrowserTextSize(16)
    })

    for (const { textSize, width } of [
      { textSize: 16, width: 320 },
      { textSize: 32, width: 390 },
    ]) {
      it(`do not break on a ${width}px screen when the browser's text size is ${textSize}px`, () => {
        visitWithTextSize("guest-presence-detection", textSize, width)
        cy.get("article header time").should(([date]) => {
          const readingTime = date.nextElementSibling as HTMLElement
          expect(readingTime.textContent).to.contain("min read")
          expect(textLines(date), "lines the date takes").to.have.length(1)
          expect(textLines(readingTime), "lines the reading time takes").to.have.length(1)
        })
      })
    }
  })

  describe("tags that wrap", { browser: { family: "chromium" } }, () => {
    afterEach(() => {
      setBrowserTextSize(16)
    })

    for (const { textSize, post } of [
      { textSize: 16, post: "devtools-declared" },
      { textSize: 48, post: "voice-assistant" },
      // At this size the longest tag is nearly as wide as the screen.
      { textSize: 56, post: "devtools-declared" },
    ]) {
      it(`stay on the screen when the browser's text size is ${textSize}px`, () => {
        visitWithTextSize(post, textSize, 320)
        cy.get("article header ul").should(([list]) => {
          const tags = [...list.querySelectorAll("a")].map((tag) => tag.getBoundingClientRect())
          expect(new Set(tags.map(({ top }) => top)).size, "lines").to.be.above(1)
          expect(Math.max(...tags.map(({ right }) => right)), "right edge of the tags").to.be.at.most(320)
        })
      })
    }

    it("keep a tag in one piece when it fits the screen", () => {
      visitWithTextSize("devtools-declared", 56, 355)
      cy.get("article header ul a").should((tags) => {
        const broken = tags.toArray().filter((tag) => textLines(tag).length > 1)
        expect(
          broken.map((tag) => tag.textContent),
          "tags on more than one line",
        ).to.deep.equal([])
      })
    })
  })

  // Intent: with large text, a short label moves to the next line only when it does not fit on this one.
  it("keeps a tag beside the reading time when the date has no room beside it", () => {
    cy.viewport(390, 844)
    cy.visit("/posts/jest-vs-mocha-why-jest-wins")
    enlargeText()
    cy.get("article header time + span").should(([readingTime]) => {
      const tag = readingTime.closest("header")!.querySelector("ul a")!
      const { top, bottom } = readingTime.getBoundingClientRect()
      expect(readingTime.getBoundingClientRect().top, "reading time below the date").to.be.above(readingTime.previousElementSibling!.getBoundingClientRect().top)
      expect(tag.getBoundingClientRect().top, "top of the tag").to.be.below(bottom)
      expect(tag.getBoundingClientRect().bottom, "bottom of the tag").to.be.above(top)
    })
  })

  describe("a printed post", { browser: { family: "chromium" } }, () => {
    // Also after a failure, or the tests that follow would run with the print styles.
    afterEach(() => {
      cy.then(() => Cypress.automation("remote:debugger:protocol", { command: "Emulation.setEmulatedMedia", params: { media: "" } }))
    })

    // The page behind a printout is white.
    it("prints the header in colors that can be read on white", () => {
      const contrastOnWhite = (element: Element) => {
        const [r, g, b] = getComputedStyle(element).color.match(/[\d.]+/g)!.slice(0, 3).map((value) => {
          const channel = Number(value) / 255
          return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
        })
        return 1.05 / (0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05)
      }
      cy.visit("/posts/devtools-declared")
      cy.then(() => Cypress.automation("remote:debugger:protocol", { command: "Emulation.setEmulatedMedia", params: { media: "print" } }))
      cy.get("article header").find("h2, time, time + span, ul a").should((texts) => {
        expect(texts.length, "texts").to.be.above(3)
        for (const text of texts.toArray()) {
          expect(contrastOnWhite(text), text.textContent!).to.be.at.least(4.5)
        }
      })
    })
  })

  // Intent: a tag is a quiet outlined button that a finger can press.
  describe("a tag", () => {
    it("has an amber outline and no underline, and opens its topic page", () => {
      cy.visit("/posts/devtools-declared")
      cy.contains("article header ul a", "nix")
        .should("have.css", "color", "rgb(201, 138, 42)")
        .and("have.css", "border-top-color", "rgba(201, 138, 42, 0.45)")
        .and("have.css", "border-top-width", "1px")
        .and("have.css", "text-decoration-line", "none")
        .click()
      cy.location("pathname").should("match", /^\/tags\//)
    })

    // The list has no box of its own, and a browser can drop such a list from what a screen reader hears.
    it("is an item of a list named Topics", { browser: { family: "chromium" } }, () => {
      cy.visit("/posts/devtools-declared")
      cy.get("article header ul a").should("have.length", 5)
      namesOf("list", "article header ul").should("deep.equal", ["Topics"])
      namesOf("listitem", "article header li").should("have.length", 5)
    })
  })
})

// Intent: on a computer an article's text fills the column that its header fills.
describe("post text", () => {
  it("fills the column that the header fills", () => {
    cy.viewport(1440, 900)
    cy.visit("/posts")
    cy.get('a[href^="/posts/"]').then(($links) => {
      const paths = Array.from(new Set(Array.from($links, (link) => link.getAttribute("href")!)))
      expect(paths.length).to.be.greaterThan(10)
      for (const path of paths) {
        cy.visit(path)
        cy.get("article header").then(([header]) => {
          cy.get("article header ~ div").should(([text]) => {
            expect(text.getBoundingClientRect().right, path).to.be.closeTo(header.getBoundingClientRect().right, 0.5)
          })
        })
      }
    })
  })
})
