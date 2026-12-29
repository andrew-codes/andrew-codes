import { execFileSync } from "node:child_process"
import { createHash } from "node:crypto"
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import sharp from "sharp"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { getSocialLink, profile, walletCard } from "../../../data/profile"
import { writeWalletCard } from "../sign.server"

const entry = (card: string, name: string) => execFileSync("unzip", ["-p", card, name], { maxBuffer: 16 * 1024 * 1024 })
const entries = (card: string) => execFileSync("unzip", ["-Z1", card]).toString().trim().split("\n")
const passOf = (card: string) => JSON.parse(entry(card, "pass.json").toString())

// A throwaway authority and a certificate shaped like Apple's Pass Type ID
// certificate, since the real key is not in the project.
const standInCertificates = (directory: string) => {
  const path = (name: string) => join(directory, name)
  const openssl = (...args: string[]) => execFileSync("openssl", args, { stdio: "pipe" })

  openssl("req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "1", "-subj", "/CN=Stand-in authority", "-keyout", path("ca-key.pem"), "-out", path("ca.pem"))
  openssl("req", "-newkey", "rsa:2048", "-nodes", "-subj", "/UID=pass.test.card/CN=Pass Type ID: pass.test.card/OU=TEAM123456/O=Stand In/C=US", "-keyout", path("key.pem"), "-out", path("request.pem"))
  openssl("x509", "-req", "-in", path("request.pem"), "-CA", path("ca.pem"), "-CAkey", path("ca-key.pem"), "-CAcreateserial", "-days", "1", "-out", path("certificate.pem"))
}

// Intent: one script signs a card for Wallet in the site's look, with the poster
// layout on iOS 27 and the generic one before it, a QR code for the card page,
// the page, LinkedIn and GitHub links in the details, and sharing left on.
describe("signing the Wallet card", () => {
  let directory: string
  let card: string

  beforeAll(async () => {
    directory = await mkdtemp(join(tmpdir(), "wallet-card-test-"))
    standInCertificates(directory)
    card = join(directory, "card.pkpass")
    const read = (name: string) => readFile(join(directory, name), "utf8")
    await writeWalletCard(card, { certificate: await read("certificate.pem"), intermediate: await read("ca.pem"), privateKey: await read("key.pem") })
  }, 30_000)

  afterAll(() => rm(directory, { recursive: true, force: true }))

  it("says who Andrew Smith is, with the card page in the QR code and the links in the details", () => {
    const links = [
      { key: "website", label: "My card", value: "andrew.codes/connect", attributedValue: "<a href='https://andrew.codes/connect/'>andrew.codes/connect</a>" },
      { key: "linkedin", label: "LinkedIn", value: "Connect on LinkedIn", attributedValue: "<a href='https://linkedin.com/in/JamesAndrewSmith'>Connect on LinkedIn</a>" },
      { key: "github", label: "GitHub", value: "Follow on GitHub", attributedValue: "<a href='https://github.com/andrew-codes'>Follow on GitHub</a>" },
    ]
    const name = { key: "name", value: "Andrew Smith" }
    const title = { key: "title", label: "Title", value: "Principal Software Engineer" }
    const company = { key: "company", label: "Company", value: "Atlassian" }

    // The whole file is named, so a featured action or a sharing ban added to
    // it fails here.
    expect(passOf(card)).toEqual({
      formatVersion: 1,
      passTypeIdentifier: "pass.test.card",
      teamIdentifier: "TEAM123456",
      serialNumber: "andrew-smith",
      organizationName: "Andrew Smith",
      description: "Andrew Smith's business card",
      backgroundColor: "rgb(26, 25, 23)",
      foregroundColor: "rgb(226, 224, 216)",
      labelColor: "rgb(158, 155, 145)",
      barcodes: [{ format: "PKBarcodeFormatQR", message: "https://andrew.codes/connect/", messageEncoding: "iso-8859-1" }],
      posterGeneric: { primaryFields: [name, title, company], backFields: links },
      generic: { primaryFields: [name], secondaryFields: [title], auxiliaryFields: [company], backFields: links },
    })
  })

  it("lists every file in the manifest with its digest, and signs the manifest", async () => {
    const files = entries(card).filter((name) => name !== "manifest.json" && name !== "signature")
    const manifest = JSON.parse(entry(card, "manifest.json").toString())

    expect(manifest).toEqual(Object.fromEntries(files.map((name) => [name, createHash("sha1").update(entry(card, name)).digest("hex")])))

    await writeFile(join(directory, "manifest.json"), entry(card, "manifest.json"))
    await writeFile(join(directory, "signature"), entry(card, "signature"))
    const verify = () =>
      execFileSync(
        "openssl",
        ["smime", "-verify", "-binary", "-inform", "DER", "-in", join(directory, "signature"), "-content", join(directory, "manifest.json"), "-CAfile", join(directory, "ca.pem"), "-purpose", "any", "-out", "/dev/null"],
        { stdio: "pipe" },
      )
    expect(verify).not.toThrow()
  })

  it("carries every picture Wallet asks for, and no key", () => {
    expect(entries(card).sort()).toEqual(
      [
        "artwork@2x.png",
        "artwork@3x.png",
        "icon.png",
        "icon@2x.png",
        "icon@3x.png",
        "logo@2x.png",
        "logo@3x.png",
        "manifest.json",
        "pass.json",
        "primaryLogo@2x.png",
        "primaryLogo@3x.png",
        "signature",
        "thumbnail@2x.png",
        "thumbnail@3x.png",
      ].sort(),
    )
  })

  // Intent: the round headshot with a rust ring on #1a1917 sits above Apple's
  // QR tile, which starts 253 points down the picture.
  it("draws the ringed headshot on the site's background, clear of the QR tile", async () => {
    const { data, info } = await sharp(entry(card, "artwork@2x.png")).raw().toBuffer({ resolveWithObject: true })
    const color = (x: number, y: number) => `#${data.subarray((y * info.width + x) * info.channels, (y * info.width + x) * info.channels + 3).toString("hex")}`

    expect([info.width, info.height]).toEqual([716, 896])
    expect(color(358, 123)).toBe("#b85c38")
    expect(color(358, 110)).toBe("#1a1917")
    expect(color(215, 140)).toBe("#1a1917")
    expect(color(358, 286)).not.toBe("#1a1917")
    expect(color(358, 480)).toBe("#1a1917")
  })
})

// Intent: the card's words are the profile's. A test fails when the signed card
// the site serves was made before the profile changed.
describe("the signed card the site serves", () => {
  const served = join("app/public", walletCard.path)

  it.each(["posterGeneric", "generic"])("says in its %s layout what the profile says", (layout) => {
    const pass = passOf(served)
    const front = Object.values(pass[layout])
      .flat()
      .map((field: any) => field.value)

    expect(front).toEqual(expect.arrayContaining([profile.displayName, profile.currentRole.title, profile.currentRole.company]))
    expect(pass[layout].backFields.map((field: any) => field.attributedValue)).toEqual([
      expect.stringContaining(`href='${profile.url}/connect/'`),
      expect.stringContaining(`href='${getSocialLink("linkedin").url}'`),
      expect.stringContaining(`href='${getSocialLink("github").url}'`),
    ])
    expect(pass.organizationName).toBe(profile.displayName)
    expect(pass.barcodes[0].message).toBe(`${profile.url}/connect/`)
  })
})
