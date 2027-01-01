import { setTimeout as sleep } from "node:timers/promises"
import { setFlagsFromString } from "node:v8"
import { runInNewContext } from "node:vm"
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest"
import { walletCard } from "../../../app/data/wallet-card"
import { handleWallet } from "../wallet"
import { startWalletWorker, type WalletWorker } from "./wallet-harness"

// Intent: a card someone already added changes when Andrew's role or company
// changes, by Apple's protocol, with only a device code and a push token kept
// while the card is on the phone. The paths, statuses and bodies expected here
// are typed from Apple's documentation:
// https://developer.apple.com/documentation/walletpasses/adding-a-web-service-to-update-passes

// The shape a phone sends: 32 hex digits for itself, 64 for its push token.
const PHONE = "8f2a6c0de41b97533a0c5e7f91d2b846"
const PUSH_TOKEN = "3b1f9c62a7e04d58".repeat(4)
const NEW_PUSH_TOKEN = "c40d7e1a95b8632f".repeat(4)

const PASS = "pass.codes.andrew.card/andrew-smith"
const registrationPath = (phone = PHONE, pass = PASS) => `/wallet/v1/devices/${phone}/registrations/${pass}`
const authorized = { Authorization: `ApplePass ${walletCard.authenticationToken}` }
const registration = (pushToken: unknown = PUSH_TOKEN, headers: HeadersInit = authorized) => ({ method: "POST", headers, body: JSON.stringify({ pushToken }) })

let worker: WalletWorker

beforeAll(async () => {
  worker = await startWalletWorker()
})
afterAll(() => worker.close())
beforeEach(() => worker.setState([], { day: "", written: 0 }))

const listChanges = async (since?: string) => {
  const response = await worker.fetch(`/wallet/v1/devices/${PHONE}/registrations/pass.codes.andrew.card${since === undefined ? "" : `?passesUpdatedSince=${since}`}`)
  return { status: response.status, body: response.status === 200 ? await response.json() : undefined }
}
const fetchCard = (headers: HeadersInit = authorized) => worker.fetch(`/wallet/v1/passes/${PASS}`, { headers })

describe("a published card", () => {
  beforeAll(() => worker.publish("the card with the first role"))

  it("reaches a phone again after it changes, and leaves nothing stored once removed", async () => {
    expect((await worker.fetch(registrationPath(), registration())).status).toBe(201)
    expect((await worker.fetch(registrationPath(), registration())).status).toBe(200)
    expect(await worker.registrations()).toEqual([{ device_id: PHONE, push_token: PUSH_TOKEN }])

    const first = await listChanges()
    expect(first).toEqual({ status: 200, body: { serialNumbers: ["andrew-smith"], lastUpdated: expect.stringMatching(/^\d+$/) } })
    expect((await listChanges(first.body.lastUpdated)).status).toBe(204)

    await worker.publish("the card with the next role")
    const next = await listChanges(first.body.lastUpdated)
    expect(next.body.serialNumbers).toEqual(["andrew-smith"])
    const card = await fetchCard()
    expect(card.headers.get("Content-Type")).toBe("application/vnd.apple.pkpass")
    expect(await card.text()).toBe("the card with the next role")
    expect((await listChanges(next.body.lastUpdated)).status).toBe(204)

    expect((await worker.fetch(registrationPath(), { method: "DELETE", headers: authorized })).status).toBe(200)
    expect(await worker.registrations()).toEqual([])
  })

  // Apple's guide asks for the If-Modified-Since mechanism on this address:
  // https://developer.apple.com/library/archive/documentation/UserExperience/Conceptual/PassKit_PG/Updating.html
  it("sends the card only to a phone that does not hold this one", async () => {
    await worker.publish("the card with the first role")
    const dated = (await fetchCard()).headers.get("Last-Modified")!
    expect(Math.abs(Date.now() - Date.parse(dated))).toBeLessThan(60_000)
    expect((await fetchCard({ ...authorized, "If-Modified-Since": dated })).status).toBe(304)

    await worker.publish("the card with the next role")
    const next = await fetchCard({ ...authorized, "If-Modified-Since": dated })
    expect([next.status, await next.text()]).toEqual([200, "the card with the next role"])
    expect(Date.parse(next.headers.get("Last-Modified")!)).toBeGreaterThan(Date.parse(dated))
  })

  // An older card can be passed on after the change, so the phone's date for it
  // is later than the change.
  it("sends the card to a phone that names a date after the change", async () => {
    const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000).toUTCString()

    expect((await fetchCard({ ...authorized, "If-Modified-Since": tomorrow })).status).toBe(200)
  })

  it("keeps only the newest push token of a phone", async () => {
    await worker.fetch(registrationPath(), registration())

    expect((await worker.fetch(registrationPath(), registration(NEW_PUSH_TOKEN))).status).toBe(200)
    expect(await worker.registrations()).toEqual([{ device_id: PHONE, push_token: NEW_PUSH_TOKEN }])
  })

  // Intent: limit false registrations.
  it.each([
    ["no token", registrationPath(), registration(PUSH_TOKEN, {}), 401],
    ["a wrong token", registrationPath(), registration(PUSH_TOKEN, { Authorization: "ApplePass 00000000000000000000000000000000" }), 401],
    ["another card's serial number", registrationPath(PHONE, "pass.codes.andrew.card/someone-else"), registration(), 404],
    ["another pass type", registrationPath(PHONE, "pass.com.example.card/andrew-smith"), registration(), 404],
    ["a device code no phone sends", registrationPath("%3Cscript%3E"), registration(), 400],
    ["a push token Apple never gives out", registrationPath(), registration("not a token"), 400],
    ["a number for a push token", registrationPath(), registration(12345678), 400],
    ["a body that is not JSON", registrationPath(), { ...registration(), body: "pushToken" }, 400],
    ["a body far longer than a push token", registrationPath(), { ...registration(), body: JSON.stringify({ pushToken: PUSH_TOKEN }).padEnd(100_000) }, 400],
  ])("stores nothing for %s", async (_name, path, init, status) => {
    expect((await worker.fetch(path, init)).status).toBe(status)
    expect(await worker.registrations()).toEqual([])
  })

  it("keeps a registration when a removal has the wrong token", async () => {
    await worker.fetch(registrationPath(), registration())

    expect((await worker.fetch(registrationPath(), { method: "DELETE", headers: { Authorization: "ApplePass wrong" } })).status).toBe(401)
    expect(await worker.registrations()).toHaveLength(1)
  })

  it("does not serve the card without its token", async () => {
    expect((await fetchCard({})).status).toBe(401)
  })

  // Intent: nobody but the owner can change the card or send an update.
  it.each(["POST", "PUT", "PATCH", "DELETE"])("has no address where %s changes the card", async (method) => {
    const response = await worker.fetch(`/wallet/v1/passes/${PASS}`, { method, headers: authorized, body: "a forged card" })

    expect(response.status).toBe(405)
    expect(await (await fetchCard()).text()).not.toContain("forged")
  })

  // Intent: a hosted preview has the live database, so unmerged code there must
  // not reach the phones of real people.
  it.each([
    ["POST", registrationPath()],
    ["DELETE", registrationPath()],
    ["GET", `/wallet/v1/devices/${PHONE}/registrations/pass.codes.andrew.card`],
    ["GET", `/wallet/v1/passes/${PASS}`],
  ])("does nothing on a hosted preview for %s %s", async (method, path) => {
    await worker.setState([{ device_id: PHONE, push_token: PUSH_TOKEN }], { day: "", written: 0 })
    const init = method === "POST" ? registration(NEW_PUSH_TOKEN) : { method, headers: authorized }

    for (const preview of ["0c155fca-andrew-codes", "my-branch-andrew-codes"]) {
      expect((await handleWallet(new Request(`https://${preview}.example.workers.dev${path}`, init), worker.env())).status).toBe(404)
    }
    expect(await worker.registrations()).toEqual([{ device_id: PHONE, push_token: PUSH_TOKEN }])
  })

  // Intent: limit bulk registrations to 20 a minute from one network.
  const registerFrom = async (address: string, name: string) => {
    const headers = { ...authorized, "CF-Connecting-IP": address }
    return (await handleWallet(new Request(`https://andrew.codes${registrationPath(name)}`, registration(PUSH_TOKEN, headers)), worker.env())).status
  }
  const minute = () => Math.floor(Date.now() / 60_000)
  // One /64 can be written with "::" in different places, and two that differ
  // can look alike up to it.
  it.each([
    ["one address", ["203.0.113.7"], "198.51.100.4"],
    ["one home's IPv6 addresses", ["2001:db8:4:9::1", "2001:db8:4:9::2:1", "2001:DB8:4:9:0:0:0:3"], "2001:db8:4:a::1"],
    ["one IPv6 network written in two ways", ["2001:db8:0:1::1", "2001:db8::1:0:0:0:1"], "2001:db8::1"],
    ["one IPv6 network that ends in zeros", ["2001:db9::1", "2001:db9::2:1", "2001:db9:0:0:5::"], "2001:db9:0:2::1"],
  ])("takes 20 a minute from %s and still serves another", async (_name, addresses, other) => {
    const began = minute()
    const statuses = await Promise.all(Array.from({ length: 41 }, (_, index) => registerFrom(addresses[index % addresses.length], `flood-${index}`)))
    const accepted = statuses.filter((status) => status === 201).length

    expect(accepted).toBeGreaterThanOrEqual(20)
    // A new minute can begin in between, and only then can more be let in.
    expect(accepted).toBeLessThanOrEqual(20 * (1 + minute() - began))
    expect(statuses.filter((status) => status === 429)).toHaveLength(41 - accepted)
    expect(await worker.registrations()).toHaveLength(accepted)
    expect(await registerFrom(other, "someone-else")).toBe(201)
  })
})

// Intent: it must do no harm while no card exists yet.
describe("no published card", () => {
  beforeAll(() => worker.publish(undefined))

  it("stores no phone and offers no card", async () => {
    expect((await worker.fetch(registrationPath(), registration())).status).toBe(404)
    expect((await listChanges()).status).toBe(204)
    expect((await fetchCard()).status).toBe(404)
    expect(await worker.registrations()).toEqual([])
    expect(await worker.totals()).toEqual({ phones: 0, day: "", written: 0 })
  })

  it("offers a phone that registered earlier no change, and still lets it leave", async () => {
    await worker.setState([{ device_id: PHONE, push_token: PUSH_TOKEN }], { day: "", written: 0 })

    expect((await listChanges("1767139200")).status).toBe(204)
    expect((await worker.fetch(registrationPath(), { method: "DELETE", headers: authorized })).status).toBe(200)
    expect(await worker.registrations()).toEqual([])
  })
})

// These tests fail by chance when the harness hands out an answer that Node's
// garbage collector can still empty.
describe("the local Worker", () => {
  beforeAll(() => worker.publish("the card"))

  // What a collection empties is emptied a moment after it.
  const collectGarbage = async () => {
    setFlagsFromString("--expose-gc")
    const collect = runInNewContext("gc")
    for (let time = 0; time < 3; time++) {
      collect()
      await sleep(10)
    }
  }

  it.each([
    ["the site", () => fetchCard()],
    ["the assets binding", () => worker.env().ASSETS.fetch(new Request(`https://andrew.codes${walletCard.path}`))],
  ])("gives an answer from %s that can still be read after a garbage collection", async (_name, ask) => {
    const answer = await ask()
    await collectGarbage()

    expect(await answer.text()).toBe("the card")
  })
})
