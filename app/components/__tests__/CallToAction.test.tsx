import { renderToStaticMarkup } from "react-dom/server"
import { createRoutesStub } from "react-router"
import { describe, expect, it } from "vitest"
import CallToAction from "../CallToAction"

const renderCta = (props: React.ComponentProps<typeof CallToAction>) => {
  const Stub = createRoutesStub([{ path: "/", Component: () => <CallToAction {...props} /> }])

  return renderToStaticMarkup(<Stub initialEntries={["/"]} />)
}

// Intent: under the name on a page, computers show Connect / Resume (View Resume
// on Connect with me) and Menu, and phones only Menu.
// Reads the text runs, leaving out the styles and the shortcut name inside a button.
const text = (markup: string) => Array.from(markup.matchAll(/<(style|kbd)[^>]*>.*?<\/\1>|<[^>]*>|([^<]+)/g), (match) => match[2] ?? "").join("")
const labels = (html: string) => Array.from(html.matchAll(/<(a|button) [^>]*>(.*?)<\/\1>/g), ([, , inner]) => text(inner))

describe("CallToAction", () => {
  it("shows Connect / Resume, to /connect-with-me, and then Menu", () => {
    const html = renderCta({})

    expect(labels(html)).toEqual(["Connect / Resume", "Menu"])
    expect(html).toContain('href="/connect-with-me"')
  })

  it("offers View Resume in a new tab, and no link to itself, on the connect variant", () => {
    const html = renderCta({ variant: "connect" })

    expect(labels(html)).toEqual(["View Resume", "Menu"])
    expect(html).not.toContain('href="/connect-with-me"')
    expect(html).toContain('target="_blank"')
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
