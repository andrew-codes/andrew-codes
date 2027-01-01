import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"
import { profile } from "../../data/profile"
import PageHeader from "../PageHeader"

describe("PageHeader", () => {
  it("renders the site owner's name, current title and employer, and any children", () => {
    const html = renderToStaticMarkup(
      <PageHeader>
        <div>child content</div>
      </PageHeader>,
    )

    expect(html).toContain("Andrew Smith")
    // Source: the ask that the header names the same job as /connect.
    expect(html).toContain(`>${profile.currentRole.title}<`)
    expect(html).toContain(`>@ ${profile.currentRole.company}<`)
    expect(html).toContain("child content")
  })

  it("renders no image", () => {
    expect(renderToStaticMarkup(<PageHeader />)).not.toContain("<img")
  })
})
