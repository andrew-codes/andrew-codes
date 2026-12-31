import { execFile, execFileSync } from "node:child_process"
import { createHash } from "node:crypto"
import { readFileSync, writeFileSync } from "node:fs"
import { cp, mkdtemp, rm, writeFile } from "node:fs/promises"
import { createServer, type IncomingHttpHeaders, type Server } from "node:http"
import type { AddressInfo } from "node:net"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { setTimeout as sleep } from "node:timers/promises"
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest"
import { walletCard } from "../../../app/data/wallet-card"
import { startWalletWorker, type WalletWorker } from "./wallet-harness"

// Intent: "Deploying a new card with updates should auto trigger updating
// people's wallets. But only if the card details change in a deployment."
//
// The real scheduled handler runs in Cloudflare's own runtime against a local
// D1 database and the card the site serves. Only Apple is a stand-in, reached
// through a Worker bound where the certificate is, because its failures cannot
// be caused on demand. The answers are typed from Apple's documentation:
// https://developer.apple.com/documentation/usernotifications/handling-notification-responses-from-apns

// Every error Apple's page above lists.
const APPLE_ERRORS = {
  400: ["BadCollapseId", "BadDeviceToken", "BadExpirationDate", "BadMessageId", "BadPriority", "BadTopic", "DeviceTokenNotForTopic", "DuplicateHeaders", "IdleTimeout", "InvalidPushType", "MissingDeviceToken", "MissingTopic", "PayloadEmpty", "TopicDisallowed"],
  403: ["BadCertificate", "BadCertificateEnvironment", "ExpiredProviderToken", "Forbidden", "InvalidProviderToken", "MissingProviderToken", "UnrelatedKeyIdInToken", "BadEnvironmentKeyIdInToken"],
  404: ["BadPath"],
  405: ["MethodNotAllowed"],
  410: ["ExpiredToken", "Unregistered"],
  413: ["PayloadTooLarge"],
  429: ["TooManyProviderTokenUpdates", "TooManyRequests"],
  500: ["InternalServerError"],
  503: ["ServiceUnavailable", "Shutdown"],
}

type Contact = { url: string; method: string; headers: IncomingHttpHeaders; body: string }
type AppleAnswer = { status: number; reason?: string } | "no answer"

const served = resolve("app/public", walletCard.path.slice(1))

let folder: string
let worker: WalletWorker
let apple: Server
let contacts: Contact[]
let answers: Map<string, AppleAnswer>
let answerAfterMs: number
// What happens once, while Apple is being asked.
let meanwhile: (() => Promise<unknown>) | undefined
let published: Uint8Array | undefined

// The card the site serves, a copy signed again, and two that show something new.
let cards: Record<"today" | "signedAgain" | "next" | "third", Uint8Array>

// Read with unzip and Node's own hash, not with the code under test.
const detailsOf = (card: Uint8Array) => {
  const file = join(folder, "read.pkpass")
  writeFileSync(file, card)
  return createHash("sha256")
    .update(execFileSync("unzip", ["-p", file, "manifest.json"]))
    .digest("hex")
}

// The served card with some of its files written anew.
const repack = async (name: string, change: (work: string) => Promise<string[]>) => {
  const work = await mkdtemp(join(folder, `${name}-`))
  const card = join(folder, `${name}.pkpass`)
  await cp(served, card)
  execFileSync("unzip", ["-q", card, "-d", work])
  execFileSync("zip", ["-X", "-q", card, ...(await change(work))], { cwd: work })
  return readFileSync(card)
}
const withTitle = (name: string, title: string) =>
  repack(name, async (work) => {
    const read = (file: string) => JSON.parse(readFileSync(join(work, file), "utf8"))
    const pass = read("pass.json")
    pass.posterGeneric.primaryFields[0].value = title
    await writeFile(join(work, "pass.json"), JSON.stringify(pass))
    const manifest = read("manifest.json")
    manifest["pass.json"] = createHash("sha1")
      .update(readFileSync(join(work, "pass.json")))
      .digest("hex")
    await writeFile(join(work, "manifest.json"), JSON.stringify(manifest))
    return ["pass.json", "manifest.json"]
  })

beforeAll(async () => {
  folder = await mkdtemp(join(tmpdir(), "wallet-signal-"))
  cards = {
    today: readFileSync(served),
    signedAgain: await repack("signed-again", async (work) => {
      await writeFile(join(work, "signature"), "another signature of the same manifest")
      return ["signature"]
    }),
    next: await withTitle("next", "The next role"),
    third: await withTitle("third", "The role after that"),
  }

  apple = createServer(async (request, response) => {
    let body = ""
    for await (const chunk of request) body += chunk
    const { "x-url": url, "x-method": method, ...headers } = request.headers
    contacts.push({ url: String(url), method: String(method), headers, body })
    const act = meanwhile
    meanwhile = undefined
    await act?.()
    await sleep(answerAfterMs)
    const answer = answers.get(String(url).split("/").at(-1)!) ?? { status: 200 }
    if (answer === "no answer") return response.writeHead(599).end()
    response.writeHead(answer.status).end(answer.reason && JSON.stringify({ reason: answer.reason }))
  })
  await new Promise<void>((ready) => apple.listen(0, "127.0.0.1", ready))
  const relay = join(folder, "apple.mjs")
  await writeFile(
    relay,
    `export default { async fetch(request) {
      const headers = new Headers(request.headers)
      headers.set("x-url", request.url)
      headers.set("x-method", request.method)
      const response = await fetch("http://127.0.0.1:${(apple.address() as AddressInfo).port}/", { method: "POST", headers, body: await request.arrayBuffer() })
      if (response.status === 599) throw new Error("no answer")
      return response
    } }`,
  )
  worker = await startWalletWorker({ apple: relay })
})
afterAll(async () => {
  apple.closeAllConnections()
  apple.close()
  await worker.close()
  await rm(folder, { recursive: true })
})

const deploy = async (card: Uint8Array | undefined) => {
  if (card === published) return
  await worker.publish(card)
  published = card
}
const check = () => worker.scheduled()
// A new card is sent on the second check that reads it.
const checkTwice = async () => {
  await check()
  await check()
}
const tokenOf = (index: number) => index.toString(16).padStart(64, "a")
const tokens = (count: number) => Array.from({ length: count }, (_, index) => tokenOf(index))
const signalled = () => contacts.map((contact) => contact.url.split("/").at(-1)!).sort()
const storedTokens = async () => (await worker.registrations()).map((row) => row.push_token)
const status = async () => (await worker.fetch("/wallet/status")).json()
const phone = (method: "POST" | "DELETE", device: string, pushToken: string) => {
  const init = { method, headers: { Authorization: `ApplePass ${walletCard.authenticationToken}` }, ...(method === "POST" && { body: JSON.stringify({ pushToken }) }) }
  return worker.fetch(`/wallet/v1/devices/${device}/registrations/pass.codes.andrew.card/andrew-smith`, init)
}

// Phones that have today's card, on a site whose schedule has seen it.
const install = async (...pushTokens: string[]) => {
  await worker.setState(
    pushTokens.map((push_token, index) => ({ device_id: `phone-${index}`, push_token })),
    { day: "", written: 0 },
  )
  await check()
}

beforeEach(async () => {
  await deploy(cards.today)
  await worker.run("UPDATE card_signal SET seen = NULL, told = NULL, target = NULL, since = NULL, failed = 0, busy_until = 0")
  await worker.setState([], { day: "", written: 0 })
  contacts = []
  answers = new Map()
  answerAfterMs = 0
  meanwhile = undefined
})

describe("after a deploy that changes what the card shows", () => {
  it("signals each phone once, with an empty signal, on the second check that reads the change", async () => {
    const [one, shared] = tokens(2)
    await install(one, shared, shared)
    const writes = await worker.totals()

    await deploy(cards.next)
    await check()
    expect(contacts).toEqual([])
    expect(await status()).toEqual({ live: detailsOf(cards.next), told: detailsOf(cards.today), state: "waiting" })

    await check()
    expect(signalled()).toEqual([one, shared])
    for (const contact of contacts) {
      expect(contact).toMatchObject({ method: "POST", body: "{}", headers: { "apns-topic": "pass.codes.andrew.card", "apns-push-type": "background", "apns-priority": "5" } })
      expect(contact.url).toMatch(/^https:\/\/api\.push\.apple\.com\/3\/device\/[\da-f]{64}$/)
    }
    expect(await status()).toEqual({ live: detailsOf(cards.next), told: detailsOf(cards.next), state: "done" })

    await checkTwice()
    await deploy(cards.next)
    await check()
    expect(contacts).toHaveLength(2)
    // Marking a phone is not one of the day's registrations.
    expect(await worker.totals()).toEqual(writes)
  })

  it("removes exactly the phones Apple says are gone, and tries every other one again until Apple accepts", async () => {
    const errors = Object.entries(APPLE_ERRORS).flatMap(([code, reasons]) => reasons.map((reason) => ({ status: Number(code), reason })))
    const all: AppleAnswer[] = [...errors, "no answer", { status: 410 }]
    await install(...tokens(all.length))
    all.forEach((answer, index) => answers.set(tokenOf(index), answer))
    await deploy(cards.next)

    await checkTwice()

    const kept = await storedTokens()
    const removed = errors.filter((_, index) => !kept.includes(tokenOf(index))).map(({ reason }) => reason)
    expect(removed.sort()).toEqual(["BadDeviceToken", "DeviceTokenNotForTopic", "ExpiredToken", "Unregistered"])
    expect(kept).toHaveLength(all.length - 4)
    expect((await status()).state).toBe("waiting")

    contacts = []
    answers = new Map()
    await check()
    expect(signalled()).toEqual([...kept].sort())
    expect((await status()).state).toBe("done")
  })

  it("signals at most 40 phones a check, and refused phones do not keep the others waiting", async () => {
    await install(...tokens(45))
    for (const token of tokens(45)) answers.set(token, { status: 503, reason: "ServiceUnavailable" })
    await deploy(cards.next)

    await checkTwice()
    const first = signalled()
    expect(first).toHaveLength(40)

    contacts = []
    await check()
    expect(contacts).toHaveLength(40)
    expect(signalled()).toEqual(expect.arrayContaining(tokens(45).filter((token) => !first.includes(token))))
    expect((await status()).state).toBe("waiting")
  })

  it("sends from one check at a time, and again after a check that stopped", async () => {
    await install(...tokens(8))
    answerAfterMs = 100
    await deploy(cards.next)
    await check()

    await Promise.all([check(), check()])
    expect(signalled()).toEqual(tokens(8))

    // A check that was stopped never lets go, so its turn runs out.
    contacts = []
    await deploy(cards.third)
    await worker.run("UPDATE card_signal SET busy_until = unixepoch() + 600")
    await checkTwice()
    expect(contacts).toEqual([])
    await worker.run("UPDATE card_signal SET busy_until = unixepoch()")
    await checkTwice()
    expect(signalled()).toEqual(tokens(8))
  })

  it("says it failed after Apple has refused for 24 hours, and starts over for the next card", async () => {
    await install(tokenOf(1))
    answers.set(tokenOf(1), { status: 429, reason: "TooManyRequests" })
    await deploy(cards.next)
    await checkTwice()

    await worker.run("UPDATE card_signal SET since = unixepoch() - 86400 + 60")
    await check()
    expect(contacts).toHaveLength(2)
    expect((await status()).state).toBe("waiting")

    await worker.run("UPDATE card_signal SET since = unixepoch() - 86400")
    await checkTwice()
    expect(contacts).toHaveLength(2)
    expect(await status()).toEqual({ live: detailsOf(cards.next), told: detailsOf(cards.today), state: "failed" })

    answers = new Map()
    await deploy(cards.third)
    await checkTwice()
    expect(contacts).toHaveLength(3)
    expect((await status()).state).toBe("done")
  })

  // Intent: a phone that signs up while a change is on its way may hold either card.
  it.each([
    ["the change stays", "next" as const],
    ["the change is taken back", "today" as const],
  ])("tells a phone that signs up while the others are being told, when %s", async (_name, after) => {
    const [first, late] = tokens(2)
    await install(first)
    await deploy(cards.next)
    await check()
    meanwhile = () => phone("POST", "late-phone", late)
    await check()
    expect(signalled()).toEqual([first])
    expect((await status()).state).toBe("waiting")

    contacts = []
    await deploy(cards[after])
    await checkTwice()

    expect(signalled()).toEqual(after === "next" ? [late] : [first, late])
    expect((await status()).state).toBe("done")
  })

  it("keeps a phone whose card was removed and added again while Apple said it was gone", async () => {
    await install(tokenOf(1))
    answers.set(tokenOf(1), { status: 410, reason: "Unregistered" })
    await deploy(cards.next)
    await check()
    meanwhile = async () => {
      await phone("DELETE", "phone-0", tokenOf(1))
      await phone("POST", "phone-0", tokenOf(1))
    }

    await check()

    expect(await storedTokens()).toEqual([tokenOf(1)])
  })
})

describe("after anything else", () => {
  // The first check after this ships: phones are stored, and nothing is known yet.
  it("takes the card it first reads as known", async () => {
    await install(...tokens(3))
    await checkTwice()

    expect(contacts).toEqual([])
    expect(await status()).toEqual({ live: detailsOf(cards.today), told: detailsOf(cards.today), state: "done" })
  })

  it.each<[string, () => Uint8Array | undefined]>([
    ["the card is only signed again", () => cards.signedAgain],
    ["no card is published", () => undefined],
    ["the card file is not a card", () => new TextEncoder().encode("half of a file that did not finish")],
  ])("signals nobody when %s", async (_name, card) => {
    await install(...tokens(2))
    await deploy(card())
    await checkTwice()
    await deploy(cards.today)
    await checkTwice()

    expect(contacts).toEqual([])
    expect(await storedTokens()).toHaveLength(2)
  })

  // As a deploy that fails and is rolled back would be.
  it("signals nobody for a change that one check read and the next did not", async () => {
    await install(...tokens(2))
    await deploy(cards.next)
    await check()
    await deploy(cards.today)
    await checkTwice()

    expect(contacts).toEqual([])
  })

  it("signals nobody for a web request, and says to none how many phones there are", async () => {
    await install(...tokens(2))
    await deploy(cards.next)
    await check()
    const before = await worker.run("SELECT * FROM card_signal")

    const response = await worker.fetch("/wallet/status")
    expect([response.status, response.headers.get("Cache-Control")]).toEqual([200, "no-store"])
    expect(Object.keys((await response.json()) as object).sort()).toEqual(["live", "state", "told"])
    expect((await worker.fetch("/wallet/status", { method: "POST" })).status).toBe(405)

    expect(contacts).toEqual([])
    expect(await worker.run("SELECT * FROM card_signal")).toEqual(before)
  })
})

// Runs the script the GitHub job runs, as its own process.
describe("scripts/wait-for-wallet-signal.ts", () => {
  const wait = () =>
    new Promise<{ code: number | null; output: string }>((done) => {
      const args = ["scripts/wait-for-wallet-signal.ts", "--site", worker.url(), "--minutes", "0.05", "--seconds", "0.5"]
      const child = execFile(process.execPath, args, { env: { PATH: process.env.PATH } }, (_error, stdout, stderr) => done({ code: child.exitCode, output: stdout + stderr }))
    })

  it("succeeds once every phone was told about the committed card", async () => {
    await install(tokenOf(1))

    expect((await wait()).code).toBe(0)
  })

  it("fails when the committed card is not told in time", async () => {
    await install(tokenOf(1))
    await deploy(cards.next)
    await checkTwice()

    const { code, output } = await wait()

    expect(code).toBe(1)
    expect(output).toContain("Time ran out")
  })

  it("fails as soon as sending the committed card gave up", async () => {
    await install(tokenOf(1))
    const committed = detailsOf(cards.today)
    await worker.run("UPDATE card_signal SET told = '', target = ?1, failed = 1", committed)

    const { code, output } = await wait()

    expect(code).toBe(1)
    expect(output).toContain("Sending gave up")
  })
})
