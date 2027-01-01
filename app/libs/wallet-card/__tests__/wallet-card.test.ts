import { execFileSync, spawnSync } from "node:child_process"
import { createHash } from "node:crypto"
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs"
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { dirname, join, relative } from "node:path"
import sharp from "sharp"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { getSocialLink, profile } from "../../../data/profile"
import { walletCard } from "../../../data/wallet-card"
import { toCanonicalUrl } from "../../meta"
import { readCardDetails } from "../details"
import { buildPassImages } from "../images.server"
import { buildPass } from "../pass"
import { buildCardFiles, writeWalletCard } from "../sign.server"

const entry = (card: string, name: string) => execFileSync("unzip", ["-p", card, name], { maxBuffer: 16 * 1024 * 1024 })
const entries = (card: string) => execFileSync("unzip", ["-Z1", card]).toString().trim().split("\n")
const passOf = (card: string) => JSON.parse(entry(card, "pass.json").toString())

// Every file is in the manifest with its digest, and the signature over the
// manifest verifies against the trusted certificate.
const expectIntact = async (card: string, scratch: string, trust: string[]) => {
  const files = entries(card).filter((name) => name !== "manifest.json" && name !== "signature")
  const manifest = JSON.parse(entry(card, "manifest.json").toString())

  expect(manifest).toEqual(Object.fromEntries(files.map((name) => [name, createHash("sha1").update(entry(card, name)).digest("hex")])))

  await writeFile(join(scratch, "manifest.json"), entry(card, "manifest.json"))
  await writeFile(join(scratch, "signature"), entry(card, "signature"))
  const verify = () =>
    execFileSync("openssl", ["smime", "-verify", "-binary", "-inform", "DER", "-in", join(scratch, "signature"), "-content", join(scratch, "manifest.json"), ...trust, "-purpose", "any", "-out", "/dev/null"], {
      stdio: "pipe",
    })
  expect(verify).not.toThrow()
}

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
  it("puts the update month last in both layouts", () => {
    const pass = buildPass({ passTypeIdentifier: "pass.test.card", teamIdentifier: "TEAM123456" })
    for (const layout of [pass.posterGeneric, pass.generic]) {
      expect(layout.backFields.at(-1)).toEqual({ key: "updated", label: "Card updated", value: "January 2027" })
    }
  })

  let directory: string
  let card: string

  beforeAll(async () => {
    directory = await mkdtemp(join(tmpdir(), "wallet-card-test-"))
    standInCertificates(directory)
    card = join(directory, "card.pkpass")
    await writeWalletCard(card, await standInMaterial(directory))
  }, 30_000)

  afterAll(() => rm(directory, { recursive: true, force: true }))

  it("is a pass with the site's colors, a QR code for the card page, both layouts, no featured actions and sharing left on", () => {
    const keys = (group: { key: string }[]) => group.map((field) => field.key)
    const pass = passOf(card)

    expect(pass).toMatchObject({
      formatVersion: 1,
      passTypeIdentifier: "pass.test.card",
      teamIdentifier: "TEAM123456",
      backgroundColor: "rgb(26, 25, 23)",
      foregroundColor: "rgb(226, 224, 216)",
      labelColor: "rgb(158, 155, 145)",
    })
    // The approved destination, typed: the site's address is already printed.
    expect(pass.barcodes).toEqual([expect.objectContaining({ format: "PKBarcodeFormatQR", message: "https://andrew.codes/connect/" })])
    expect(pass.sharingProhibited).toBeFalsy()
    for (const layout of [pass, pass.posterGeneric, pass.generic]) expect(layout).not.toHaveProperty("featuredActions")
    // Intent: the title is shown whole on an iPhone, where fields in one place
    // share a row and are cut to fit it.
    expect(keys(pass.posterGeneric.primaryFields)).toEqual(["title"])
    for (const place of ["headerFields", "footerFields"]) expect(pass.posterGeneric).not.toHaveProperty(place)
    expect([pass.generic.primaryFields, pass.generic.secondaryFields, pass.generic.auxiliaryFields].map(keys)).toEqual([["name"], ["company"], ["title"]])
  })

  // The verifier trusts only the root, as a phone does, so the signature has to
  // carry the intermediate itself.
  it("lists every file in the manifest with its digest, and signs the manifest", async () => {
    await expectIntact(card, directory, ["-CAfile", join(directory, "root.pem")])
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

  // Intent: the round headshot with a rust ring on #1a1917, and the name under
  // it ("B: name under your photo"), sit above Apple's QR tile, which covers the
  // picture from 207 points down on an iPhone.
  it("draws the ringed headshot and the name on the site's background, clear of the QR tile", async () => {
    const { data, info } = await sharp(entry(card, "artwork@2x.png")).raw().toBuffer({ resolveWithObject: true })
    const color = (x: number, y: number) => `#${data.subarray((y * info.width + x) * info.channels, (y * info.width + x) * info.channels + 3).toString("hex")}`

    expect([info.width, info.height]).toEqual([716, 896])
    expect(color(358, 81)).toBe("#b85c38")
    expect(color(358, 70)).toBe("#1a1917")
    expect(color(250, 92)).toBe("#1a1917")
    expect(color(358, 200)).not.toBe("#1a1917")
    // The name's letters, in the text color, between the portrait and the tile.
    const inked = Array.from({ length: 60 }, (_, row) => Array.from({ length: info.width }, (_, x) => color(x, 340 + row))).flat()
    expect(inked).toContain("#e2e0d8")
    // Nothing of the portrait or name is left from a little above the tile down.
    const background = Buffer.from("1a1917", "hex")
    for (let start = 400 * info.width * info.channels; start < data.length; start += info.channels) {
      if (!data.subarray(start, start + 3).equals(background)) throw new Error(`The portrait or name reaches the QR tile at row ${Math.floor(start / info.channels / info.width)}`)
    }
  })

  // A profile name is text. Read as markup, a bare "&" or "<" stops the signing
  // run, and a tag changes what is drawn instead of showing.
  it("draws a name that holds markup characters as it is written", async () => {
    const owner = profile.displayName
    const inkedWidth = async (name: string) => {
      Object.assign(profile, { displayName: name })
      const { data, info } = await sharp((await buildPassImages())["artwork@2x.png"]).raw().toBuffer({ resolveWithObject: true })
      const columns = []
      for (let y = 340; y < 400; y++) for (let x = 0; x < info.width; x++) if (data.subarray((y * info.width + x) * info.channels).readUIntBE(0, 3) === 0xe2e0d8) columns.push(x)
      return Math.max(...columns) - Math.min(...columns)
    }

    try {
      expect(await inkedWidth("<i>AB</i>")).toBeGreaterThan(2 * (await inkedWidth("AB")))
      await expect(inkedWidth("A & <B")).resolves.toBeGreaterThan(0)
    } finally {
      Object.assign(profile, { displayName: owner })
    }
  })
})

// Intent: the card's words are the profile's. A test fails when the signed card
// the site serves was made before the profile changed.
describe("the signed card the site serves", () => {
  const served = join("app/public", walletCard.path)
  const pageUrl = toCanonicalUrl("/connect")
  const words = {
    name: profile.displayName,
    title: profile.currentRole.title,
    company: profile.currentRole.company,
  }
  const link = (url: string, shown: string) => ({ value: shown, attributedValue: `<a href='${url}'>${shown}</a>` })
  const [linkedin, github] = [getSocialLink("linkedin"), getSocialLink("github")]

  // Intent: "Atlassian should go above my title, not above my name". On iOS 27
  // the company captions the title and the name is part of the picture.
  it.each([
    ["posterGeneric", { title: words.title }, { key: "title", label: words.company }],
    ["generic", words, { key: "title", label: "Title" }],
  ])("says in its %s layout what the profile says", (layout, expected, captioned) => {
    const { backFields, additionalInfoFields: _underCard, ...front } = passOf(served)[layout]
    const shown = Object.fromEntries(Object.values<any>(front).flatMap((group) => group.map((field: any) => [field.key, field.value])))

    expect(shown).toEqual(expected)
    expect(Object.values<any>(front).flat().find((field: any) => field.key === captioned.key).label).toBe(captioned.label)
    expect(backFields).toEqual([
      expect.objectContaining({ label: "Start here", ...link(pageUrl, "Contact and all my links") }),
      expect.objectContaining({ label: linkedin.label, ...link(linkedin.url, linkedin.action) }),
      expect.objectContaining({ label: github.label, ...link(github.url, github.action) }),
      expect.objectContaining({ label: "Blog", ...link("https://andrew.codes/posts/", "Read my posts") }),
      expect.objectContaining({ label: "Resume", ...link(new URL(profile.resumeUrl, profile.url).href, "View my resume") }),
      { key: "updated", label: "Card updated", value: "January 2027" },
    ])
  })

  // Intent: "only if the card details change". The details are the manifest, so
  // signing today must list what the served card lists: its words, colors, links
  // and every picture. The name on iOS 27 is only pixels.
  it("is the card that signing today's profile would list, file for file", async () => {
    const { passTypeIdentifier, teamIdentifier } = passOf(served)
    const files = await buildCardFiles({ passTypeIdentifier, teamIdentifier }, new Uint8Array(readFileSync(served)).buffer)

    expect(JSON.parse(files["manifest.json"] as string), "The served card is out of date. Sign it again with scripts/sign-wallet-card.ts.").toEqual(JSON.parse(entry(served, "manifest.json").toString()))
  })

  // Apple's intermediate is the trust anchor: the project holds no Apple root.
  it("is signed under Apple's intermediate, with every file in its manifest", async () => {
    const scratch = await mkdtemp(join(tmpdir(), "wallet-card-served-test-"))
    try {
      await expectIntact(served, scratch, ["-partial_chain", "-CAfile", "app/libs/wallet-card/certificates/apple-wwdr-g4.pem"])
    } finally {
      await rm(scratch, { recursive: true, force: true })
    }
  })

  // Intent: a card asks for updates only as it was installed, so the published
  // card carries what the update service answers to.
  it("has the update address, serial number, token and pass type the update service expects", () => {
    const { webServiceURL, serialNumber, authenticationToken, passTypeIdentifier } = passOf(served)
    const { path: _path, ...expected } = walletCard

    expect({ webServiceURL, serialNumber, authenticationToken, passTypeIdentifier }).toEqual(expected)
  })

  // Intent: "The connect with me link on the wallet card does not open the link.
  // If this is not possible, then I want this area to provide very brief
  // instructions on how to get to my links by viewing the pass's details."
  it("says under the card how to reach the links in the pass's details", () => {
    const fields = passOf(served).posterGeneric.additionalInfoFields

    expect(fields).toEqual([{ key: "connect", label: "Connect with me", value: "Tap ••• above, then Pass Details" }])
  })

  it("names the profile's owner and opens the card page from its QR code", () => {
    const pass = passOf(served)

    expect(pass.organizationName).toBe(profile.displayName)
    expect(pass.description).toBe(`${profile.displayName}'s business card`)
    expect(pass.barcodes[0].message).toBe(pageUrl)
  })
})

// Intent: "only if the card details change in a deployment". Signing again
// without a change must not read as one, on this computer or another.
describe("signing a card again", () => {
  let directory: string
  let card: string

  const details = async () => readCardDetails(new Uint8Array(readFileSync(card)).buffer)
  const sign = async (options?: { renew: boolean }) => writeWalletCard(card, await standInMaterial(directory), options)

  beforeAll(async () => {
    directory = await mkdtemp(join(tmpdir(), "wallet-card-again-test-"))
    standInCertificates(directory)
    mkdirSync(join(directory, "public"))
    card = join(directory, "public", "card.pkpass")
  }, 30_000)

  afterAll(() => rm(directory, { recursive: true, force: true }))

  // Puts the card together again with one picture redrawn, as another computer
  // would have drawn it: every color value moved by so much.
  const redraw = async (name: string, by: number) => {
    const { data, info } = await sharp(entry(card, name)).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
    for (let at = 0; at < data.length; at++) data[at] = data[at] < 128 ? data[at] + by : data[at] - by
    const work = join(directory, "redrawn")
    mkdirSync(work, { recursive: true })
    execFileSync("unzip", ["-o", "-q", card, "-d", work])
    await sharp(data, { raw: info }).png().toFile(join(work, name))
    const manifest = JSON.parse(readFileSync(join(work, "manifest.json"), "utf8"))
    manifest[name] = createHash("sha1").update(readFileSync(join(work, name))).digest("hex")
    writeFileSync(join(work, "manifest.json"), JSON.stringify(manifest))
    execFileSync("zip", ["-X", "-q", "-r", card, "."], { cwd: work })
    return entry(card, name)
  }

  it("leaves the card alone when it would show nothing new, and signs it when told to renew with the same details", async () => {
    await expect(sign()).resolves.toBe(true)
    const [first, shown] = [readFileSync(card), await details()]

    await expect(sign()).resolves.toBe(false)
    expect(readFileSync(card).equals(first)).toBe(true)

    await expect(sign({ renew: true })).resolves.toBe(true)
    expect(await details()).toBe(shown)
  }, 30_000)

  it("keeps a picture that differs only as a redraw does, and replaces one that differs more", async () => {
    await sign()
    const redrawn = await redraw("thumbnail@2x.png", 2)
    const shown = await details()

    await expect(sign()).resolves.toBe(false)
    await sign({ renew: true })
    expect(entry(card, "thumbnail@2x.png").equals(redrawn)).toBe(true)
    expect(await details()).toBe(shown)

    const changed = await redraw("thumbnail@2x.png", 3)
    await expect(sign()).resolves.toBe(true)
    expect(entry(card, "thumbnail@2x.png").equals(changed)).toBe(false)
  }, 30_000)

  it("writes a new card when its words change", async () => {
    await sign()
    const shown = await details()
    const owner = profile.currentRole.title

    try {
      Object.assign(profile.currentRole, { title: "The next role" })
      await expect(sign()).resolves.toBe(true)
    } finally {
      Object.assign(profile.currentRole, { title: owner })
    }
    expect(await details()).not.toBe(shown)
  }, 30_000)
})

// Intent: the signing key never leaves the signing step or outlives it, and a
// run replaces the served card only by renaming its own finished archive over it.
describe("handling the signing key", () => {
  let directory: string
  let temporary: string
  let published: string
  let shims: string
  let card: string
  const saved = { PATH: process.env.PATH, TMPDIR: process.env.TMPDIR, WALLET_PASS_KEY: process.env.WALLET_PASS_KEY }

  // Stands in front of a real program, to note what it can reach when it runs.
  // Only yes or no is noted, never a value from the environment.
  const shim = (program: string, after: string) => {
    const real = execFileSync("which", [program], { env: { ...process.env, PATH: saved.PATH } })
      .toString()
      .trim()
    const script = `#!/bin/sh
if env | grep -qE 'WALLET_PASS_KEY|disposable-sentinel'; then echo yes; else echo no; fi >> "${directory}/${program}.reached"
grep -rl "PRIVATE KEY" "${temporary}" "${directory}"/.wallet-card-* >> "${directory}/${program}.keys"
${after.replace("REAL", `"${real}"`)}
`
    writeFileSync(join(shims, program), script, { mode: 0o755 })
  }
  const noted = (name: string) => readFile(join(directory, name), "utf8")
  const useShims = () => Object.assign(process.env, { PATH: `${shims}:${saved.PATH}`, TMPDIR: temporary, WALLET_PASS_KEY: "disposable-sentinel" })
  const stagingLeft = () => readdirSync(directory).filter((name) => name.startsWith(".wallet-card-"))

  beforeAll(async () => {
    directory = await mkdtemp(join(tmpdir(), "wallet-card-key-test-"))
    standInCertificates(directory)
    temporary = join(directory, "tmp")
    published = join(directory, "public")
    shims = join(directory, "shims")
    card = join(published, "card.pkpass")
    for (const folder of [temporary, published, shims]) mkdirSync(folder)
  }, 30_000)

  afterAll(async () => {
    for (const [name, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[name]
      else process.env[name] = value
    }
    await rm(directory, { recursive: true, force: true })
  })

  it("gives openssl and zip no key in their environment or in a named file, and leaves no file behind", async () => {
    const material = await standInMaterial(directory)
    shim("openssl", 'exec REAL "$@"')
    shim("zip", 'exec REAL "$@"')
    useShims()

    await writeWalletCard(card, material)

    for (const program of ["openssl", "zip"]) {
      expect(await noted(`${program}.reached`), program).toBe("no\n")
      expect(await noted(`${program}.keys`), program).toBe("")
    }
    expect(readdirSync(temporary)).toEqual([])
    expect(stagingLeft()).toEqual([])
  })

  // A killed process runs no cleanup, so whatever it wrote stays.
  it("leaves no private key on disk when the signing process is killed", async () => {
    shim("openssl", 'kill -9 "$PPID"')
    const signing = `
      import { readFile } from "node:fs/promises"
      import { writeWalletCard } from "./app/libs/wallet-card/sign.server.ts"
      const read = (name) => readFile(process.argv[1] + "/" + name, "utf8")
      await writeWalletCard(process.argv[1] + "/public/killed.pkpass", { certificate: await read("leaf.pem"), intermediate: await read("intermediate.pem"), privateKey: await read("leaf-key.pem") })
    `

    const run = spawnSync(process.execPath, ["--require", "./.pnp.cjs", "--experimental-loader", "./.pnp.loader.mjs", "--input-type=module", "-e", signing, directory], {
      env: { ...process.env, PATH: `${shims}:${saved.PATH}`, TMPDIR: temporary },
    })

    expect(run.signal).toBe("SIGKILL")
    const left = (folder: string) =>
      readdirSync(folder, { recursive: true, withFileTypes: true })
        .filter((found) => found.isFile())
        .map((found) => join(found.parentPath, found.name))
    const stranded = stagingLeft().map((name) => join(directory, name))
    expect(stranded).toHaveLength(1)
    expect([temporary, ...stranded].flatMap(left).filter((file) => readFileSync(file, "utf8").includes("PRIVATE KEY"))).toEqual([])
    expect(readdirSync(published)).not.toContain("killed.pkpass")

    for (const folder of [temporary, ...stranded]) await rm(folder, { recursive: true, force: true })
    mkdirSync(temporary)
  }, 30_000)

  it("stages each run's archive on its own, outside the published folder", async () => {
    const material = await standInMaterial(directory)
    shim("openssl", 'exec REAL "$@"')
    shim("zip", `echo "$3" >> "${directory}/archives"\nexec REAL "$@"`)
    useShims()

    await Promise.all([writeWalletCard(card, material, { renew: true }), writeWalletCard(card, material, { renew: true })])

    const archives = (await noted("archives")).trim().split("\n")
    expect(new Set(archives.map((archive) => dirname(archive))).size).toBe(2)
    for (const archive of archives) expect(relative(published, archive)).toMatch(/^\.\./)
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
    useShims()
    writeFileSync(card, "the card served before")

    await expect(writeWalletCard(card, material)).rejects.toThrow(program)

    expect(await readFile(card, "utf8")).toBe("the card served before")
    expect(stagingLeft()).toEqual([])
    expect(readdirSync(temporary)).toEqual([])
  })
})
