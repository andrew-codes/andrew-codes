import { renderToStaticMarkup } from "react-dom/server"
import { createRoutesStub } from "react-router"
import { describe, expect, it } from "vitest"
import { profile } from "../../data/profile"
import GlobalNav from "../MainNav"

describe("MainNav", () => {
  it("renders the site owner's identity and links to home and the resume", () => {
    const Stub = createRoutesStub([{ path: "/", Component: () => <GlobalNav /> }])

    const html = renderToStaticMarkup(<Stub initialEntries={["/"]} />)

    expect(html).toContain("James Andrew Smith")
    // Source: the ask that the navigation names the same job as /connect.
    expect(html).toContain(`>${profile.currentRole.title} @ ${profile.currentRole.company}<`)
    expect(html).toContain('href="/"')
    expect(html).toContain('href="/resume"')
  })

  it("links out to LinkedIn and GitHub profiles", () => {
    const Stub = createRoutesStub([{ path: "/", Component: () => <GlobalNav /> }])

    const html = renderToStaticMarkup(<Stub initialEntries={["/"]} />)

    expect(html).toContain('href="https://linkedin.com/in/JamesAndrewSmith"')
    expect(html).toContain('href="https://github.com/andrew-codes"')
  })
})
