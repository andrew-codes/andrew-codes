import { renderToStaticMarkup } from "react-dom/server"
import { createRoutesStub } from "react-router"
import { describe, expect, it } from "vitest"
import CallToAction from "../CallToAction"

const renderCta = (props: React.ComponentProps<typeof CallToAction>) => {
  const Stub = createRoutesStub([{ path: "/", Component: () => <CallToAction {...props} /> }])

  return renderToStaticMarkup(<Stub initialEntries={["/"]} />)
}

// Intent: under the name on a page, computers show Connect / Resume and Menu,
// and phones only Menu. The resume page is already the resume, so there the
// first of the two says Connect with me.
// Reads the text runs, leaving out the styles and the shortcut name inside a button.
const text = (markup: string) => Array.from(markup.matchAll(/<(style|kbd)[^>]*>.*?<\/\1>|<[^>]*>|([^<]+)/g), (match) => match[2] ?? "").join("")
const labels = (html: string) => Array.from(html.matchAll(/<(a|button) [^>]*>(.*?)<\/\1>/g), ([, , inner]) => text(inner))

describe("CallToAction", () => {
  it("shows Connect / Resume, to /connect until scripts run, and then Menu", () => {
    const html = renderCta({})

    expect(labels(html)).toEqual(["Connect / Resume", "Menu"])
    expect(html).toContain('href="/connect"')
  })

  it("says that Connect / Resume opens a dialog, and stays in the same tab", () => {
    const [connect] = renderCta({}).match(/<a [^>]*href="\/connect"[^>]*>/)!

    expect(connect).toContain('aria-haspopup="dialog"')
    expect(connect).not.toContain("target=")
  })

  it("shows Connect with me alone beside Menu where the page already offers the resume", () => {
    expect(labels(renderCta({ connectOnly: true }))).toEqual(["Connect with me", "Menu"])
  })

  it("renders a custom primary action as a link when given a path", () => {
    const html = renderCta({ primaryTitle: "Primary", primaryAction: "/primary" })

    expect(html).toContain("Primary")
    expect(html).toContain('href="/primary"')
  })

  it("has a Menu button that opens the palette before the page's scripts run", () => {
    const html = renderCta({})

    expect(html).toContain('commandfor="command-palette"')
    expect(html).toContain('command="show-modal"')
  })
})
