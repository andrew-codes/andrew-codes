import { execFile, execFileSync } from "node:child_process"
import { createHash } from "node:crypto"
import { readFileSync, writeFileSync } from "node:fs"
import { cp, mkdtemp, rm, writeFile } from "node:fs/promises"
import { createServer, type IncomingHttpHeaders, type Server } from "node:http"
import type { AddressInfo } from "node:net"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { setTimeout as sleep } from "node:timers/promises"
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { walletCard } from "../../../app/data/wallet-card"
import { handleWallet, type WalletDatabase } from "../wallet"
import { readStatus, signalWalletCards, type SignalEnv } from "../wallet-signal"
import { startWalletWorker, type WalletWorker } from "./wallet-harness"

// Intent: "Deploying a new card with updates should auto trigger updating
// people's wallets. But only if the card details change in a deployment."
//
// The real scheduled handler runs in Cloudflare's own runtime against a local
// D1 database and the card the site serves. Only Apple is a stand-in, reached
// through a module bound where the certificate is, because its failures cannot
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
const whatChanged = (device: string) => `/wallet/v1/devices/${device}/registrations/pass.codes.andrew.card`
const registrationOf = (device: string) => `${whatChanged(device)}/andrew-smith`
const authorization = { Authorization: `ApplePass ${walletCard.authenticationToken}` }
const register = (pushToken: string) => ({ method: "POST", headers: authorization, body: JSON.stringify({ pushToken }) })

// The Worker's handler, run from here against the running Worker's database.
const askSite = (path: string, env = worker.env(), init?: RequestInit) => handleWallet(new Request(`https://andrew.codes${path}`, init), env)
// The running Worker with another card than the published one, as when a deploy
// lands between two statements.
const serving = (card: Uint8Array) => ({ ...worker.env(), ASSETS: { fetch: async () => new Response(card as BodyInit, { headers: { ETag: `"${detailsOf(card)}"` } }) } })
// The bytes Wallet gets. It names no phone when it asks for them.
const download = async (env = worker.env()) => Buffer.from(await (await askSite("/wallet/v1/passes/pass.codes.andrew.card/andrew-smith", env, { headers: authorization })).arrayBuffer())

type Meta = { rows_read: number; rows_written: number }
type Statement = ReturnType<WalletDatabase["prepare"]>

// The real check on the running Worker's database and card, run from here so
// that a test can stop it at a statement or count what each one costs.
const checkFromHere = async ({ before = () => {}, after = () => {}, cost = () => {}, send }: { before?: (sql: string) => unknown; after?: (sql: string) => unknown; cost?: (meta: Meta) => void; send: SignalEnv["WALLET_SIGNAL"]["fetch"] }) => {
  const { ASSETS, WALLET_DB } = worker.env()
  const watch = (sql: string, statement: Statement): Statement => {
    const run = async <Row>() => {
      await before(sql)
      const result = (await statement.run<Row>()) as { results: Row[]; meta: Meta }
      cost(result.meta)
      await after(sql)
      return result
    }
    return { bind: (...values) => watch(sql, statement.bind(...values)), run, first: async <Row>() => (await run<Row>()).results[0] ?? null }
  }
  await signalWalletCards({ ASSETS, WALLET_DB: { prepare: (sql) => watch(sql, WALLET_DB.prepare(sql)), batch: (statements) => WALLET_DB.batch(statements) }, WALLET_SIGNAL: { fetch: send } })
}

// Two ways a card can be a zip and yet unreadable.
const END_OF_DIRECTORY = Buffer.from("PK\x05\x06")
const FAULTS = {
  "its list of entries points past its end": (card: Buffer) => {
    card.writeUInt32LE(card.length + 1, card.lastIndexOf(END_OF_DIRECTORY) + 16)
  },
  // The entry of manifest.json in that list is 46 bytes before its name, and
  // says at byte 42 where the file's own 30-byte header is.
  "its list of files does not unpack": (card: Buffer) => {
    const header = card.readUInt32LE(card.lastIndexOf("manifest.json", card.lastIndexOf(END_OF_DIRECTORY)) - 4)
    const start = header + 30 + card.readUInt16LE(header + 26) + card.readUInt16LE(header + 28)
    card.fill(0xff, start, start + 16)
  },
}
const broken = (fault: keyof typeof FAULTS) => {
  const card = Buffer.from(cards.today)
  FAULTS[fault](card)
  return card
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
  await worker.run("UPDATE card_signal SET seen = NULL, told = NULL, target = NULL, handed = NULL, recalled = NULL, since = NULL, failed = 0, busy_until = 0, sent_card = NULL, sent_at = NULL, round = 0, repeat_from = NULL")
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
    expect(await status()).toEqual({ live: detailsOf(cards.next), told: detailsOf(cards.next), state: "sent" })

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
    expect((await status()).state).toBe("sent")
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
    expect((await status()).state).toBe("sent")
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
    expect((await status()).state).toBe("sent")
  })

  // Intent: a phone is marked only for what Apple accepted for the registration
  // it was asked about.
  it("signals a phone again that added its card anew while Apple was accepting", async () => {
    await install(tokenOf(1))
    await deploy(cards.next)
    await check()
    meanwhile = () => phone("POST", "phone-0", tokenOf(1))
    await check()

    await check()

    expect(signalled()).toEqual([tokenOf(1), tokenOf(1)])
    expect((await status()).state).toBe("sent")
  })

  it("leaves a phone that was told alone when it adds its card again while others wait", async () => {
    const [told, refused] = tokens(2)
    await install(told, refused)
    answers.set(refused, { status: 503, reason: "ServiceUnavailable" })
    await deploy(cards.next)
    await checkTwice()
    await phone("POST", "phone-0", told)
    contacts = []

    await check()

    expect(signalled()).toEqual([refused])
  })

  it("tells a waiting phone that added its card again, when the change is taken back", async () => {
    await install(tokenOf(1))
    answers.set(tokenOf(1), { status: 429, reason: "TooManyRequests" })
    await deploy(cards.next)
    await checkTwice()
    await phone("POST", "phone-0", tokenOf(1))
    contacts = []
    answers = new Map()

    await deploy(cards.today)
    await checkTwice()

    expect(signalled()).toEqual([tokenOf(1)])
  })

  // Intent: the owner's choice that a phone the site handed a card is corrected
  // when that card is taken back.
  const added = async () => void (await phone("POST", "phone-0", tokenOf(1)))
  const asked = async () => void (await worker.fetch(whatChanged("phone-0")))

  it.each([
    ["added its card", added],
    ["asked what changed", asked],
  ])("corrects a phone that %s before two checks read a card that was then taken back", async (_name, take) => {
    await install(tokenOf(1))
    await deploy(cards.next)
    await take()

    await deploy(cards.today)
    await check()

    expect(signalled()).toEqual([tokenOf(1)])
    expect((await status()).state).toBe("sent")
  })

  it.each([
    ["added its card before the new one was confirmed", added, async () => {}],
    ["asked what changed after Apple refused it", async () => {}, asked],
  ])("corrects a phone that %s, when Apple refused every signal and the card is taken back", async (_name, early, late) => {
    await install(tokenOf(1))
    answers.set(tokenOf(1), { status: 429, reason: "TooManyRequests" })
    await deploy(cards.next)
    await early()
    await checkTwice()
    await late()
    contacts = []
    answers = new Map()

    await deploy(cards.today)
    await checkTwice()

    expect(signalled()).toEqual([tokenOf(1)])
    expect((await status()).state).toBe("sent")
  })

  it("signals a phone again that fetched a newer card while Apple was accepting", async () => {
    await install(tokenOf(1))
    await deploy(cards.next)
    await check()
    let fetched = Buffer.alloc(0)
    // A deploy lands while Apple is asked, and the phone fetches what it serves.
    await checkFromHere({
      send: async () => {
        await askSite(whatChanged("phone-0"), serving(cards.third))
        fetched = await download(serving(cards.third))
        return new Response(null)
      },
    })
    expect(fetched.equals(cards.third)).toBe(true)

    await check()

    expect(signalled()).toEqual([tokenOf(1)])
    expect((await status()).state).toBe("sent")
  })

  // Intent: the owner's choice to signal possible recipients. Wallet asks what
  // changed, then downloads without naming the phone, and a deploy can land
  // between the two.
  it("signals every phone when a card that was downloaded is taken back before two checks read it", async () => {
    await install(tokenOf(1), tokenOf(2))
    await asked()
    await deploy(cards.next)
    expect((await download()).equals(cards.next)).toBe(true)

    await deploy(cards.today)
    expect((await status()).state).toBe("waiting")
    await check()

    expect(signalled()).toEqual([tokenOf(1), tokenOf(2)])
    expect((await download()).equals(cards.today)).toBe(true)
    expect((await status()).state).toBe("sent")
    contacts = []
    await checkTwice()
    expect(contacts).toEqual([])
  })

  it("signals a phone again when two cards went out unnamed and the later one stayed", async () => {
    const [told, refused] = tokens(2)
    await install(told, refused)
    answers.set(refused, { status: 429, reason: "TooManyRequests" })
    await deploy(cards.third)
    await checkTwice()
    await deploy(cards.next)
    await download()
    await deploy(cards.third)
    await download()
    contacts = []

    await check()

    expect(signalled()).toEqual([told, refused])
  })

  it("signals every phone that may have a withdrawn card, wherever the check that finds it is stopped", async () => {
    for (let steps = 1; steps < 6; steps++) {
      await deploy(cards.today)
      await worker.run("UPDATE card_signal SET seen = NULL, told = NULL, target = NULL, handed = NULL, recalled = NULL, since = NULL, busy_until = 0")
      await install(tokenOf(1))
      await deploy(cards.next)
      await download()
      await deploy(cards.today)
      contacts = []
      let run = 0
      await checkFromHere({
        before: () => {
          if (run++ >= steps) throw new Error("stopped")
        },
        send: async () => new Response(null),
      }).catch((error: Error) => expect(error.message).toBe("stopped"))
      await worker.run("UPDATE card_signal SET busy_until = 0")

      await check()

      expect(contacts.length, `stopped after ${steps} statements`).toBeGreaterThan(0)
    }
  })

  // The queue is read, and only then is Apple asked. A fetch in between shows
  // up as a download that names no phone, or, through the public link, only as a
  // registration that the day's limit may refuse.
  it.each([
    [
      "asked and downloaded",
      async () => {
        await askSite(whatChanged("phone-0"), serving(cards.third))
        await download(serving(cards.third))
      },
    ],
    [
      "added its card again and was refused",
      async () => {
        await worker.run("UPDATE registration_totals SET day = date('now'), written = 1000000")
        expect((await askSite(registrationOf("phone-0"), serving(cards.third), register(tokenOf(1)))).status).toBe(429)
      },
    ],
    // It had asked what changed before the deploy that the download gets.
    ["downloaded what it had asked about", () => download(serving(cards.third))],
  ])("signals a phone again that fetched a newer card after the check had read the queue, as it %s", async (_name, fetchNewer) => {
    await install(tokenOf(1))
    await deploy(cards.next)
    await check()
    let isFetched = false
    await checkFromHere({
      after: async (sql) => {
        if (isFetched || !sql.includes("WITH queue")) return
        isFetched = true
        await fetchNewer()
      },
      send: async () => new Response(null),
    })

    await check()

    expect(isFetched).toBe(true)
    expect(signalled()).toEqual([tokenOf(1)])
  })

  it.each(Object.keys(FAULTS) as (keyof typeof FAULTS)[])("still sends Wallet a card where %s, and signals once it is withdrawn", async (fault) => {
    await install(tokenOf(1))
    await deploy(broken(fault))
    expect((await download()).equals(broken(fault))).toBe(true)

    await deploy(cards.today)
    await check()

    expect(signalled()).toEqual([tokenOf(1)])
  })

  it("signals each phone once through a rollout, though the card was downloaded before and during it", async () => {
    await install(tokenOf(1))
    await download()
    await deploy(cards.next)
    await download()
    await checkTwice()
    await download()
    await checkTwice()

    expect(signalled()).toEqual([tokenOf(1)])
  })

  // Intent: sending stops after 24 hours, also while a deploy is still
  // spreading and the withdrawn card goes out again.
  it("keeps the 24 hours when a withdrawn card is downloaded again", async () => {
    await install(...tokens(3))
    for (const token of tokens(3)) answers.set(token, { status: 429, reason: "TooManyRequests" })
    await deploy(cards.next)
    await checkTwice()
    await download(serving(cards.third))
    await check()
    await worker.run("UPDATE card_signal SET since = unixepoch() - 86400")
    await check()
    contacts = []

    await download(serving(cards.third))
    await checkTwice()

    expect(contacts).toEqual([])
    expect((await status()).state).toBe("failed")
  })

  // The public link names no phone and Wallet's registration does, but a day's
  // limit can refuse it, which leaves the registration that is being signalled.
  it.each([
    ["the first time", false],
    ["again, after it was noted", true],
  ])("keeps the note of a card added while Apple was accepting, though the registration was refused, %s", async (_name, isNoted) => {
    await install(tokenOf(1))
    await deploy(cards.next)
    await check()
    if (isNoted) await askSite(whatChanged("phone-0"), serving(cards.third))
    let refused = 0
    await checkFromHere({
      send: async () => {
        await worker.run("UPDATE registration_totals SET day = date('now'), written = 1000000")
        refused = (await askSite(registrationOf("phone-0"), serving(cards.third), register(tokenOf(1)))).status
        return new Response(null)
      },
    })

    await check()

    expect(refused).toBe(429)
    expect(signalled()).toEqual([tokenOf(1)])
  })

  it("keeps one 24 hours while withdrawn cards are downloaded in turn", async () => {
    await install(...tokens(3))
    for (const token of tokens(3)) answers.set(token, { status: 429, reason: "TooManyRequests" })
    await deploy(cards.next)
    await checkTwice()
    await download(serving(cards.third))
    await check()
    // All but an hour of the day, and long enough since the last recall.
    await worker.run("UPDATE card_signal SET since = since - 82800, recalled = recalled - 82800")
    await download(serving(cards.today))
    await check()
    await worker.run("UPDATE card_signal SET since = since - 3600, recalled = recalled - 3600")
    contacts = []

    await check()

    expect(contacts).toEqual([])
    expect((await status()).state).toBe("failed")
  })

  // Intent: the free plan's daily allowance, which the whole account shares,
  // while a deploy goes on sending out a card that is not the one being sent.
  it("queues every phone for withdrawn cards at most once in six hours", async () => {
    await install(...tokens(3))
    await deploy(cards.next)
    await checkTwice()
    await download(serving(cards.third))
    await check()
    contacts = []
    await download(serving(cards.third))
    await check()
    expect(contacts).toEqual([])
    expect((await status()).state).toBe("waiting")

    await worker.run("UPDATE card_signal SET recalled = recalled - 21600")
    await check()

    expect(signalled()).toEqual(tokens(3))
  })

  // One phone takes the new card and one refuses, then the change is taken back
  // and put out again, with the old card downloaded in between.
  it("signals a phone told the new card again, when the old one was downloaded while phones waited", async () => {
    await install(...tokens(2))
    answers.set(tokenOf(1), { status: 429, reason: "TooManyRequests" })
    await deploy(cards.next)
    await checkTwice()
    answers.set(tokenOf(0), { status: 429, reason: "TooManyRequests" })
    await deploy(cards.today)
    await checkTwice()
    await download()
    await deploy(cards.next)
    answers.clear()
    contacts = []

    await checkTwice()

    expect(signalled()).toEqual(tokens(2))
  })

  // Intent: a withdrawn card is corrected at once after a new card, so a
  // download of the card everyone had must not count as that correction.
  it("corrects a withdrawn card at once though the card was downloaded before the change", async () => {
    await install(tokenOf(1))
    await download()
    await deploy(cards.next)
    await checkTwice()
    await download(serving(cards.third))
    contacts = []

    await check()

    expect(signalled()).toEqual([tokenOf(1)])
  })

  it("signals nobody for downloads of the card everyone was told about", async () => {
    await install(tokenOf(1))
    await download()
    await checkTwice()

    expect(contacts).toEqual([])
    expect((await status()).state).toBe("done")
  })

  it("notes the card in the write that stores the phone, so a Worker stopped right after it loses nothing", async () => {
    const [first, late] = tokens(2)
    await install(first)
    await deploy(cards.next)
    const env = worker.env()
    const stopping: WalletDatabase = {
      prepare: env.WALLET_DB.prepare,
      batch: async (statements) => {
        await env.WALLET_DB.batch(statements)
        throw new Error("stopped")
      },
    }
    await expect(askSite(registrationOf("late-phone"), { ...env, WALLET_DB: stopping }, register(late))).rejects.toThrow("stopped")

    await deploy(cards.today)
    await check()

    expect(signalled()).toEqual([late])
  })

  it("does not count a phone as told when the card it was handed could not be read", async () => {
    const [first, late] = tokens(2)
    await install(first)
    await deploy(broken("its list of files does not unpack"))
    expect((await phone("POST", "late-phone", late)).status).toBe(201)

    await deploy(cards.today)
    await check()

    expect(signalled()).toEqual([late])
    expect((await status()).state).toBe("sent")
  })

  // Intent: the free daily allowance of the database is shared by the whole
  // account (LIMITS in wallet.ts), and no limit counts these requests.
  it.each([
    ["is on its way", "next" as const],
    ["is taken back half way", "today" as const],
  ])("writes once, however often a phone asks what changed, while a change %s", async (_name, live) => {
    await install(tokenOf(1))
    await deploy(cards.next)
    await check()
    let written = 0
    const env = worker.env()
    const counting: WalletDatabase = {
      prepare: env.WALLET_DB.prepare,
      batch: async <Row>(statements: Statement[]) => {
        const results = await env.WALLET_DB.batch<Row>(statements)
        for (const result of results) written += (result as unknown as { meta: Meta }).meta.rows_written
        return results
      },
    }
    const askFiveTimes = async () => {
      written = 0
      for (let time = 0; time < 5; time++) await askSite(whatChanged("phone-0"), { ...serving(cards[live]), WALLET_DB: counting })
      return written
    }

    // Before any signal is out, and then while one is.
    const before = await askFiveTimes()
    let during = 0
    await checkFromHere({
      send: async () => {
        during = await askFiveTimes()
        return new Response(null)
      },
    })

    // The note, and the first time also the time it began to wait.
    expect(before).toBeLessThanOrEqual(2)
    // The note, which D1 also counts against the index of receipts.
    expect(during).toBeLessThanOrEqual(2)
  })

  // Intent: as above. While a deploy spreads, one phone can be named two cards.
  it("writes a waiting phone once, though it is named two cards in turn", async () => {
    await install(tokenOf(1))
    await deploy(cards.next)
    await check()
    let written = 0
    const env = worker.env()
    const counting: WalletDatabase = {
      prepare: env.WALLET_DB.prepare,
      batch: async <Row>(statements: Statement[]) => {
        const results = await env.WALLET_DB.batch<Row>(statements)
        for (const result of results) written += (result as unknown as { meta: Meta }).meta.rows_written
        return results
      },
    }
    for (const card of [cards.next, cards.third]) await askSite(whatChanged("phone-0"), { ...serving(card), WALLET_DB: counting })
    written = 0

    for (let time = 0; time < 5; time++) await askSite(whatChanged("phone-0"), { ...serving(time % 2 ? cards.next : cards.third), WALLET_DB: counting })

    expect(written).toBe(0)
  })

  it("writes once, however often a card on its way is downloaded", async () => {
    await install(tokenOf(1))
    await deploy(cards.next)
    let written = 0
    const env = worker.env()
    const watch = (statement: Statement): Statement => ({
      bind: (...values) => watch(statement.bind(...values)),
      first: statement.first.bind(statement),
      run: async <Row>() => {
        const result = (await statement.run<Row>()) as { results: Row[]; meta: Meta }
        written += result.meta.rows_written
        return result
      },
    })
    const counting = { ...env, WALLET_DB: { prepare: (sql: string) => watch(env.WALLET_DB.prepare(sql)), batch: env.WALLET_DB.batch } }

    for (let time = 0; time < 5; time++) await download(counting)

    expect(written).toBe(1)
  })

  // A signal with no clear answer may have arrived, and then the phone asks.
  it.each<[string, AppleAnswer]>([
    ["no answer", "no answer"],
    ["a server error", { status: 503, reason: "ServiceUnavailable" }],
  ])("corrects a phone that a signal with %s reached, when the change is taken back", async (_name, answer) => {
    await install(tokenOf(1))
    answers.set(tokenOf(1), answer)
    await deploy(cards.next)
    await check()
    meanwhile = asked
    await check()
    contacts = []
    answers = new Map()

    await deploy(cards.today)
    await checkTwice()

    expect(signalled()).toEqual([tokenOf(1)])
    expect((await status()).state).toBe("sent")
  })

  it("removes every registration of a phone Apple says is gone", async () => {
    await install(tokenOf(1), tokenOf(1))
    answers.set(tokenOf(1), { status: 410, reason: "Unregistered" })
    await deploy(cards.next)

    await checkTwice()

    expect(contacts).toHaveLength(1)
    expect(await storedTokens()).toEqual([])
  })

  it("does not say done while a phone that signed up during a change read once still waits", async () => {
    const [first, late] = tokens(2)
    await install(first)
    await deploy(cards.next)
    await check()
    await phone("POST", "late-phone", late)
    await deploy(cards.today)

    expect((await status()).state).toBe("waiting")

    await checkTwice()
    expect(signalled()).toEqual([late])
    expect((await status()).state).toBe("sent")
  })

  // Intent: one check sends at a time. Cloudflare stops a scheduled run after
  // 15 minutes, so no run lives longer than that.
  it("holds its turn past the longest a run can live, and lets go of no one else's", async () => {
    await install(tokenOf(1))
    await deploy(cards.next)
    await check()
    let held = 0
    meanwhile = async () => {
      const [turn] = await worker.run<{ seconds: number }>("SELECT busy_until - unixepoch() AS seconds FROM card_signal")
      held = turn.seconds
      // As if the turn had run out and the next check had taken its own.
      await worker.run("UPDATE card_signal SET busy_until = 4000000000")
    }

    await check()

    expect(held).toBeGreaterThan(15 * 60)
    expect(await worker.run("SELECT busy_until FROM card_signal")).toEqual([{ busy_until: 4000000000 }])
  })

  it("keeps its turn until every signal in flight has ended, when saving one answer fails", async () => {
    await install(...tokens(2))
    await deploy(cards.next)
    await check()
    let isSlowAnswered = false
    let saves = 0
    const failing = checkFromHere({
      before: (sql) => {
        if (sql.includes("SET told = ?3") && saves++ === 0) throw new Error("the database is away")
      },
      send: async () => {
        if (contacts.push({ url: "", method: "", headers: {}, body: "" }) === 2) {
          await sleep(300)
          isSlowAnswered = true
        }
        return new Response(null)
      },
    })

    await expect(failing).rejects.toThrow("the database is away")

    expect(isSlowAnswered).toBe(true)
  })

  // Intent: the free daily allowance of the database is shared by the whole
  // account (LIMITS in wallet.ts), and a check runs 288 times a day.
  it("stays within a day's database allowance with every registration allowed, refused all day", async () => {
    // Each push token five times over: many rows behind each of the 40 asked.
    const registrations = Array.from({ length: 2_000 }, (_, index) => ({ device_id: `phone-${index}`, push_token: tokenOf(Math.floor(index / 5)) }))
    await worker.setState(registrations, { day: "", written: 0 })
    await check()
    await deploy(cards.next)
    await check()
    const spend = async (answer: () => Response) => {
      const spent = { rows_read: 0, rows_written: 0 }
      await checkFromHere({
        cost: ({ rows_read, rows_written }) => {
          spent.rows_read += rows_read
          spent.rows_written += rows_written
        },
        send: async () => answer(),
      })
      return spent
    }
    const refusal = () => Response.json({ reason: "TooManyRequests" }, { status: 429 })
    // A phone's first signal for a card writes its codes once, to forget what it
    // asked before: 200 codes here, each with an indexed mark.
    expect((await spend(refusal)).rows_written).toBeLessThan(3 * 200)
    await worker.run("UPDATE registrations SET receipt = (SELECT target FROM card_signal)")
    const spent = await spend(refusal)
    // A card change is told to each phone once, however the rows share tokens.
    const accepted = await spend(() => new Response(null))

    // And the public status, once every phone was told and all but the last asked.
    await worker.run("UPDATE registrations SET told = NULL, served = NULL")
    await worker.run("UPDATE card_signal SET told = target, since = NULL, handed = NULL")
    await worker.run("UPDATE registrations SET receipt = (SELECT CASE WHEN registrations.device_id = 'phone-1999' THEN target ELSE 'asked ' || target END FROM card_signal)")
    let statusRead = 0
    const env = worker.env()
    const counting: WalletDatabase = {
      batch: env.WALLET_DB.batch,
      prepare: (sql) => {
        const watch = (statement: Statement): Statement => ({
          bind: (...values) => watch(statement.bind(...values)),
          run: statement.run.bind(statement),
          first: async <Row>() => {
            const { results, meta } = (await statement.run<Row>()) as unknown as { results: Row[]; meta: Meta }
            statusRead += meta.rows_read
            return results[0] ?? null
          },
        })
        return watch(env.WALLET_DB.prepare(sql))
      },
    }
    expect((await readStatus({ ...env, WALLET_DB: counting })).state).toBe("sent")
    expect(statusRead).toBeLessThan(10)

    expect(accepted.rows_read).toBeLessThan(20_000)
    // A phone that asks writes its codes once for a card, however often it asks,
    // also while Apple goes on refusing it.
    let written = 0
    const countingWrites = () => {
      const env = worker.env()
      // The database's batch takes only its own statements.
      const raw = new Map<Statement, Statement>()
      const counting: WalletDatabase = {
        batch: async <Row>(statements: Statement[]) => {
          const results = await env.WALLET_DB.batch<Row>(statements.map((statement) => raw.get(statement)!))
          for (const result of results) written += (result as unknown as { meta: Meta }).meta.rows_written
          return results
        },
        prepare: (sql) => {
          const watch = (statement: Statement): Statement => {
            const watched: Statement = {
              bind: (...values) => watch(statement.bind(...values)),
              first: statement.first.bind(statement),
              run: async <Row>() => {
                const result = (await statement.run<Row>()) as { results: Row[]; meta: Meta }
                written += result.meta.rows_written
                return result
              },
            }
            raw.set(watched, statement)
            return watched
          }
          return watch(env.WALLET_DB.prepare(sql))
        },
      }
      return counting
    }
    const ask = (env = worker.env()) => askSite(whatChanged("phone-0"), { ...env, WALLET_DB: countingWrites() })
    const polled = async () => {
      written = 0
      for (let time = 0; time < 5; time++) await ask()
      return written
    }
    // Five codes, each with its two indexed marks.
    expect(await polled()).toBeLessThanOrEqual(25)
    await spend(refusal)
    expect(await polled()).toBe(0)

    // A run whose signals are refused, with the phone asking the live location
    // and one with another card before it and during it: every write D1 counts.
    const overlap = async () => {
      written = 0
      await ask(serving(cards.third))
      await ask()
      let isAsked = false
      await checkFromHere({
        cost: ({ rows_written }) => (written += rows_written),
        send: async () => {
          if (!isAsked) {
            isAsked = true
            await ask(serving(cards.third))
            await ask()
          }
          return refusal()
        },
      })
      return written
    }
    await overlap()
    await overlap()
    // A fifth of the day's allowance, were every run of a day like this one.
    expect((await overlap()) * 288).toBeLessThan(20_000)

    // A repeat looks through the phones once, not once for each it signals.
    await worker.run("UPDATE registrations SET receipt = (SELECT target FROM card_signal) WHERE push_token IN (SELECT DISTINCT push_token FROM registrations ORDER BY push_token LIMIT 50)")
    await worker.run("UPDATE card_signal SET seen = target, sent_card = target, sent_at = unixepoch() - 3600, round = 0, repeat_from = NULL, handed = NULL")
    let repeated = 0
    const repeats = await spend(() => {
      repeated++
      return new Response(null)
    })
    expect(repeated).toBe(40)
    expect(repeats.rows_read).toBeLessThan(10_000)

    expect(spent.rows_read).toBeGreaterThan(0)
    expect(spent.rows_read * 288).toBeLessThan(5_000_000)
    // A fifth of the 100,000 a day, however many rows the refused phones have.
    expect(spent.rows_written * 288).toBeLessThan(20_000)
  }, 120_000)

  // Intent: a definite refusal is not a signal that may have arrived, however
  // many registrations share the push token.
  it("signals nobody refused when the change is taken back", async () => {
    await install(...Array<string>(6).fill(tokenOf(1)))
    answers.set(tokenOf(1), { status: 429, reason: "TooManyRequests" })
    await deploy(cards.next)
    await checkTwice()
    contacts = []

    await deploy(cards.today)
    await checkTwice()

    expect(contacts).toEqual([])
    expect((await status()).state).toBe("done")
  })

  // Intent: a check that stops repeats at most the signals that were in flight.
  it("signals again only the phones whose answer a stopped check had not saved", async () => {
    await install(...tokens(8))
    await deploy(cards.next)
    await check()
    let saves = 0
    // Stopped with six answers saved and two not.
    await expect(
      checkFromHere({
        before: (sql) => {
          if (sql.includes("SET told = ?3") && ++saves > 6) throw new Error("stopped")
        },
        send: async (url) => {
          contacts.push({ url, method: "", headers: {}, body: "" })
          return new Response(null)
        },
      }),
    ).rejects.toThrow("stopped")

    await check()

    expect(contacts).toHaveLength(10)
    expect(new Set(signalled())).toEqual(new Set(tokens(8)))
  })

  // Intent: "When you remove the card, your device asks this site to delete both
  // codes, and it does." (the Privacy page)
  it.each([
    ["the phone removes the card", async (pushToken: string) => void (await phone("DELETE", "gone-phone", pushToken))],
    [
      "Apple says the card is gone",
      async (pushToken: string) => {
        answers.set(pushToken, { status: 410, reason: "Unregistered" })
        await check()
      },
    ],
  ])("keeps neither of a phone's codes after %s", async (_name, remove) => {
    const [kept, removed] = tokens(2)
    await install(kept)
    await phone("POST", "gone-phone", removed)
    answers.set(removed, { status: 429, reason: "TooManyRequests" })
    await deploy(cards.next)
    await checkTwice()
    // The phone to be removed is by now the only one waiting, and so the last asked.
    await check()

    await remove(removed)

    const tables = await worker.run<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE '\\_%' ESCAPE '\\' AND name NOT LIKE 'sqlite%'")
    const everything = JSON.stringify(await Promise.all(tables.map(({ name }) => worker.run(`SELECT * FROM "${name}"`))))
    expect(everything).toContain(kept)
    expect(everything).not.toContain(removed)
    expect(everything).not.toContain("gone-phone")
  })

  // Intent: sending stops after 24 hours.
  it("counts the 24 hours from the change, also past a check that could not read the card", async () => {
    await install(tokenOf(1))
    answers.set(tokenOf(1), { status: 429, reason: "TooManyRequests" })
    await deploy(cards.next)
    await checkTwice()
    await worker.run("UPDATE card_signal SET since = unixepoch() - 86400")

    await deploy(undefined)
    await check()
    await deploy(cards.next)
    await checkTwice()

    expect(contacts).toHaveLength(1)
    expect((await status()).state).toBe("failed")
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

// Intent: an accepted signal is not an updated phone. Only the phone asking what
// changed says that it heard.
describe("until a phone asks for the card it was signalled about", () => {
  const asks = async (device = "phone-0", since = "") => (await worker.fetch(`${whatChanged(device)}${since && `?passesUpdatedSince=${since}`}`)).status
  const state = async () => (await status()).state
  const hoursPass = (hours: number) => worker.run("UPDATE card_signal SET sent_at = sent_at - ?1, since = since - ?1, recalled = recalled - ?1", hours * 60 * 60)
  const sendNext = async () => {
    await install(tokenOf(1))
    await deploy(cards.next)
    await checkTwice()
    contacts = []
  }

  it("says sent, and signals again about 1, 6 and 23 hours after the first send, then stops", async () => {
    await sendNext()
    expect(await status()).toEqual({ live: detailsOf(cards.next), told: detailsOf(cards.next), state: "sent" })

    const signals: number[] = []
    // The hours since the card was first sent.
    let hour = 0
    for (const next of [0.9, 1, 1.1, 5.9, 6, 22.9, 23, 48, 100]) {
      await hoursPass(next - hour)
      hour = next
      await checkTwice()
      signals.push(contacts.length)
      expect(await state()).toBe("sent")
    }

    expect(signals).toEqual([0, 1, 1, 1, 2, 2, 3, 3, 3])
  })

  it.each<[string, AppleAnswer]>([
    ["no answer", "no answer"],
    ["too many requests", { status: 429, reason: "TooManyRequests" }],
  ])("tries a repeat once when Apple answers it with %s, and stays sent", async (_name, answer) => {
    await sendNext()
    answers.set(tokenOf(1), answer)
    await hoursPass(1)
    for (let run = 0; run < 5; run++) await check()

    expect(contacts).toHaveLength(1)
    expect(await state()).toBe("sent")
  })

  it("sends one repeat for the rounds no check reached, never two together", async () => {
    await sendNext()
    const signals: number[] = []
    for (const hours of [7, 0, 30]) {
      await hoursPass(hours)
      await checkTwice()
      signals.push(contacts.length)
    }

    expect(signals).toEqual([1, 1, 1])
  })

  // Every registration the site stores, each a phone of its own, on the running
  // Worker: 40 a check, so all of them take 50 checks, which is 4 hours and 10
  // minutes. The first repeats wait for those, and the next round opens first.
  it("signals every phone the site stores, then repeats to all in each later round within the day", async () => {
    // tokenOf() gives some of this many phones the same token.
    const own = Array.from({ length: 2000 }, (_, index) => index.toString(16).padStart(64, "0"))
    await install(...own)
    await deploy(cards.next)
    await check()
    let minutes = 0
    const minutesPass = async (more: number) => {
      minutes += more
      await hoursPass(more / 60)
    }
    const checks = async (count: number) => {
      contacts = []
      for (let run = 0; run < count; run++) {
        await check()
        await minutesPass(5)
      }
      return signalled()
    }
    const everyPhone = [...own].sort()
    expect(await checks(50)).toEqual(everyPhone)
    // The 22 checks left before the round that opens at 6 hours.
    expect(new Set(await checks(22)).size).toBe(22 * 40)
    expect(await checks(50)).toEqual(everyPhone)
    // The last round opens 5 hours and 10 minutes before the day ends.
    await minutesPass(18 * 60 + 50 - minutes)
    expect(await checks(50)).toEqual(everyPhone)
    expect(minutes).toBeLessThan(24 * 60)
    expect(await checks(1)).toEqual([])
  }, 600_000)

  // Two codes of one phone, with 39 phones between them in the order of the
  // codes, so that one run's 40 places end between the two.
  it("repeats to a phone with two codes once a round, also when a code is renewed in it", async () => {
    const others = tokens(45)
    const shared = tokenOf(45)
    await install(shared, shared, ...others)
    await worker.run("UPDATE registrations SET generation = CASE device_id WHEN 'phone-0' THEN '2' WHEN 'phone-1' THEN '4' ELSE CASE WHEN CAST(substr(device_id, 7) AS INTEGER) <= 40 THEN '1' ELSE '3' END || device_id END")
    await deploy(cards.next)
    for (let run = 0; run < 3; run++) await check()
    const perRound: number[] = []
    let hour = 0
    for (const next of [1, 6, 23]) {
      await hoursPass(next - hour)
      hour = next
      contacts = []
      await check()
      await phone("POST", "phone-0", shared)
      for (let run = 0; run < 3; run++) await check()
      expect(contacts).toHaveLength(46)
      perRound.push(signalled().filter((token) => token === shared).length)
    }

    expect(perRound).toEqual([1, 1, 1])
  })

  it("writes a waiting phone's receipt no more, though both cards are asked for between refused signals", async () => {
    await install(tokenOf(1))
    answers.set(tokenOf(1), { status: 429, reason: "TooManyRequests" })
    await deploy(cards.next)
    await checkTwice()
    // A location with another card is asked between two checks and while Apple
    // is refusing.
    const askElsewhere = async () => void (await askSite(whatChanged("phone-0"), serving(cards.third)))
    const askBoth = async () => {
      await askElsewhere()
      await asks()
      meanwhile = askElsewhere
      await check()
      await asks()
    }
    await askBoth()
    await asks()
    await worker.run("CREATE TABLE receipt_writes (device_id TEXT)")
    await worker.run("CREATE TRIGGER receipt_written AFTER UPDATE OF receipt ON registrations WHEN old.receipt IS NOT new.receipt BEGIN INSERT INTO receipt_writes VALUES (new.device_id); END")
    try {
      for (let time = 0; time < 3; time++) await askBoth()

      expect(await worker.run("SELECT * FROM receipt_writes")).toEqual([])
    } finally {
      await worker.run("DROP TRIGGER receipt_written")
      await worker.run("DROP TABLE receipt_writes")
    }
  })

  it("sends no last repeat once a day has passed since the first send", async () => {
    await sendNext()
    await hoursPass(24)
    await checkTwice()

    expect(contacts).toEqual([])
  })

  it("sends no repeat whose day ends while the check runs", async () => {
    await sendNext()
    await hoursPass(23.9)
    const signals: string[] = []
    await checkFromHere({
      // The database answers that the phone may have its repeat, and the day
      // ends before that answer arrives.
      after: (sql) => {
        if (sql.startsWith("SELECT sent_at + ?4")) vi.spyOn(Date, "now").mockReturnValue(Date.now() + 12 * 60 * 1000)
      },
      send: async (url) => {
        signals.push(url)
        return new Response(null)
      },
    })
    vi.restoreAllMocks()

    expect(signals).toEqual([])
  })

  it("signals a phone that still waits before any repeat", async () => {
    // One phone more than a check may signal, and one of them refused.
    await install(...tokens(41))
    answers.set(tokenOf(40), { status: 429, reason: "TooManyRequests" })
    await deploy(cards.next)
    for (let run = 0; run < 4; run++) await check()
    await hoursPass(1)
    contacts = []

    await check()

    expect(contacts).toHaveLength(40)
    expect(signalled()).toContain(tokenOf(40))
  })

  it("stays done when a phone that has asked adds a second code", async () => {
    await sendNext()
    await asks()

    await phone("POST", "phone-alias", tokenOf(1))

    expect(await state()).toBe("done")
  })

  it("still waits for a phone to ask after it adds its card again, or a second code", async () => {
    await sendNext()

    await phone("POST", "phone-0", tokenOf(1))
    await phone("POST", "phone-alias", tokenOf(1))
    await phone("DELETE", "phone-0", tokenOf(1))
    expect(await state()).toBe("sent")
    await hoursPass(1)
    await check()

    expect(signalled()).toEqual([tokenOf(1)])
  })

  // One code polls a location with the old card and so no longer holds what the
  // others do about the signal.
  it("still waits for a phone to ask when its codes change after one of them was handed the old card", async () => {
    await install(tokenOf(1), tokenOf(1))
    await deploy(cards.next)
    await checkTwice()
    await askSite(whatChanged("phone-0"), serving(cards.today))
    await phone("POST", "phone-alias", tokenOf(1))
    for (const device of ["phone-0", "phone-1"]) await phone("DELETE", device, tokenOf(1))
    await check()
    expect(await state()).toBe("sent")
    contacts = []

    await hoursPass(1)
    await check()

    expect(signalled()).toEqual([tokenOf(1)])
  })

  // The phone asked for the next card. The one after is confirmed while the
  // phone still waits for its turn, and then taken back.
  it("asks a phone to ask again once the card it asked for before comes back", async () => {
    await install(...tokens(41))
    await worker.run("UPDATE registrations SET generation = CASE device_id WHEN 'phone-0' THEN '2' ELSE '1' || device_id END")
    await deploy(cards.next)
    for (let run = 0; run < 3; run++) await check()
    await asks()
    await deploy(cards.third)
    await checkTwice()
    await asks()
    await deploy(cards.next)
    for (let run = 0; run < 3; run++) await check()
    await worker.run("UPDATE registrations SET receipt = 'asked ' || (SELECT target FROM card_signal) WHERE device_id <> 'phone-0'")

    expect(await state()).toBe("sent")
    await asks()
    expect(await state()).toBe("done")
  })

  // The 40th phone by push token ends a round's first run.
  it.each<[string, (device: string, token: string) => Promise<unknown>]>([
    ["the card is removed", (device, token) => phone("DELETE", device, token)],
    [
      "the card is removed after the day ended",
      async (device, token) => {
        await hoursPass(30)
        await check()
        await phone("DELETE", device, token)
      },
    ],
    ["its push token is replaced", (device) => phone("POST", device, tokenOf(45))],
  ])("keeps no push token as a round's place once %s", async (_name, remove) => {
    await install(...tokens(41))
    await deploy(cards.next)
    for (let run = 0; run < 3; run++) await check()
    await hoursPass(1)
    await check()
    const place = async () => (await worker.run<{ repeat_from: string | null }>("SELECT repeat_from FROM card_signal"))[0].repeat_from
    const last = tokens(41).sort()[39]
    expect(await place()).toBe(last)

    await remove(`phone-${tokens(41).indexOf(last)}`, last)

    expect(await place()).toBe(tokens(41).sort()[38])
  })

  // No place is saved yet, so nothing in the database can move it.
  it("saves no push token of a card removed while its page was read, and goes on to the next page", async () => {
    await install(...tokens(41))
    await deploy(cards.next)
    for (let run = 0; run < 3; run++) await check()
    await hoursPass(1)
    const ordered = tokens(41).sort()
    await checkFromHere({
      after: async (sql) => {
        if (sql.startsWith("WITH queue AS")) await phone("DELETE", `phone-${tokens(41).indexOf(ordered[39])}`, ordered[39])
      },
      send: async () => new Response(null),
    })
    expect(await worker.run("SELECT repeat_from FROM card_signal")).toEqual([{ repeat_from: ordered[38] }])
    contacts = []

    await check()

    expect(signalled()).toEqual([ordered[40]])
  })

  it("sends no repeat to a phone that added the card it was sent about", async () => {
    await sendNext()
    await phone("POST", "late-phone", tokenOf(2))
    await hoursPass(1)
    await checkTwice()

    expect(signalled()).toEqual([tokenOf(1)])
    expect(await state()).toBe("sent")
  })

  it("does not count an ask made before a phone's own signal, later in the same run", async () => {
    // Two phones more than are signalled at a time.
    await install(...tokens(8))
    await deploy(cards.next)
    await check()
    const called: string[] = []
    let release = () => {}
    const held = new Promise<void>((resolve) => (release = resolve))
    await checkFromHere({
      send: async (url) => {
        called.push(url)
        // The first six are out, and two phones wait for one of them to end.
        if (called.length === 6) {
          for (const [at, token] of tokens(8).entries()) if (!called.some((other) => other.endsWith(token))) await asks(`phone-${at}`)
          release()
        }
        await held
        return new Response(null)
      },
    })

    expect(called).toHaveLength(8)
    expect(await worker.run("SELECT device_id FROM registrations WHERE receipt LIKE 'asked %'")).toEqual([])
  })

  it("counts one ask for both codes of a phone, and repeats to neither", async () => {
    await install(tokenOf(1), tokenOf(1))
    await deploy(cards.next)
    await checkTwice()
    await asks("phone-1")
    contacts = []
    await hoursPass(1)
    await check()

    expect(await state()).toBe("done")
    expect(contacts).toEqual([])
  })

  // The old location knows the old card by a date of its own, and so answers that
  // nothing changed: no note is taken, only whether the phone counts.
  it("does not count a phone whose old location says nothing changed, and repeats to it", async () => {
    await sendNext()
    await worker.run("UPDATE published_card SET etag = ?1, changed_at = 1000", detailsOf(cards.today))
    expect((await askSite(`${whatChanged("phone-0")}?passesUpdatedSince=1000`, serving(cards.today))).status).toBe(204)
    expect(await state()).toBe("sent")

    await hoursPass(1)
    await check()

    expect(signalled()).toEqual([tokenOf(1)])
  })

  it.each([
    ["while Apple is answering", true],
    ["after Apple answered", false],
  ])("says done once the phone asks %s, and signals it no more", async (_name, isDuringSend) => {
    await install(tokenOf(1))
    await deploy(cards.next)
    await check()
    if (isDuringSend) meanwhile = () => asks()
    await check()
    if (!isDuringSend) await asks()
    contacts = []

    expect(await state()).toBe("done")
    await hoursPass(48)
    await checkTwice()
    expect(contacts).toEqual([])
  })

  it("counts a phone that asks with the card's own date, which is answered with no change", async () => {
    await sendNext()
    await asks()
    const [{ changed_at }] = await worker.run<{ changed_at: number }>("SELECT changed_at FROM published_card")
    await worker.run("UPDATE registrations SET receipt = (SELECT target FROM card_signal)")

    expect(await asks("phone-0", String(changed_at))).toBe(204)
    expect(await state()).toBe("done")
  })

  it("does not count a phone that asks a location still serving the old card, and signals it again", async () => {
    await sendNext()
    expect((await askSite(whatChanged("phone-0"), serving(cards.today))).status).toBe(200)
    expect(await state()).not.toBe("done")

    await check()

    expect(signalled()).toEqual([tokenOf(1)])
    expect(await state()).toBe("sent")
  })

  it("counts only the phones that have asked, until every one has", async () => {
    await install(...tokens(2))
    await deploy(cards.next)
    await checkTwice()
    await asks("phone-0")
    expect(await state()).toBe("sent")
    contacts = []

    await hoursPass(1)
    await check()

    expect(signalled()).toEqual([tokenOf(1)])
    await asks("phone-1")
    expect(await state()).toBe("done")
  })

  // It had asked for today's card, then was handed the next one, which was taken
  // back before it was confirmed. What it asked before says nothing about that.
  it("waits for a phone to ask again after every signal", async () => {
    await sendNext()
    await asks()
    await deploy(cards.third)
    await asks()
    await deploy(cards.next)
    contacts = []

    await check()

    expect(signalled()).toEqual([tokenOf(1)])
    expect(await state()).toBe("sent")
  })

  // A repeat is for a phone Apple took a signal for. One it refused waits anyway,
  // and has only the card it was told of.
  it("signals no refused phone when a change is taken back after a repeat fell due", async () => {
    await install(tokenOf(1))
    answers.set(tokenOf(1), { status: 429, reason: "TooManyRequests" })
    await deploy(cards.next)
    await checkTwice()
    await hoursPass(1)
    await check()
    contacts = []

    await deploy(cards.today)
    await checkTwice()

    expect(contacts).toEqual([])
  })

  // What the Worker before this leaves: the migration's columns are empty. It may
  // also send a newer card after the migration, which this one then times.
  const asLeftBefore = async () => {
    await worker.run("UPDATE registrations SET receipt = NULL")
    await worker.run("UPDATE card_signal SET sent_card = NULL, sent_at = NULL, round = 0, repeat_from = NULL")
  }

  it.each([
    ["the card it had sent when the migration ran", async () => {}],
    [
      "a newer card it sent after the migration",
      async () => {
        await deploy(cards.next)
        await checkTwice()
        await worker.run("UPDATE registrations SET receipt = NULL")
        await worker.run("UPDATE card_signal SET sent_card = ?1, sent_at = 1, round = 3", detailsOf(cards.today))
      },
    ],
  ])("counts a phone told before this shipped as not asked, and signals it an hour later, for %s", async (name, send) => {
    await install(tokenOf(1))
    await send()
    if (!name.includes("newer")) await asLeftBefore()
    expect(await state()).toBe("sent")
    contacts = []
    await check()
    expect(contacts).toEqual([])

    await hoursPass(1)
    await check()
    expect(signalled()).toEqual([tokenOf(1)])

    await asks()
    expect(await state()).toBe("done")
  })

  it.each([
    ["the live location", () => asks(), "done", []],
    // It may hold the old card now, so it is signalled once more before its repeat.
    ["a location still serving the old card", async () => void (await askSite(whatChanged("phone-0"), serving(cards.today))), "sent", [tokenOf(1), tokenOf(1)]],
  ])("keeps what a phone told before this shipped asked of %s ahead of the first check", async (_name, ask, expected, repeats) => {
    await sendNext()
    await asLeftBefore()
    await ask()
    await check()
    await hoursPass(1)
    await check()

    expect(await state()).toBe(expected)
    expect(signalled()).toEqual(repeats)
  })

  it("keeps done with no phone left, and starts no repeats for a card only signed again", async () => {
    await install(tokenOf(1))
    await asLeftBefore()
    await check()
    await hoursPass(1)
    await check()
    await asks()
    contacts = []

    await deploy(cards.signedAgain)
    await checkTwice()
    expect(await worker.run("SELECT round FROM card_signal")).toEqual([{ round: 1 }])
    expect(contacts).toEqual([])
    await phone("DELETE", "phone-0", tokenOf(1))
    expect(await state()).toBe("done")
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

  it("signals nobody when the first check ever is stopped at any of its steps", async () => {
    for (let steps = 0; steps < 6; steps++) {
      await worker.run("UPDATE card_signal SET seen = NULL, told = NULL, target = NULL, since = NULL, busy_until = 0")
      await worker.setState([{ device_id: "phone-0", push_token: tokenOf(1) }], { day: "", written: 0 })
      let run = 0
      await checkFromHere({
        before: () => {
          if (run++ >= steps) throw new Error("stopped")
        },
        send: async () => new Response(null),
      }).catch((error: Error) => expect(error.message).toBe("stopped"))
      await worker.run("UPDATE card_signal SET busy_until = 0")

      await checkTwice()
      await check()

      expect(contacts, `stopped after ${steps} statements`).toEqual([])
    }
  })

  // Intent: "only if the card details change in a deployment."
  it("marks no phone that adds its card or asks what changed while the card stands", async () => {
    const [stored, added] = tokens(2)
    await worker.setState([{ device_id: "phone-0", push_token: stored }], { day: "", written: 0 })
    // Before the first check there is no card to compare with, and none after it.
    await phone("POST", "phone-1", added)
    await checkTwice()
    const before = await worker.run("SELECT device_id, push_token, generation, told, served, overtaken_in FROM registrations ORDER BY device_id")

    await worker.fetch(whatChanged("phone-0"))
    await phone("POST", "phone-2", tokenOf(3))
    await checkTwice()

    expect((await worker.run("SELECT device_id, push_token, generation, told, served, overtaken_in FROM registrations ORDER BY device_id")).slice(0, 2)).toEqual(before)
    expect(await worker.run("SELECT served FROM registrations WHERE served IS NOT NULL")).toEqual([])
    expect(contacts).toEqual([])
  })

  it.each(Object.keys(FAULTS) as (keyof typeof FAULTS)[])("starts its two readings over after a card where %s", async (fault) => {
    await install(tokenOf(1))
    await deploy(cards.next)
    await check()
    await deploy(broken(fault))
    expect(await status()).toEqual({ live: null, told: detailsOf(cards.today), state: "waiting" })
    await check()
    await deploy(cards.next)
    await check()
    expect(contacts).toEqual([])

    await check()

    expect(signalled()).toEqual([tokenOf(1)])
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
    expect((await handleWallet(new Request("https://preview.andrew-codes.workers.dev/wallet/status"), worker.env())).status).toBe(404)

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

  it("passes as sent while a phone has not asked for the committed card, and as done once it has", async () => {
    await install(tokenOf(1))
    // A phone signalled about the committed card.
    await worker.run("UPDATE registrations SET receipt = (SELECT target FROM card_signal)")
    const sent = await wait()
    await worker.fetch(whatChanged("phone-0"))
    const done = await wait()

    expect([sent.code, done.code]).toEqual([0, 0])
    expect(sent.output).toContain("Passed as sent")
    expect(done.output).toContain("Passed as done")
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
