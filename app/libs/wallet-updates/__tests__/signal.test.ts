import { execFile, execFileSync } from "node:child_process"
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { createServer, type Server } from "node:http"
import { createSecureServer, type Http2SecureServer, type ServerHttp2Session, type ServerHttp2Stream } from "node:http2"
import type { AddressInfo } from "node:net"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest"
import { walletCard } from "../../../data/wallet-card"
import { startWalletWorker, type WalletWorker } from "../../../../worker/src/__tests__/wallet-harness"
import { LIMITS } from "../../../../worker/src/wallet"
import type { PushServer } from "../push.server"
import { signalInstalledCards } from "../signal.server"

// Intent: after a new card is published, the owner runs one step on purpose. It
// tells every phone that has the card, says how many signals Apple accepted and
// how many failed, and never runs by accident. Whether an accepted signal gets to
// the phone is Apple's part, which only a real iPhone shows.
//
// The phones are rows in the Worker's own table on a local D1 database. Apple
// and Cloudflare's API are stand-ins, because Apple's failures cannot be caused
// on demand. The answers are typed from Apple's documentation:
// https://developer.apple.com/documentation/usernotifications/handling-notification-responses-from-apns

const CARD = "the card with the next role"
const TOPIC = "pass.codes.andrew.card"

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

type Contact = { path: string; topic: string; type: string; priority: string; body: string }
// "hang up" drops the connection once. "cut off" ends every answer half way.
type AppleAnswer = { status: number; reason?: string; body?: string } | "hang up" | "cut off by a reset" | "cut off by a hang-up"

const listen = async (server: Server | Http2SecureServer) => {
  await new Promise<void>((ready) => server.listen(0, "localhost", ready))
  return (server.address() as AddressInfo).port
}

let folder: string
let worker: WalletWorker
let cloudflare: Server
let apple: Http2SecureServer
let pushServer: PushServer
let queryUrl: string
let contacts: Contact[]
let answers: Map<string, AppleAnswer>
// What a phone does once, when the send step gets to this moment.
type Moment = "while Apple answers" | "just before the clean-up"
let interruption: { moment: Moment; act: () => Promise<unknown> } | undefined
const reach = async (moment: Moment) => {
  if (interruption?.moment !== moment) return
  const { act } = interruption
  interruption = undefined
  await act()
}
const sessions = new Set<ServerHttp2Session>()

// Apple's certificate for a card names the card's type as its user ID.
const makeCertificate = (name: string, passType = TOPIC) => {
  const [key, certificate] = [join(folder, `${name}.key`), join(folder, `${name}.pem`)]
  execFileSync("openssl", ["req", "-x509", "-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:prime256v1", "-nodes", "-days", "2", "-keyout", key, "-out", certificate, "-subj", `/UID=${passType}/CN=localhost`, "-addext", "subjectAltName=DNS:localhost"], { stdio: "ignore" })
  return Promise.all([readFile(key, "utf8"), readFile(certificate, "utf8")])
}

beforeAll(async () => {
  folder = await mkdtemp(join(tmpdir(), "wallet-signal-"))
  worker = await startWalletWorker()

  cloudflare = createServer(async (request, response) => {
    let body = ""
    for await (const chunk of request) body += chunk
    const { sql, params } = JSON.parse(body)
    const isAllowed = request.headers.authorization === "Bearer database-token"
    if (sql.startsWith("DELETE")) await reach("just before the clean-up")
    const answer = isAllowed ? { success: true, errors: [], result: [{ results: await worker.run(sql, ...params) }] } : { success: false, errors: [{ code: 10000, message: "Authentication error" }], result: null }
    response.writeHead(isAllowed ? 200 : 403, { "Content-Type": "application/json" }).end(JSON.stringify(answer))
  })
  queryUrl = `http://localhost:${await listen(cloudflare)}/query`

  const [[serverKey, serverCertificate], [privateKey, certificate]] = await Promise.all([makeCertificate("apple"), makeCertificate("card")])
  // Like Apple, it hangs up on a sender without the card's certificate.
  apple = createSecureServer({ key: serverKey, cert: serverCertificate, ca: certificate, requestCert: true, rejectUnauthorized: true })
  apple.on("session", (session) => {
    sessions.add(session)
    session.on("error", () => undefined)
  })
  apple.on("stream", (stream: ServerHttp2Stream, headers) => {
    let body = ""
    stream.on("error", () => undefined)
    stream.on("data", (chunk) => (body += chunk))
    stream.on("end", async () => {
      if (stream.closed) return
      const path = String(headers[":path"])
      contacts.push({ path, topic: String(headers["apns-topic"]), type: String(headers["apns-push-type"]), priority: String(headers["apns-priority"]), body })
      const token = path.split("/").at(-1)!
      const answer = answers.get(token) ?? { status: 200 }
      if (answer === "hang up") {
        answers.delete(token)
        stream.session?.destroy()
        return
      }
      if (typeof answer === "string") {
        stream.respond({ ":status": 410 })
        stream.write('{"reason":"Unregis', () => (answer === "cut off by a reset" ? stream.destroy(new Error("reset")) : stream.session?.destroy()))
        return
      }
      await reach("while Apple answers")
      stream.respond({ ":status": answer.status })
      stream.end(answer.body ?? (answer.reason && JSON.stringify({ reason: answer.reason })))
    })
  })
  pushServer = { origin: `https://localhost:${await listen(apple)}`, certificate, privateKey, topic: TOPIC, authority: serverCertificate }

  await writeFile(join(folder, "card"), CARD)
})
afterAll(async () => {
  for (const session of sessions) session.destroy()
  apple.close()
  cloudflare.close()
  await worker.close()
  await rm(folder, { recursive: true })
})
beforeEach(async () => {
  contacts = []
  answers = new Map()
  interruption = undefined
  await worker.publish(CARD)
})

const tokenOf = (index: number) => index.toString(16).padStart(64, "a")
const install = (...pushTokens: string[]) => worker.setState(pushTokens.map((push_token, index) => ({ device_id: `phone-${index}`, push_token })), { day: "", written: 0 })
// A push token is hex digits, so it can look like a word.
const LETTERS_TOKEN = "facadedeadbeefed".repeat(4)
const ACCEPTED = "Accepted means that Apple took the signal, not that the phone has the new card."
const storedTokens = async () => (await worker.registrations()).map((row) => row.push_token)

// Serves what the Worker publishes, at an address the step can reach.
const signal = async (options: Partial<Parameters<typeof signalInstalledCards>[0]> = {}) => {
  const lines: string[] = []
  const result = await signalInstalledCards({
    publishedCard: new URL("/andrew-smith.pkpass", worker.url()),
    committedCard: join(folder, "card"),
    database: { queryUrl, apiToken: "database-token" },
    pushServer,
    log: (line) => lines.push(line),
    ...options,
  })
  return { result, output: lines.join("\n") }
}

describe("signalling installed cards", () => {
  it("tells each phone once with an empty signal, drops the phones the card has left and counts the rest", async () => {
    const [accepted, shared, gone, invented, broken] = [1, 2, 3, 4, 5].map(tokenOf)
    await install(accepted, shared, shared, gone, gone, invented, broken)
    answers.set(gone, { status: 410, reason: "Unregistered" })
    answers.set(invented, { status: 400, reason: "BadDeviceToken" })
    answers.set(broken, { status: 500, reason: "InternalServerError" })

    const { result, output } = await signal()

    expect(result).toEqual({ accepted: 2, gone: 2, failed: 1, removed: 3 })
    expect(output).toBe(`Signalled 5 phones: 2 accepted by Apple, 2 no longer valid, 1 failed.\n  1 failed: 500 InternalServerError\n${ACCEPTED}\nRegistrations removed: 3.`)
    expect(await storedTokens()).toEqual([accepted, shared, shared, broken])
    expect(contacts.map((contact) => contact.path).sort()).toEqual([accepted, shared, gone, invented, broken].map((token) => `/3/device/${token}`))
    for (const contact of contacts) expect(contact).toMatchObject({ topic: TOPIC, type: "background", priority: "5", body: "{}" })
  })

  // Intent: made-up registrations that fill every place must not keep new
  // phones out, so they go even when Apple accepts no signal. Every other phone
  // stays, because it registers again only when the card is added again.
  it("removes exactly the phones Apple says are gone, whatever else it answers", async () => {
    const errors = Object.entries(APPLE_ERRORS).flatMap(([status, reasons]) => reasons.map((reason) => ({ status: Number(status), reason })))
    await install(...errors.map((_, index) => tokenOf(index)))
    errors.forEach((error, index) => answers.set(tokenOf(index), error))

    const { result, output } = await signal()

    const gone = ["BadDeviceToken", "DeviceTokenNotForTopic", "ExpiredToken", "Unregistered"]
    expect(result).toEqual({ accepted: 0, gone: 4, failed: 28, removed: 4 })
    const kept = await storedTokens()
    const removed = errors.filter((_, index) => !kept.includes(tokenOf(index)))
    expect(removed.map(({ reason }) => reason).sort()).toEqual(gone)
    // The owner reads why the others failed in Apple's own words.
    const failures = errors.filter(({ reason }) => !gone.includes(reason)).map(({ status, reason }) => `  1 failed: ${status} ${reason}`)
    expect(output.split("\n").slice(1, -1).sort()).toEqual(failures.sort())
  })

  // Apple could call every phone unknown.
  it("sends nothing with a certificate for another card", async () => {
    await install(tokenOf(1))
    const [privateKey, certificate] = await makeCertificate("another-card", "pass.com.example.card")

    await expect(signal({ pushServer: { ...pushServer, privateKey, certificate } })).rejects.toThrow("The certificate is not for pass.codes.andrew.card.")
    expect(contacts).toEqual([])
  })

  // The card goes back on a phone after the step read which phones have it, and
  // Apple answers for the time before. A yes from the site to that phone must
  // stay true after the clean-up, at either moment such a request can come in.
  it.each(
    (["while Apple answers", "just before the clean-up"] satisfies Moment[]).flatMap((moment) => [
      { does: "keeps a phone whose card was removed and added again", moment, methods: ["DELETE", "POST"], written: 0, expected: [200, 201], removed: 0 },
      { does: "keeps a phone whose card was added again after a removal the site never heard of", moment, methods: ["POST"], written: 0, expected: [200], removed: 0 },
      { does: "removes a phone that was told no when its card was added again", moment, methods: ["POST"], written: LIMITS.writesPerDay, expected: [429], removed: 1 },
    ]),
  )("$does $moment", async ({ moment, methods, written, expected, removed }) => {
    const [accepted, returning] = [1, 2].map(tokenOf)
    // A day that cannot end while this runs.
    await worker.setState([accepted, returning].map((push_token, index) => ({ device_id: `phone-${index}`, push_token })), { day: "9999-12-31", written })
    answers.set(returning, { status: 410, reason: "Unregistered" })
    const statuses: number[] = []
    const act = async () => {
      for (const method of methods) {
        const init = { method, headers: { Authorization: `ApplePass ${walletCard.authenticationToken}` }, ...(method === "POST" && { body: JSON.stringify({ pushToken: returning }) }) }
        statuses.push((await worker.fetch("/wallet/v1/devices/phone-1/registrations/pass.codes.andrew.card/andrew-smith", init)).status)
      }
    }
    interruption = { moment, act }

    const { result, output } = await signal()

    expect(statuses).toEqual(expected)
    expect(await storedTokens()).toEqual(removed === 0 ? [accepted, returning] : [accepted])
    expect(result).toEqual({ accepted: 1, gone: 1, failed: 0, removed })
    expect(output).toContain(`\nRegistrations removed: ${removed}.`)
  })

  it.each<[string, AppleAnswer, string]>([
    ["is not JSON", { status: 410, body: "<html>" }, "410 with an unknown reason"],
    ["has no reason", { status: 410, body: "{}" }, "410 with an unknown reason"],
    ["repeats the push token", { status: 400, reason: `BadDeviceToken ${LETTERS_TOKEN}` }, "400 with an unknown reason"],
    ["is nothing but the push token", { status: 410, reason: LETTERS_TOKEN }, "410 with an unknown reason"],
    ["is reset half way", "cut off by a reset", "no answer"],
    ["ends half way with the connection", "cut off by a hang-up", "no answer"],
  ])("counts a phone as failed, and keeps it, when Apple's answer %s", async (_name, answer, reason) => {
    const [accepted, unclear] = [tokenOf(1), LETTERS_TOKEN]
    await install(accepted, unclear)
    answers.set(unclear, answer)

    const { result, output } = await signal()

    expect(result).toEqual({ accepted: 1, gone: 0, failed: 1, removed: 0 })
    expect(output).toBe(`Signalled 2 phones: 1 accepted by Apple, 0 no longer valid, 1 failed.\n  1 failed: ${reason}\n${ACCEPTED}`)
    expect(await storedTokens()).toEqual([accepted, unclear])
  })

  it("carries on over a new connection when Apple hangs up", async () => {
    const tokens = Array.from({ length: 30 }, (_, index) => tokenOf(index))
    await install(...tokens)
    answers.set(tokens[20], "hang up")

    expect((await signal()).result).toEqual({ accepted: 30, gone: 0, failed: 0, removed: 0 })
  })

  it("counts every phone as failed, and keeps it, when Apple refuses the certificate", async () => {
    await install(tokenOf(1), tokenOf(2))
    const [privateKey, certificate] = await makeCertificate("someone-else")

    const { result, output } = await signal({ pushServer: { ...pushServer, privateKey, certificate } })

    expect(result).toEqual({ accepted: 0, gone: 0, failed: 2, removed: 0 })
    expect(output).toBe("Signalled 2 phones: 0 accepted by Apple, 0 no longer valid, 2 failed.\n  2 failed: no answer")
    expect(await storedTokens()).toHaveLength(2)
  })

  it("sends nothing while no card is published", async () => {
    await install(tokenOf(1))
    await worker.publish(undefined)

    await expect(signal()).rejects.toThrow("No card is published")
    expect(contacts).toEqual([])
  })

  it("sends nothing while the published card is not the one in the checkout", async () => {
    await install(tokenOf(1))
    await worker.publish("the card with the first role")

    await expect(signal()).rejects.toThrow("Deploy the new card")
    expect(contacts).toEqual([])
  })
})

// Runs the script itself, as its own process, against the stand-ins.
describe("scripts/signal-wallet-cards.ts", () => {
  const run = async (args: string[], variables: Record<string, string>, cloudflare = new URL(queryUrl).origin) => {
    const checkout = join(folder, "checkout")
    await mkdir(join(checkout, "app/public"), { recursive: true })
    await writeFile(join(checkout, "app/public/andrew-smith.pkpass"), CARD)
    await cp("wrangler.toml", join(checkout, "wrangler.toml"))
    await mkdir(join(checkout, "app/libs/wallet-card/certificates"), { recursive: true })
    await writeFile(join(checkout, "app/libs/wallet-card/certificates/pass-type-id.pem"), pushServer.certificate)

    const standIns = ["--site", worker.url(), "--cloudflare", cloudflare, "--apple", pushServer.origin]
    return new Promise<{ code: number | null; output: string }>((done) => {
      const child = execFile(process.execPath, [resolve("scripts/signal-wallet-cards.ts"), ...standIns, ...args], { cwd: checkout, env: { PATH: process.env.PATH, NODE_EXTRA_CA_CERTS: join(folder, "apple.pem"), ...variables } }, (_error, stdout, stderr) =>
        done({ code: child.exitCode, output: stdout + stderr }),
      )
    })
  }
  const databaseToken = { CLOUDFLARE_API_TOKEN: "database-token" }

  it("only counts the phones unless it is told to send", async () => {
    await install(tokenOf(1), tokenOf(2))

    expect(await run([], databaseToken)).toEqual({ code: 0, output: "2 phones registered for updates. Nothing was sent.\n" })
    expect(contacts).toEqual([])
  })

  it("does not send without the card's key", async () => {
    await install(tokenOf(1))

    const { code, output } = await run(["--send"], databaseToken)

    expect(code).toBe(1)
    expect(output).toContain("WALLET_PASS_KEY is not set")
    expect(contacts).toEqual([])
  })

  // Apple's test service, for one, knows none of the real phones.
  it("asks nobody but Apple's live service about the site's own phones", async () => {
    const { code, output } = await run(["--send"], { ...databaseToken, WALLET_PASS_KEY: pushServer.privateKey }, "https://api.cloudflare.com/")

    expect(code).toBe(1)
    expect(output).toContain("--apple needs --cloudflare")
    expect(contacts).toEqual([])
  })

  it("sends with the card's key, and succeeds when Apple accepts every signal", async () => {
    await install(tokenOf(1), tokenOf(2))

    expect(await run(["--send"], { ...databaseToken, WALLET_PASS_KEY: pushServer.privateKey })).toEqual({ code: 0, output: `Signalled 2 phones: 2 accepted by Apple, 0 no longer valid, 0 failed.\n${ACCEPTED}\n` })
    expect(contacts.map((contact) => contact.path).sort()).toEqual([1, 2].map((index) => `/3/device/${tokenOf(index)}`))
  })

  it("ends with an error when a phone could not be told", async () => {
    await install(tokenOf(1), tokenOf(2))
    answers.set(tokenOf(2), { status: 503, reason: "ServiceUnavailable" })

    expect(await run(["--send"], { ...databaseToken, WALLET_PASS_KEY: pushServer.privateKey })).toEqual({ code: 1, output: `Signalled 2 phones: 1 accepted by Apple, 0 no longer valid, 1 failed.\n  1 failed: 503 ServiceUnavailable\n${ACCEPTED}\n` })
  })
})
