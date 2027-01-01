import { spawnSync } from "node:child_process"
import { generateKeyPairSync, verify } from "node:crypto"
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { describe, expect, it } from "vitest"
import { getSocialLink, profile } from "../../../data/profile"
import { buildSaveLink } from "../auth"
import { buildClass, buildObject, DEMO_IDS } from "../pass"
import { differences, setObjectText, syncResource } from "../sync"

describe("the Google Wallet pass", () => {
  // Intent: the approved card has no photo, and no private contact details.
  it("shows the shared public card and no image or private detail", () => {
    const object = buildObject(DEMO_IDS)

    expect(object.header.defaultValue.value).toBe(profile.displayName)
    expect(object.barcode.value).toBe("https://andrew.codes/connect/")
    expect(object.textModulesData.map((module) => module.body)).toEqual([profile.currentRole.title, profile.currentRole.company, "January 2027"])
    expect(object.linksModuleData.uris.map((link) => link.uri)).toEqual([
      "https://andrew.codes/connect/",
      getSocialLink("linkedin").url,
      getSocialLink("github").url,
      "https://andrew.codes/posts/",
      "https://andrew.codes/resume/",
    ])
    expect(JSON.stringify([buildClass(DEMO_IDS), object])).not.toMatch(/image|logo|\.pdf|mailto:|tel:/i)
  })

  it("signs a save link that names the one demo object and nothing else", async () => {
    const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048, privateKeyEncoding: { type: "pkcs8", format: "pem" }, publicKeyEncoding: { type: "spki", format: "pem" } })

    const link = await buildSaveLink({ email: "demo@example.iam.gserviceaccount.com", privateKey }, DEMO_IDS, 1_800_000_000_000)
    expect(link).toMatch(/^https:\/\/pay\.google\.com\/gp\/v\/save\/[\w-]+\.[\w-]+\.[\w-]+$/)
    const [header, claims, signature] = link.slice(link.lastIndexOf("/") + 1).split(".")

    expect(verify("RSA-SHA256", Buffer.from(`${header}.${claims}`), publicKey, Buffer.from(signature, "base64url"))).toBe(true)
    expect(JSON.parse(Buffer.from(claims, "base64url").toString())).toEqual({
      iss: "demo@example.iam.gserviceaccount.com",
      aud: "google",
      typ: "savetowallet",
      iat: 1_800_000_000,
      origins: ["https://andrew.codes"],
      payload: { genericObjects: [{ id: DEMO_IDS.objectId, classId: DEMO_IDS.classId }] },
    })
  })
})

// Rule: after a publish, Google shows what the site publishes; only the fields
// that differed were sent, and nothing was sent when none did. Checked for
// every set of stale fields, with them changed, absent or, for a list, holding
// one entry more, as after a link is taken off the card.
describe("publishing to Google", () => {
  type Fields = Record<string, unknown>
  const API = "https://walletobjects.googleapis.com/walletobjects/v1"

  // Google answers some values in their old spellings, and with fields of its
  // own beside the ones it was given.
  const OLD: Record<string, string> = { MULTIPLE_HOLDERS: "multipleHolders", GENERIC_OTHER: "genericOther", ACTIVE: "active", QR_CODE: "qrCode" }
  const annotated = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(annotated)
    if (value === null || typeof value !== "object") return typeof value === "string" ? (OLD[value] ?? value) : value
    return { ...Object.fromEntries(Object.entries(value).map(([field, inner]) => [field, annotated(inner)])), kind: "walletobjects#added" }
  }
  const stale = (value: unknown): unknown => {
    if (Array.isArray(value)) return [stale(value[0]), ...value.slice(1)]
    if (value === null || typeof value !== "object") return `${value} before`
    const [first, ...rest] = Object.entries(value)
    return Object.fromEntries([[first[0], stale(first[1])], ...rest])
  }

  // Anything without a list in it is changed instead.
  const longer = (value: unknown): unknown => {
    if (Array.isArray(value)) return [...value, value[0]]
    if (value === null || typeof value !== "object") return stale(value)
    const [first, ...rest] = Object.entries(value)
    return Object.fromEntries([[first[0], longer(first[1])], ...rest])
  }

  // Holds one resource; PATCH replaces the top-level fields it is sent.
  const google = (live?: Fields) => {
    const store = { live, reads: [] as string[], writes: [] as { method: string; url: string; body: Fields }[] }
    const request = (async (url: string, init: RequestInit) => {
      if (init.method === "GET") store.reads.push(url)
      if (init.method === "GET") return store.live ? Response.json(store.live) : new Response("", { status: 404 })
      const body = JSON.parse(init.body as string)
      store.writes.push({ method: init.method!, url, body })
      store.live = annotated(init.method === "POST" ? body : { ...store.live, ...body }) as Fields
      return Response.json(store.live)
    }) as typeof fetch
    return { store, request }
  }

  it.each([
    ["genericClass", buildClass(DEMO_IDS)],
    ["genericObject", buildObject(DEMO_IDS)],
  ] as const)("brings a %s to the published one, sending only what differs", async (kind, wanted) => {
    const fields = Object.keys(wanted).filter((field) => field !== "id")

    for (const way of ["changed", "absent", "longer"]) {
      for (let set = 0; set < 2 ** fields.length; set++) {
        const differing = fields.filter((_, index) => set & (1 << index))
        const live = annotated(wanted) as Fields
        for (const field of differing) {
          if (way === "absent") delete live[field]
          else live[field] = way === "changed" ? stale(live[field]) : longer(live[field])
        }
        const name = `${way}: ${differing.join(" ")}`
        const { store, request } = google(live)

        const first = await syncResource(kind, wanted, "token", request)
        const again = await syncResource(kind, wanted, "token", request)

        expect(first, name).toEqual(differing.length ? { outcome: "patched", fields: differing } : { outcome: "unchanged" })
        expect(store.writes, name).toEqual(differing.length ? [{ method: "PATCH", url: `${API}/${kind}/${wanted.id}`, body: Object.fromEntries(differing.map((field) => [field, (wanted as Fields)[field]])) }] : [])
        expect(store.live, name).toMatchObject(annotated(wanted) as Fields)
        expect(again, name).toEqual({ outcome: "unchanged" })
      }
    }
  })

  it("creates one that is missing, once", async () => {
    const { store, request } = google()

    await expect(syncResource("genericObject", buildObject(DEMO_IDS), "token", request)).resolves.toEqual({ outcome: "created" })
    await expect(syncResource("genericObject", buildObject(DEMO_IDS), "token", request)).resolves.toEqual({ outcome: "unchanged" })
    expect(store.writes.map(({ method, url }) => [method, url])).toEqual([["POST", `${API}/genericObject`]])
    expect(new Set(store.reads)).toEqual(new Set([`${API}/genericObject/${DEMO_IDS.objectId}`]))
  })

  // Intent: showing a saved copy change writes that field and nothing else.
  it("changes only the named text of the object that is there", async () => {
    const wanted = buildObject(DEMO_IDS)
    const { store, request } = google(annotated({ ...wanted, header: "left as it is" }) as Fields)

    await setObjectText(DEMO_IDS.objectId, "updated", "Demo update check", "token", request)

    expect(store.writes).toEqual([{ method: "PATCH", url: `${API}/genericObject/${DEMO_IDS.objectId}`, body: { textModulesData: expect.any(Array) } }])
    expect((store.live!.textModulesData as { body: string }[]).map((module) => module.body)).toEqual([profile.currentRole.title, profile.currentRole.company, "Demo update check"])
    const missing = google()
    await expect(setObjectText(DEMO_IDS.objectId, "updated", "x", "token", missing.request)).rejects.toThrow("no object")
    expect(missing.store.writes).toEqual([])
  })

  // A publish that reports no change says nothing of fields this site never set.
  it("reads back an image or changed text that the site did not publish", () => {
    const wanted = buildObject(DEMO_IDS)

    expect(differences(annotated(wanted) as Fields, wanted)).toEqual([])
    expect(differences({ ...(annotated(wanted) as Fields), heroImage: { sourceUri: {} }, header: "other" }, wanted)).toEqual(["header", "heroImage"])
    const nested = annotated(wanted) as any
    nested.header.translatedValues = [{ language: "fr", value: "other" }]
    nested.textModulesData[0].localizedBody = { defaultValue: { value: "other" } }
    nested.barcode.alternateText = "other"
    expect(differences(nested, wanted)).toEqual(["header.translatedValues", "textModulesData[0].localizedBody", "barcode.alternateText"])
  })

  // An answer other than "not found" must not be taken for a missing pass.
  it("writes nothing when Google refuses the read", async () => {
    const methods: string[] = []
    const request = (async (_url: string, init: RequestInit) => {
      methods.push(init.method!)
      return new Response("denied", { status: 403 })
    }) as typeof fetch

    await expect(syncResource("genericObject", buildObject(DEMO_IDS), "token", request)).rejects.toThrow("403")
    expect(methods).toEqual(["GET"])
  })
})

// The save link is private. Both refusals come before Google is asked anything:
// the key given here is no key, so a run that got that far would fail otherwise.
describe("the demo script's output file", () => {
  const run = (out: string) => spawnSync("node", ["scripts/google-wallet-demo.ts", "--account", "demo@example.invalid", "--out", out], { env: { ...process.env, GOOGLE_WALLET_DEMO_KEY: "no-key" }, encoding: "utf8" })

  it("is refused in a folder others can open, and over an existing file", () => {
    const folder = mkdtempSync(join(tmpdir(), "google-wallet-demo-test-"))
    try {
      chmodSync(folder, 0o755)
      expect(run(join(folder, "link.json")).stderr).toContain("mode 700")
      expect(existsSync(join(folder, "link.json"))).toBe(false)

      chmodSync(folder, 0o700)
      writeFileSync(join(folder, "link.json"), "kept")
      expect(run(join(folder, "link.json")).stderr).toContain("EEXIST")
      expect(readFileSync(join(folder, "link.json"), "utf8")).toBe("kept")

      // Owner-only, but inside the working copy, which the build may publish.
      const published = mkdtempSync(join("app/public", "google-wallet-demo-test-"))
      try {
        expect(run(join(published, "link.json")).stderr).toContain("outside any working copy")
        expect(existsSync(join(published, "link.json"))).toBe(false)
      } finally {
        rmSync(published, { recursive: true, force: true })
      }
    } finally {
      rmSync(folder, { recursive: true, force: true })
    }
  })
})
