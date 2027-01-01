import { generateKeyPairSync, verify } from "node:crypto"
import { describe, expect, it } from "vitest"
import { getSocialLink, profile } from "../../../data/profile"
import { buildSaveLink } from "../auth"
import { buildClass, buildObject, DEMO_IDS } from "../pass"
import { syncResource } from "../sync"

describe("the Google Wallet pass", () => {
  // Intent: the approved card has no photo, and no private contact details.
  it("shows the shared public card and no image or private detail", () => {
    const object = buildObject(DEMO_IDS)

    expect(object.header.defaultValue.value).toBe(profile.displayName)
    expect(object.barcode.value).toBe("https://andrew.codes/connect/")
    expect(object.textModulesData.map((module) => module.body)).toEqual([profile.currentRole.title, profile.currentRole.company, "January 2027"])
    expect(object.linksModuleData.uris.map((link) => link.uri)).toEqual(["https://andrew.codes/connect/", getSocialLink("linkedin").url, getSocialLink("github").url, "https://andrew.codes/posts/"])
    expect(JSON.stringify([buildClass(DEMO_IDS), object])).not.toMatch(/image|logo|\.pdf|mailto:|tel:/i)
  })

  it("signs a save link that names the one demo object and nothing else", async () => {
    const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048, privateKeyEncoding: { type: "pkcs8", format: "pem" }, publicKeyEncoding: { type: "spki", format: "pem" } })

    const link = await buildSaveLink({ email: "demo@example.iam.gserviceaccount.com", privateKey }, DEMO_IDS, 1_800_000_000_000)
    const [header, claims, signature] = link.replace("https://pay.google.com/gp/v/save/", "").split(".")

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

  // Google answers with fields of its own beside the ones it was given.
  const annotated = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(annotated)
    if (value === null || typeof value !== "object") return value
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
    const store = { live, writes: [] as { method: string; body: Fields }[] }
    const request = (async (_url: string, init: RequestInit) => {
      if (init.method === "GET") return store.live ? Response.json(store.live) : new Response("", { status: 404 })
      const body = JSON.parse(init.body as string)
      store.writes.push({ method: init.method!, body })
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
        expect(store.writes, name).toEqual(differing.length ? [{ method: "PATCH", body: Object.fromEntries(differing.map((field) => [field, (wanted as Fields)[field]])) }] : [])
        expect(store.live, name).toMatchObject(wanted as Fields)
        expect(again, name).toEqual({ outcome: "unchanged" })
      }
    }
  })

  it("creates one that is missing, once", async () => {
    const { store, request } = google()

    await expect(syncResource("genericObject", buildObject(DEMO_IDS), "token", request)).resolves.toEqual({ outcome: "created" })
    await expect(syncResource("genericObject", buildObject(DEMO_IDS), "token", request)).resolves.toEqual({ outcome: "unchanged" })
    expect(store.writes.map((write) => write.method)).toEqual(["POST"])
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
