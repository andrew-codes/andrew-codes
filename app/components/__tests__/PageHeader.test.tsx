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
})

describe("PageHeader portrait", () => {
  it("renders an eager, high-priority profile image with alt text when given a portrait", () => {
    const html = renderToStaticMarkup(<PageHeader portrait={{ src: "/images/me.webp", alt: "A portrait" }} />)

    expect(html).toContain('src="/images/me.webp"')
    expect(html).toContain('alt="A portrait"')
    expect(html).toContain('loading="eager"')
  })

  it("renders no image without a portrait", () => {
    expect(renderToStaticMarkup(<PageHeader />)).not.toContain("<img")
  })
})
