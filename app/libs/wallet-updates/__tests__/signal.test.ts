import { execFile, execFileSync } from "node:child_process"
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { createServer, type Server } from "node:http"
import { createSecureServer, type Http2SecureServer, type ServerHttp2Session, type ServerHttp2Stream } from "node:http2"
import type { AddressInfo } from "node:net"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { promisify } from "node:util"
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest"
import { startWalletWorker, type WalletWorker } from "../../../../worker/src/__tests__/wallet-harness"
import type { PushServer } from "../push.server"
import { signalInstalledCards } from "../signal.server"

// Intent: after a new card is published, the owner runs one step on purpose. It
// tells every phone that has the card, says how many were reached and how many
// failed, and never runs by accident.
//
// The phones are rows in the Worker's own table on a local D1 database. Apple
// and Cloudflare's API are stand-ins, because Apple's failures cannot be caused
// on demand. The answers are typed from Apple's documentation:
// https://developer.apple.com/documentation/usernotifications/handling-notification-responses-from-apns

const CARD = "the card with the next role"
const TOPIC = "pass.codes.andrew.card"

type Contact = { path: string; topic: string; type: string; priority: string; body: string }
type AppleAnswer = { status: number; reason?: string } | "hang up"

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
const sessions = new Set<ServerHttp2Session>()

const makeCertificate = (name: string) => {
  const [key, certificate] = [join(folder, `${name}.key`), join(folder, `${name}.pem`)]
  execFileSync("openssl", ["req", "-x509", "-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:prime256v1", "-nodes", "-days", "2", "-keyout", key, "-out", certificate, "-subj", "/CN=localhost", "-addext", "subjectAltName=DNS:localhost"], { stdio: "ignore" })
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
    stream.on("end", () => {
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
      stream.respond({ ":status": answer.status })
      stream.end(answer.reason && JSON.stringify({ reason: answer.reason }))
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
  await worker.publish(CARD)
})

const tokenOf = (index: number) => index.toString(16).padStart(64, "a")
const install = (...pushTokens: string[]) => worker.setState(pushTokens.map((push_token, index) => ({ device_id: `phone-${index}`, push_token })), { day: "", used: 0 })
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
    const [reached, shared, gone, invented, broken] = [1, 2, 3, 4, 5].map(tokenOf)
    await install(reached, shared, shared, gone, invented, broken)
    answers.set(gone, { status: 410, reason: "Unregistered" })
    answers.set(invented, { status: 400, reason: "BadDeviceToken" })
    answers.set(broken, { status: 500, reason: "InternalServerError" })

    const { result, output } = await signal()

    expect(result).toEqual({ reached: 2, removed: 2, failed: 1 })
    expect(output).toBe("Signalled 5 phones: 2 reached, 2 removed because the card is gone, 1 failed.\n  1 failed: 500 InternalServerError")
    expect(await storedTokens()).toEqual([reached, shared, shared, broken])
    expect(contacts.map((contact) => contact.path).sort()).toEqual([reached, shared, gone, invented, broken].map((token) => `/3/device/${token}`))
    for (const contact of contacts) expect(contact).toMatchObject({ topic: TOPIC, type: "background", priority: "5", body: "{}" })
  })

  // Removing a phone cannot be undone: it registers again only when the card is
  // added again.
  it("removes nobody when Apple knows none of the phones", async () => {
    const tokens = [1, 2].map(tokenOf)
    await install(...tokens)
    for (const token of tokens) answers.set(token, { status: 400, reason: "DeviceTokenNotForTopic" })

    expect((await signal()).result).toEqual({ reached: 0, removed: 0, failed: 2 })
    expect(await storedTokens()).toEqual(tokens)
  })

  it("carries on over a new connection when Apple hangs up", async () => {
    const tokens = Array.from({ length: 30 }, (_, index) => tokenOf(index))
    await install(...tokens)
    answers.set(tokens[20], "hang up")

    expect((await signal()).result).toEqual({ reached: 30, removed: 0, failed: 0 })
  })

  it("counts every phone as failed, and keeps it, when Apple refuses the certificate", async () => {
    await install(tokenOf(1), tokenOf(2))
    const [privateKey, certificate] = await makeCertificate("someone-else")

    const { result, output } = await signal({ pushServer: { ...pushServer, privateKey, certificate } })

    expect(result).toEqual({ reached: 0, removed: 0, failed: 2 })
    expect(output).toContain("2 failed: no answer")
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

// Runs the script itself. Its two web addresses are sent to the stand-ins from
// inside the process, and it has no way to reach Apple's.
describe("scripts/signal-wallet-cards.ts", () => {
  const run = async (args: string[], variables: Record<string, string>) => {
    const reroute = `const real = fetch
      globalThis.fetch = (url, init) => real(new URL(url).hostname === "api.cloudflare.com" ? process.env.CLOUDFLARE_STAND_IN : new URL(new URL(url).pathname, process.env.SITE_STAND_IN), init)`
    const checkout = join(folder, "checkout")
    await mkdir(join(checkout, "app/public"), { recursive: true })
    await writeFile(join(checkout, "app/public/andrew-smith.pkpass"), CARD)
    await writeFile(join(checkout, "wrangler.toml"), await readFile("wrangler.toml"))

    return promisify(execFile)(process.execPath, ["--import", `data:text/javascript,${encodeURIComponent(reroute)}`, resolve("scripts/signal-wallet-cards.ts"), ...args], {
      cwd: checkout,
      env: { PATH: process.env.PATH, CLOUDFLARE_STAND_IN: queryUrl, SITE_STAND_IN: worker.url(), ...variables },
    })
  }

  it("only counts the phones unless it is told to send", async () => {
    await install(tokenOf(1), tokenOf(2))

    expect((await run([], { CLOUDFLARE_API_TOKEN: "database-token" })).stdout).toBe("2 phones registered for updates. Nothing was sent.\n")
  })

  it("does not send without the card's key", async () => {
    await expect(run(["--send"], { CLOUDFLARE_API_TOKEN: "database-token" })).rejects.toThrow("WALLET_PASS_KEY is not set")
  })
})
