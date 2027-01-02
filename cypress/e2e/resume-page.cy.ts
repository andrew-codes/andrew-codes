import { resume } from "../../app/data/resume"
import { resumeHref } from "../../app/libs/resume"
import { drawnTexts, enlargeText } from "../support/text"

// Intent: "I want users to be able ot read it online without opening it as a
// PDF", with a way to download and search it that also shows outside the
// command palette, and both first in the palette on that page.
// An analytics request's body as text: plain, gzipped, or base64 in a form field.
const readable = async (body: BodyInit) => {
  const bytes = new Uint8Array(await new Response(body).arrayBuffer())
  if (bytes[0] === 0x1f && bytes[1] === 0x8b) return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"))).text()
  const text = new TextDecoder().decode(bytes)
  if (!text.startsWith("data=")) return text
  return new TextDecoder().decode(Uint8Array.from(atob(decodeURIComponent(text.slice(5))), (char) => char.charCodeAt(0)))
}

// A recording packet gzips parts of itself, each kept as a string of bytes.
const unpacked = async (text: string) => {
  const inner: Promise<string>[] = []
  const walk = (value: unknown) => {
    if (typeof value === "string") {
      if (value.startsWith("\u001f\u008b")) inner.push(readable(Uint8Array.from(value, (char) => char.charCodeAt(0))))
    } else if (value && typeof value === "object") Object.values(value).forEach(walk)
  }
  if (text.startsWith("{") || text.startsWith("[")) walk(JSON.parse(text))
  return [text, ...(await Promise.all(inner))].join("\n")
}

describe("resume page", () => {
  const palette = () => cy.get("#command-palette")
  const box = () => palette().find('input[role="combobox"]')
  const options = () => palette().find('[role="option"]')
  const titles = ($rows: JQuery<HTMLElement>) => Array.from($rows, (row) => row.querySelector("span > span")!.textContent)
  const tools = () => cy.get("[data-resume-tools]")
  const search = () => cy.get('input[aria-label="Search this resume"]')
  const status = () => cy.get('[data-resume-tools] ~ div [role="status"]')
  const openMenu = () => cy.get("[data-page-menu]").click()
  const box_ = (selector: string) => cy.get(selector).then(([element]) => element.getBoundingClientRect())
  const medSeek = "#medseek-2011-02"

  // The role sits below both bars, and inside the window.
  const expectInView = (selector: string) =>
    cy.get(selector).should(([element]) => {
      const bar = element.ownerDocument.querySelector("[data-resume-tools]")!.getBoundingClientRect()
      const { top } = element.getBoundingClientRect()
      expect(bar.top, "the search bar is stuck").to.be.closeTo(56, 1)
      expect(top, "below the search bar").to.be.at.least(bar.bottom - 1)
      expect(top, "inside the window").to.be.lessThan(element.ownerDocument.documentElement.clientHeight)
    })

  for (const [size, width, height] of [
    ["computer", 1280, 800],
    ["phone", 390, 844],
  ] as const) {
    it(`puts the search above the contact lines and the summary, and keeps it in view, on a ${size}`, () => {
      cy.viewport(width, height)
      cy.visit("/resume")

      search().should("be.visible")
      cy.get("[data-page-menu]").then(([menu]) => box_("[data-resume-tools]").should((bar) => expect(bar.top).to.be.at.least(menu.getBoundingClientRect().bottom)))
      box_("[data-resume-tools]").then((bar) => box_("[data-resume-contact]").should((contact) => expect(contact.top).to.be.at.least(bar.bottom)))
      box_("[data-resume-contact]").then((contact) => box_("#summary").should((summary) => expect(summary.top).to.be.at.least(contact.bottom)))
      cy.get("[data-resume-contact]").should("contain.text", "Atlanta, GA").and("contain.text", "andrew.codes").and("contain.text", "linkedin.com/in/JamesAndrewSmith").and("contain.text", "github.com/andrew-codes")

      cy.scrollTo("bottom")
      tools().should(([bar]) => expect(bar.getBoundingClientRect().top).to.be.closeTo(56, 1))
      search().should("be.visible")
      tools().contains("a", "PDF").should("be.visible")
      cy.document().then((page) => expect(page.documentElement.scrollWidth).to.be.at.most(width))
    })
  }

  it("keeps what holds every word, marks the words, says what it found, and shows the top of it", () => {
    cy.visit("/resume")
    cy.scrollTo("bottom")
    search().type("cypress docker", { scrollBehavior: false })

    status().should("contain.text", "Found 1 role")
    cy.get("article").should("have.length", 1).and("contain.text", "Experience").find("mark").should("have.length.at.least", 2)
    cy.contains("h2", "Technical skills").should("not.exist")
    expectInView("article")

    search().type("{selectall}zebra", { scrollBehavior: false })
    status().should("have.text", "Nothing in the resume matches “zebra”.")
    cy.get("h2").should("not.exist")

    cy.get('button[aria-label="Clear search"]').click()
    search().should("have.value", "").and("be.focused")
    cy.get("article").should("have.length", resume.experience.length)
    // Still there for a screen reader to watch, and taking no room.
    status().should(([element]) => {
      expect(element.textContent).to.eq("")
      expect(getComputedStyle(element).display).to.not.eq("none")
      expect(element.getBoundingClientRect().height).to.be.at.most(1)
    })

    search().type("jest{esc}")
    search().should("have.value", "")
    search().parents(".ph-no-capture").should("exist")
  })

  it("finds staff and principal roles for either word, and marks the one each role has, on the page and in Menu", () => {
    const marked = ($marks: JQuery<HTMLElement>) => Array.from($marks, (mark) => mark.textContent)
    cy.visit("/resume")

    for (const query of ["staff engineer", "principal engineer"]) {
      search().type(`{selectall}${query}`)
      status().should("have.text", "Found the summary, 3 roles")
      cy.get("article h3 mark").should(($marks) => expect(marked($marks)).to.deep.eq(["Principal", "Engineer", "Staff", "Engineer", "Engineer", "Staff"]))
    }

    openMenu()
    options().contains("Search resume…").click()
    for (const query of ["staff engineer", "principal engineer"]) {
      box().type(`{selectall}${query}`)
      options().should("have.length", 4)
      options().find("span > span mark").should(($marks) => expect(marked($marks)).to.deep.eq(["Principal", "Engineer", "Staff", "Engineer", "Engineer", "Staff"]))
    }
  })

  it("links the button that stays in view to the served PDF, as a download", () => {
    cy.visit("/resume")

    tools().contains("a", "PDF").should("have.attr", "href", resumeHref).and("have.attr", "download")
    cy.request({ url: resumeHref, encoding: "binary" }).its("headers.content-type").should("eq", "application/pdf")
  })

  it("has Download resume and Search resume first in Menu", () => {
    cy.visit("/resume")
    openMenu()

    options().should(($rows) => expect(titles($rows).slice(0, 2)).to.deep.eq(["Download resume", "Search resume…"]))
    options().first().should("have.attr", "aria-selected", "true").and("have.attr", "download")
    box().type("atlanta")
    palette().find('[role="group"]').first().should("contain.text", "Resume").and("contain.text", "Principal Software Engineer, Atlassian")
  })

  it("opens from Resume in Menu and from Read my resume, in the same tab", () => {
    for (const path of [["Resume"], ["Connect with me", "Read my resume"]]) {
      cy.visit("/")
      openMenu()
      for (const name of path) {
        const row = () => options().filter((_, option) => option.querySelector("span > span")!.textContent === name)
        row().should("not.have.attr", "target")
        row().click()
      }

      cy.location("pathname").should("eq", "/resume")
      palette().should("not.be.visible")
      cy.get("#summary").should("be.visible")
    }
  })

  it("opens a role from Menu's Search resume, from another page and over its own search", () => {
    const choose = () => {
      openMenu()
      options().contains("Search resume…").click()
      box().type("medseek")
      options().first().click()
      cy.location("hash").should("eq", medSeek)
      palette().should("not.be.visible")
      cy.get(medSeek).should("have.focus").and("have.attr", "data-here")
      expectInView(medSeek)
    }

    cy.visit("/")
    choose()
    cy.get("article").should("have.length", resume.experience.length)

    // The page's own search hides the role asked for, until it is asked for.
    search().type("rovo")
    cy.get(medSeek).should("not.exist")
    cy.get("body").type("{ctrl}k")
    options().contains("Search resume…").click()
    box().type("medseek")
    options().first().click()
    search().should("have.value", "")
    expectInView(medSeek)
  })

  it("leaves room to type and to clear on the narrowest phone with text enlarged to 200%", () => {
    cy.viewport(280, 653)
    cy.visit("/resume")
    enlargeText()
    search().type("zebra")

    search().should(([input]) => {
      expect(input.getBoundingClientRect().width, "width of the field").to.be.at.least(100)
      expect(input.getBoundingClientRect().height, "height of the field").to.be.at.least(44)
      expect(input.scrollWidth, "the typed word is all in view").to.be.at.most(input.clientWidth)
    })
    box_('button[aria-label="Clear search"]').should((clear) => {
      expect(clear.width).to.be.at.least(44)
      expect(clear.height).to.be.at.least(44)
    })
    // The word itself is drawn, beside its icon, and not only the button.
    tools()
      .contains("a", "PDF")
      .should(([button]) => {
        const box = button.getBoundingClientRect()
        const [label] = drawnTexts(button).filter(({ text }) => text.data === "PDF")
        expect(label.right - label.left, 'width of "PDF"').to.be.at.least(30)
        expect(label.right, 'right edge of "PDF"').to.be.at.most(Math.min(box.right, 280))
        expect(button.querySelector("svg")!.getBoundingClientRect().right, "icon before the word").to.be.at.most(label.left)
      })
    cy.document().then((page) => expect(page.documentElement.scrollWidth).to.be.at.most(280))
  })

  it("sends none of the words typed in its search to analytics", () => {
    const sent: string[] = []
    // Answered here, as the whole suite's analytics requests are, so that nothing reaches the live service.
    // The live service's settings turn on the capture of clicks, which reads the text clicked, and the recording of the screen.
    // The recorder is the installed one.
    cy.task<string>("analyticsRecorder").then((recorder) => {
      cy.intercept("/afph/**", (request) => {
        const headers = { "server-timing": "cypress" }
        if (/recorder\.js/.test(request.url)) return request.reply({ statusCode: 200, headers: { ...headers, "content-type": "application/javascript" }, body: recorder })
        const settings = /\/(flags\/|config(\?|$))/.test(request.url)
        request.reply({ statusCode: settings ? 200 : 404, headers, body: settings ? { autocapture_opt_out: false, sessionRecording: { endpoint: "/s/" }, featureFlags: {}, supportedCompression: [] } : "" })
      })
    })
    cy.visit("/resume", {
      onBeforeLoad: (win) => {
        // Analytics drops everything a test browser does, so the page is shown an ordinary one.
        Object.defineProperty(win.navigator, "userAgent", { value: "Mozilla/5.0 (Macintosh) AppleWebKit/605.1.15 Safari/605.1.15" })
        Object.defineProperty(win.navigator, "userAgentData", { value: undefined })
        Object.defineProperty(win.navigator, "webdriver", { value: false })

        // Read as the page sends it, by each of the three ways it can: a test proxy does not see every body.
        const keep = (url: unknown, body?: unknown) => {
          if (!String(url).includes("/afph/")) return
          sent.push(String(url))
          if (body)
            readable(body as BodyInit)
              .then(unpacked)
              .then((text) => sent.push(text))
        }
        const { fetch, XMLHttpRequest } = win
        win.fetch = (input, init) => {
          keep(input instanceof win.Request ? input.url : input, init?.body)
          return fetch.call(win, input, init)
        }
        const { open, send } = XMLHttpRequest.prototype
        const urls = new WeakMap<XMLHttpRequest, string>()
        XMLHttpRequest.prototype.open = function (this: XMLHttpRequest, ...args: Parameters<typeof open>) {
          urls.set(this, String(args[1]))
          return open.apply(this, args)
        } as typeof open
        XMLHttpRequest.prototype.send = function (this: XMLHttpRequest, body) {
          keep(urls.get(this), body)
          return send.call(this, body)
        }
        const beacon = win.navigator.sendBeacon.bind(win.navigator)
        win.navigator.sendBeacon = (url, body) => {
          keep(url, body)
          return beacon(url, body)
        }
      },
    })

    search().type("zzqxvunmatched{enter}")
    // It repeats the words, so neither a click on it nor the recording of the screen may hold it.
    status().should("contain.text", "zzqxvunmatched").click()
    // A click that analytics does record, made while the words are there: its event shows that reports were read.
    cy.get("[data-page-menu]").click()
    cy.get("body").type("{esc}")
    cy.get('button[aria-label="Clear search"]').click()

    cy.wrap(sent, { timeout: 10000 }).should((requests) => expect(requests.join("\n"), "the click was reported").to.contain('"event":"$autocapture"'))
    // The recording was read: it holds the page's own text.
    cy.wrap(sent, { timeout: 10000 }).should((requests) => {
      const recorded = requests.filter((text) => text.includes('"$snapshot"')).join("\n")
      expect(recorded, "the screen was recorded").to.contain("Professional experience")
    })
    cy.wait(4000)
    cy.then(() => expect(sent.join("\n")).to.not.contain("zzqxv"))
  })

  it("shows the whole resume and the download without scripts", () => {
    cy.intercept("**/*.js", { statusCode: 404 })
    cy.visit("/resume")

    cy.get("article").should("have.length", resume.experience.length)
    for (const job of resume.experience) cy.contains("article", job.company.name).should("be.visible")
    search().should("not.be.visible")
    tools().contains("a", "PDF").should("be.visible").and("have.attr", "href", resumeHref)
  })

  describe("in Chromium", { browser: { family: "chromium" } }, () => {
    const media = (value: string) => cy.wrap(Cypress.automation("remote:debugger:protocol", { command: "Emulation.setEmulatedMedia", params: { media: value } }))

    afterEach(() => {
      media("")
    })

    it("prints dark text without its buttons or the bar", () => {
      cy.visit("/resume")
      cy.scrollTo("bottom")
      media("print")

      tools().should("not.be.visible")
      cy.get("[data-page-menu]").should("not.be.visible")
      cy.contains("a", "Connect with me").should("not.be.visible")
      cy.get("[data-sticky-header]").should("not.be.visible")
      for (const selector of ["h1", "#summary", "article h3", "[data-resume-contact] a"]) cy.get(selector).first().should("have.css", "color", "rgb(0, 0, 0)")
    })
  })
})
