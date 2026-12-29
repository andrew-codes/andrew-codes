import { execFileSync } from "node:child_process"
import { createHash } from "node:crypto"
import { mkdirSync, readdirSync, writeFileSync } from "node:fs"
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

// A throwaway root, intermediate and a certificate shaped like Apple's Pass
// Type ID certificate, since the real key is not in the project.
const standInCertificates = (directory: string) => {
  const path = (name: string) => join(directory, name)
  const openssl = (...args: string[]) => execFileSync("openssl", args, { stdio: "pipe" })
  const issue = (name: string, subject: string, issuer: string, extensions: string) => {
    openssl("req", "-newkey", "rsa:2048", "-nodes", "-subj", subject, "-keyout", path(`${name}-key.pem`), "-out", path(`${name}-request.pem`))
    openssl(
      "x509",
      "-req",
      "-in",
      path(`${name}-request.pem`),
      "-CA",
      path(`${issuer}.pem`),
      "-CAkey",
      path(`${issuer}-key.pem`),
      "-CAcreateserial",
      "-days",
      "1",
      "-extfile",
      path(extensions),
      "-out",
      path(`${name}.pem`),
    )
  }

  writeFileSync(path("authority.cnf"), "basicConstraints=critical,CA:true\n")
  writeFileSync(path("leaf.cnf"), "basicConstraints=CA:false\n")
  openssl("req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "1", "-subj", "/CN=Stand-in root", "-keyout", path("root-key.pem"), "-out", path("root.pem"))
  issue("intermediate", "/CN=Stand-in intermediate", "root", "authority.cnf")
  issue("leaf", "/UID=pass.test.card/CN=Pass Type ID: pass.test.card/OU=TEAM123456/O=Stand In/C=US", "intermediate", "leaf.cnf")
}

const standInMaterial = async (directory: string) => {
  const read = (name: string) => readFile(join(directory, name), "utf8")
  return { certificate: await read("leaf.pem"), intermediate: await read("intermediate.pem"), privateKey: await read("leaf-key.pem") }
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
    await writeWalletCard(card, await standInMaterial(directory))
  }, 30_000)

  afterAll(() => rm(directory, { recursive: true, force: true }))

  it("is a pass with the site's colors, a QR code, both layouts, no featured actions and sharing left on", () => {
    const fields = (group: { key: string }[]) => group.map((field) => field.key)
    const { posterGeneric, generic, ...pass } = passOf(card)

    // Every top-level key is named, so featured actions or a sharing ban added
    // to the pass fail here.
    expect(pass).toEqual({
      formatVersion: 1,
      passTypeIdentifier: "pass.test.card",
      teamIdentifier: "TEAM123456",
      serialNumber: "andrew-smith",
      organizationName: expect.any(String),
      description: expect.any(String),
      backgroundColor: "rgb(26, 25, 23)",
      foregroundColor: "rgb(226, 224, 216)",
      labelColor: "rgb(158, 155, 145)",
      barcodes: [{ format: "PKBarcodeFormatQR", message: expect.any(String), messageEncoding: "iso-8859-1" }],
    })
    expect(Object.keys(posterGeneric)).toEqual(["primaryFields", "backFields"])
    expect(fields(posterGeneric.primaryFields)).toEqual(["name", "title", "company"])
    expect(Object.keys(generic)).toEqual(["primaryFields", "secondaryFields", "auxiliaryFields", "backFields"])
    expect([generic.primaryFields, generic.secondaryFields, generic.auxiliaryFields].map(fields)).toEqual([["name"], ["title"], ["company"]])
  })

  // The verifier trusts only the root, as a phone does, so the signature has to
  // carry the intermediate itself.
  it("lists every file in the manifest with its digest, and signs the manifest", async () => {
    const files = entries(card).filter((name) => name !== "manifest.json" && name !== "signature")
    const manifest = JSON.parse(entry(card, "manifest.json").toString())

    expect(manifest).toEqual(Object.fromEntries(files.map((name) => [name, createHash("sha1").update(entry(card, name)).digest("hex")])))

    await writeFile(join(directory, "manifest.json"), entry(card, "manifest.json"))
    await writeFile(join(directory, "signature"), entry(card, "signature"))
    const verify = () =>
      execFileSync(
        "openssl",
        [
          "smime",
          "-verify",
          "-binary",
          "-inform",
          "DER",
          "-in",
          join(directory, "signature"),
          "-content",
          join(directory, "manifest.json"),
          "-CAfile",
          join(directory, "root.pem"),
          "-purpose",
          "any",
          "-out",
          "/dev/null",
        ],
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
  const pageUrl = `${profile.url}/connect/`
  const words = {
    name: profile.displayName,
    title: profile.currentRole.title,
    company: profile.currentRole.company,
  }
  const link = (url: string, shown: string) => ({ value: shown, attributedValue: `<a href='${url}'>${shown}</a>` })
  const [linkedin, github] = [getSocialLink("linkedin"), getSocialLink("github")]

  it.each(["posterGeneric", "generic"])("says in its %s layout what the profile says", (layout) => {
    const { backFields, ...front } = passOf(served)[layout]
    const shown = Object.fromEntries(Object.values<any>(front).flatMap((group) => group.map((field: any) => [field.key, field.value])))

    expect(shown).toEqual(words)
    expect(backFields).toEqual([
      expect.objectContaining(link(pageUrl, pageUrl.replace(/^https:\/\/|\/$/g, ""))),
      expect.objectContaining({ label: linkedin.label, ...link(linkedin.url, linkedin.action) }),
      expect.objectContaining({ label: github.label, ...link(github.url, github.action) }),
    ])
  })

  it("names the profile's owner and opens the card page from its QR code", () => {
    const pass = passOf(served)

    expect(pass.organizationName).toBe(profile.displayName)
    expect(pass.description).toBe(`${profile.displayName}'s business card`)
    expect(pass.barcodes[0].message).toBe(pageUrl)
  })
})

// Intent: the signing key never leaves the signing step, and a failed signing
// leaves the card the site serves as it was.
describe("handling the signing key", () => {
  let directory: string
  let temporary: string
  let shims: string
  let card: string
  const saved = { PATH: process.env.PATH, TMPDIR: process.env.TMPDIR, WALLET_PASS_KEY: process.env.WALLET_PASS_KEY }

  // Stands in front of a real program, to record what it can see when it runs.
  const shim = (program: string, after: string) => {
    const real = execFileSync("which", [program], { env: { ...process.env, PATH: saved.PATH } })
      .toString()
      .trim()
    const script = `#!/bin/sh
env > "${directory}/${program}.env"
find "${temporary}" -name key.pem > "${directory}/${program}.keys"
${after.replace("REAL", `"${real}"`)}
`
    writeFileSync(join(shims, program), script, { mode: 0o755 })
  }
  const seen = (name: string) => readFile(join(directory, name), "utf8")

  beforeAll(async () => {
    directory = await mkdtemp(join(tmpdir(), "wallet-card-key-test-"))
    standInCertificates(directory)
    temporary = join(directory, "tmp")
    shims = join(directory, "shims")
    card = join(directory, "card.pkpass")
    mkdirSync(temporary)
    mkdirSync(shims)
  }, 30_000)

  afterAll(async () => {
    for (const [name, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[name]
      else process.env[name] = value
    }
    await rm(directory, { recursive: true, force: true })
  })

  it("gives openssl and zip no key in their environment, removes the key file before packaging and leaves no file behind", async () => {
    const material = await standInMaterial(directory)
    shim("openssl", 'exec REAL "$@"')
    shim("zip", 'exec REAL "$@"')
    Object.assign(process.env, { PATH: `${shims}:${saved.PATH}`, TMPDIR: temporary, WALLET_PASS_KEY: "disposable-sentinel" })

    await writeWalletCard(card, material)

    for (const program of ["openssl", "zip"]) expect(await seen(`${program}.env`), program).not.toMatch(/WALLET_PASS_KEY|disposable-sentinel/)
    expect((await seen("openssl.keys")).trim()).toMatch(/key\.pem$/)
    expect(await seen("zip.keys")).toBe("")
    expect(readdirSync(temporary)).toEqual([])
  })

  it.each([
    ["openssl", "signing"],
    ["zip", "packaging"],
  ])("keeps the served card and no key file when %s fails at %s", async (program) => {
    const material = await standInMaterial(directory)
    shim("openssl", 'exec REAL "$@"')
    shim("zip", 'exec REAL "$@"')
    // zip writes part of an archive before it fails.
    shim(program, program === "zip" ? 'printf PK > "$3"; exit 1' : "exit 1")
    Object.assign(process.env, { PATH: `${shims}:${saved.PATH}`, TMPDIR: temporary })
    writeFileSync(card, "the card served before")

    await expect(writeWalletCard(card, material)).rejects.toThrow(program)

    expect(await readFile(card, "utf8")).toBe("the card served before")
    expect(readdirSync(directory).filter((name) => name.endsWith(".partial"))).toEqual([])
    expect(readdirSync(temporary)).toEqual([])
  })
})
