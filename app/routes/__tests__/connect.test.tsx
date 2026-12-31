import QRCode from "qrcode"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"
import { createRoutesStub } from "react-router"
import CallToAction from "../../components/CallToAction"
import { ConnectPageContent, loader, meta } from "../connect"

// Intent: the QR code opens a card page where one button saves the contact,
// then LinkedIn, GitHub, the resume and the posts each have a button that asks
// for a new tab so the card stays open. The contact button does not, because an
// iPhone leaves an empty tab behind after saving the contact. The email is in
// the contact file only, never on the page. The line under the QR code links to
// the privacy page.
const renderPage = async () => {
  const { qrCodeSvg } = await loader({} as any)
  return renderToStaticMarkup(<ConnectPageContent qrCodeSvg={qrCodeSvg} />)
}

const linkTags = (html: string) => Array.from(html.matchAll(/<a [^>]*>/g), ([tag]) => tag)
const attribute = (tag: string, name: string) => tag.match(new RegExp(` ${name}="([^"]*)"`))?.[1]

describe("connect route", () => {
  it("shows the photo, name, job, the five actions and the QR code in that order", async () => {
    const html = await renderPage()

    const positions = ['src="/images/andrew-smith.webp"', ">Andrew Smith<", "Principal Software Engineer", "Atlassian", ">Save my contact<", ">LinkedIn<", ">GitHub<", ">Resume<", ">My posts<", "<svg xmlns"].map((part) => html.indexOf(part, html.indexOf("<img")))
    expect(positions).not.toContain(-1)
    expect(positions).toEqual([...positions].sort((a, b) => a - b))
  })

  it("points each link at the contact file, the profiles, the resume, the posts, the Wallet card and the privacy page", async () => {
    const html = await renderPage()

    expect(linkTags(html).map((tag) => attribute(tag, "href"))).toEqual(["/andrew-smith.vcf", "https://linkedin.com/in/JamesAndrewSmith", "https://github.com/andrew-codes", "/James%20Andrew%20Smith%20-%20Resume.pdf", "/posts/", "/andrew-smith.pkpass", "/privacy/"])
    expect(html).not.toMatch(/<a [^>]*\sdownload/)
  })

  it("opens every link but the two card files in a new tab and says so", async () => {
    const tags = linkTags(await renderPage())

    expect(tags.map((tag) => [attribute(tag, "target"), attribute(tag, "rel")])).toEqual([[undefined, undefined], ...Array(4).fill(["_blank", "noopener"]), [undefined, undefined], ["_blank", "noopener"]])
    expect(tags.map((tag) => attribute(tag, "aria-label"))).toEqual([undefined, "LinkedIn (opens in a new tab)", "GitHub (opens in a new tab)", "Resume (PDF, opens in a new tab)", "My posts (opens in a new tab)", undefined, "Privacy (opens in a new tab)"])
  })

  it("opens the same resume as View Resume", async () => {
    const Stub = createRoutesStub([{ path: "/", Component: () => <CallToAction variant="connect" secondaryTitle="Secondary" secondaryAction="/secondary" /> }])
    const viewResume = linkTags(renderToStaticMarkup(<Stub initialEntries={["/"]} />)).find((tag) => attribute(tag, "target") === "_blank")!
    const resume = linkTags(await renderPage()).find((tag) => attribute(tag, "aria-label")?.startsWith("Resume"))!

    expect(attribute(resume, "href")).toBe(attribute(viewResume, "href"))
  })

  it("names the resume and the posts in the page description", () => {
    const description = (meta({} as any) as { name?: string; content?: string }[]).find((entry) => entry.name === "description")?.content

    expect(description).toMatch(/resume/)
    expect(description).toMatch(/posts/)
  })

  it("loads a QR code that opens the card page", async () => {
    const { qrCodeSvg } = await loader({} as any)

    expect(qrCodeSvg).toBe(await QRCode.toString("https://andrew.codes/connect/", { type: "svg", margin: 4 }))
  })

  it("shows no email address", async () => {
    expect(await renderPage()).not.toMatch(/@andrew\.codes|mailto:/)
  })
})

describe("connect route (conference QR page) is unaffected by connect-with-me", () => {
  it("does not render the call to action or link to connect-with-me", async () => {
    const html = await renderPage()

    expect(html).not.toContain("Connect / Resume")
    expect(html).not.toContain("connect-with-me")
  })
})
