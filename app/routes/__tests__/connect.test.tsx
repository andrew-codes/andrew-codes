import QRCode from "qrcode"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"
import { ConnectPageContent, loader } from "../connect"

// Intent: the QR code opens a card page where one button saves the contact,
// one opens LinkedIn and one opens GitHub. The email is in the contact file
// only, never on the page.
const renderPage = async () => {
  const { qrCodeSvg } = await loader({} as any)
  return renderToStaticMarkup(<ConnectPageContent qrCodeSvg={qrCodeSvg} />)
}

describe("connect route", () => {
  it("shows the photo, name, job, the three actions and the QR code in that order", async () => {
    const html = await renderPage()

    const positions = ['src="/images/andrew-smith.webp"', ">Andrew Smith<", "Principal Software Engineer", "Atlassian", "Save my contact", "Connect on LinkedIn", "Follow on GitHub", "<svg xmlns"].map((part) => html.indexOf(part, html.indexOf("<img")))
    expect(positions).not.toContain(-1)
    expect(positions).toEqual([...positions].sort((a, b) => a - b))
  })

  it("points each action at the contact file and the profiles", async () => {
    const html = await renderPage()

    const links = Array.from(html.matchAll(/<a [^>]*href="([^"]+)"/g), ([, href]) => href)
    expect(links).toEqual(["/andrew-smith.vcf", "https://linkedin.com/in/JamesAndrewSmith", "https://github.com/andrew-codes"])
    expect(html).not.toMatch(/<a [^>]*\sdownload/)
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
