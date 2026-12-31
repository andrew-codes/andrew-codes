import { ANDROID, expectNoSpaceFor, IPHONE, visitAs, waitForStartup } from "../support/commands"

// Intent: "When I load the connect page the Apple wallet add button loads a
// little later and causes a layout jitter." On an iPhone the badge is in its
// place in the first frame that is painted, and nothing moves when the page's
// scripts run. No other device is shown it, not even for a frame.
//
// It needs Chromium 145 or later: the first painted frame is found by the
// paintTime of the browser's own record of that paint.
describe("what the connect pages show from their first paint", { browser: { family: "chromium" } }, () => {
  type Frame = { at: number; pictures: string[]; layout: string[]; fonts: FontFaceSetLoadStatus }

  const badge = "Add to Apple Wallet"
  let stopRecording = () => {}

  afterEach(() => stopRecording())

  const readFrame = (page: Document): Omit<Frame, "at"> => {
    const boxes = Array.from(page.querySelectorAll("body *"), (element) => ({ element, box: element.getBoundingClientRect() })).filter(({ box }) => box.width > 0 || box.height > 0)
    // What is transparent or hidden takes up space too, so it is named and not left out.
    const describeAs = (name: string | null, element: Element, { width, height, left, top }: DOMRect) =>
      `${element.checkVisibility({ opacityProperty: true, visibilityProperty: true }) ? "" : "unseen "}${name}: ${width}x${height} at ${left},${top}`

    return {
      // The badge and the QR code, which are part of the page itself: an image could be drawn later than the page.
      pictures: boxes.filter(({ element }) => element.matches('[role="img"] svg')).map(({ element, box }) => describeAs(element.closest(`[role="img"]`)!.getAttribute("aria-label"), element, box)),
      layout: [`page: ${page.documentElement.scrollHeight}px tall`, ...boxes.map(({ element, box }) => describeAs(element.tagName, element, box))],
      // Read last: measuring the text is what starts the loading of a font.
      fonts: page.fonts.status,
    }
  }

  // Opens the page with its scripts held, runs them once it is drawn, and gives
  // every frame of that one load. The scripts are held inside the page, because
  // cy.visit() waits for a script whose answer is held. The script in <head> that
  // marks an iPhone is not one of them.
  const recordFrames = (path: string, userAgent: string) => {
    const frames: Frame[] = []
    let heldUntil = 0

    cy.intercept(new RegExp(`${path}/?$`), (request) => {
      // A page the browser already has comes back with no body to change.
      delete request.headers["if-none-match"]
      request.continue((response) => {
        response.body = String(response.body).replace(/<script type="module"/g, '<script type="held"')
      })
    })
    visitAs(path, userAgent, (page) => {
      const record = () => {
        frames.push({ at: page.performance.now(), ...readFrame(page.document) })
        next = page.requestAnimationFrame(record)
      }
      let next = page.requestAnimationFrame(record)
      stopRecording = () => page.cancelAnimationFrame(next)
    })

    cy.window().should(({ performance }) => {
      expect(performance.getEntriesByName("first-contentful-paint"), "first paint").to.have.length(1)
      // Text is as wide as its final font only once that font has loaded.
      expect(frames[frames.length - 1].fonts, "fonts in the last frame").to.eq("loaded")
    })
    cy.get<HTMLScriptElement>('script[type="held"]')
      .should("have.length", 1)
      .then(([held]) => {
        const script = held.ownerDocument.createElement("script")
        script.type = "module"
        script.text = held.text
        heldUntil = frames.length
        held.replaceWith(script)
      })
    waitForStartup()

    return cy.window().then((page) => {
      const startedAt = frames.length
      cy.wrap(frames, { log: false }).should((all) => expect(all.length, "a frame of the started page").to.be.greaterThan(startedAt))
      return cy.then(() => {
        stopRecording()

        // A frame is recorded just before it is painted.
        const [{ paintTime }] = page.performance.getEntriesByName("first-contentful-paint") as (PerformanceEntry & { paintTime: number })[]
        expect(paintTime, "time of the first paint, from Chromium 145").to.be.a("number")
        const firstPainted = frames.filter(({ at }) => at <= paintTime).length - 1
        expect(firstPainted, "the first painted frame").to.be.within(0, heldUntil - 1)

        return { painted: frames.slice(firstPainted), sinceHeld: frames.slice(heldUntil - 1), started: frames[frames.length - 1] }
      })
    })
  }

  const expectNothingMoves = ({ painted, sinceHeld, started }: { painted: Frame[]; sinceHeld: Frame[]; started: Frame }) => {
    painted.forEach(({ pictures }, frame) => expect(pictures, `pictures in frame ${frame} since the first paint`).to.deep.eq(started.pictures))
    sinceHeld.forEach(({ layout }, frame) => expect(layout, `layout in frame ${frame} since the scripts ran`).to.deep.eq(started.layout))
  }

  for (const path of ["/connect", "/connect-with-me"]) {
    it(`has the Wallet badge in its place on an iPhone on ${path}`, () => {
      cy.viewport(393, 690)
      recordFrames(path, IPHONE).then((frames) => {
        expect(frames.started.pictures.join("\n"), "pictures on the page").to.match(new RegExp(`^${badge}:`, "m"))
        expectNothingMoves(frames)
      })
    })

    it(`shows no Wallet badge and leaves no gap for it on Android on ${path}`, () => {
      cy.viewport(393, 690)
      recordFrames(path, ANDROID).then((frames) => {
        expect(frames.started.pictures.join("\n"), "pictures on the page").not.to.contain(badge)
        expectNothingMoves(frames)
      })
      expectNoSpaceFor('a[href$=".pkpass"]')
    })
  }
})
