import { walletCard } from "../../app/data/wallet-card"
import type { AssetsBinding } from "./mcp"

// The web service an installed Apple Wallet card talks to: a phone registers
// when the card is added, asks what changed after Apple signals it, fetches the
// new card, and unregisters when the card is removed.
// https://developer.apple.com/documentation/walletpasses/adding-a-web-service-to-update-passes
//
// Nothing here can signal a phone or change the card. The owner does both, by
// deploying a new card file and running scripts/signal-wallet-cards.ts.

type Statement = {
  bind(...values: unknown[]): Statement
  first<Row>(): Promise<Row | null>
  run(): Promise<{ meta: { changes: number } }>
}
type WalletEnv = {
  ASSETS: AssetsBinding
  WALLET_DB: { prepare(sql: string): Statement }
  REGISTRATION_LIMIT: { limit(options: { key: string }): Promise<{ success: boolean }> }
}

const ROUTE_PREFIX = "/wallet/"

// The token is public, so anyone can register made-up phones. These bound what
// that can cost: an exhausted free D1 allowance stops every database in the
// Cloudflare account until the next day (UTC), and each write counts every row.
const LIMITS = { devices: 2_000, writesPerDay: 500 }

const DEVICE_ID = /^[\w.-]{1,100}$/
const PUSH_TOKEN = /^[\da-f]{32,200}$/i
const MAX_BODY_LENGTH = 1_000

const answer = (status: number) => new Response(null, { status })

const isAuthorized = (request: Request) => request.headers.get("Authorization") === `ApplePass ${walletCard.authenticationToken}`

const fetchCard = (request: Request, env: WalletEnv, init?: RequestInit) => env.ASSETS.fetch(new Request(new URL(walletCard.path, request.url), init))

// The card's version is its file's ETag, a hash of the content, so a deploy
// that leaves the card alone is not an update.
const readCardVersion = async (request: Request, env: WalletEnv) => {
  const card = await fetchCard(request, env, { method: "HEAD" })
  if (!card.ok) return undefined
  const etag = card.headers.get("ETag")
  if (!etag) throw new Error("The card file has no ETag, so its version is unknown.")
  return etag.replace(/^W\/|"/g, "")
}

const readShortBody = async (request: Request) => {
  const reader = request.body?.pipeThrough(new TextDecoderStream()).getReader()
  let text = ""
  while (reader && text.length <= MAX_BODY_LENGTH) {
    const { done, value } = await reader.read()
    if (done) return text
    text += value
  }
  await reader?.cancel()
  return ""
}

const readPushToken = async (request: Request) => {
  try {
    const { pushToken } = JSON.parse(await readShortBody(request))
    return typeof pushToken === "string" && PUSH_TOKEN.test(pushToken) ? pushToken : undefined
  } catch {
    return undefined
  }
}

// One IPv6 customer holds a whole /64 and can use a new address every time.
const toNetwork = (address: string) => (address.includes(":") ? address.split("::")[0].split(":").slice(0, 4).join(":") : address)

const register = async (request: Request, env: WalletEnv, limits: typeof LIMITS, deviceId: string) => {
  const pushToken = await readPushToken(request)
  if (!pushToken) return answer(400)
  if (!(await readCardVersion(request, env))) return answer(404)

  const known = await env.WALLET_DB.prepare("SELECT push_token FROM registrations WHERE device_id = ?1").bind(deviceId).first<{ push_token: string }>()
  if (known?.push_token === pushToken) return answer(200)

  const { success: isWithinRate } = await env.REGISTRATION_LIMIT.limit({ key: toNetwork(request.headers.get("CF-Connecting-IP") ?? "") })
  if (!isWithinRate) return answer(429)

  // Each limit is checked inside the statement that writes, because requests
  // that arrive together would all pass a check made before it.
  const today = new Date().toISOString().slice(0, 10)
  const budget = await env.WALLET_DB.prepare("UPDATE registration_budget SET used = CASE WHEN day = ?1 THEN used + 1 ELSE 1 END, day = ?1 WHERE day <> ?1 OR used < ?2").bind(today, limits.writesPerDay).run()
  if (budget.meta.changes === 0) return answer(429)

  const stored = await env.WALLET_DB.prepare(
    `INSERT INTO registrations (device_id, push_token)
     SELECT ?1, ?2 WHERE (SELECT count(*) FROM registrations) < ?3 OR EXISTS (SELECT 1 FROM registrations WHERE device_id = ?1)
     ON CONFLICT (device_id) DO UPDATE SET push_token = excluded.push_token`,
  )
    .bind(deviceId, pushToken, limits.devices)
    .run()
  if (stored.meta.changes === 0) return answer(503)

  return answer(known ? 200 : 201)
}

const unregister = async (env: WalletEnv, deviceId: string) => {
  await env.WALLET_DB.prepare("DELETE FROM registrations WHERE device_id = ?1").bind(deviceId).run()
  return answer(200)
}

const listChanged = async (request: Request, env: WalletEnv, deviceId: string) => {
  const known = await env.WALLET_DB.prepare("SELECT 1 FROM registrations WHERE device_id = ?1").bind(deviceId).first()
  const version = known ? await readCardVersion(request, env) : undefined
  if (!version || version === new URL(request.url).searchParams.get("passesUpdatedSince")) return answer(204)
  return Response.json({ serialNumbers: [walletCard.serialNumber], lastUpdated: version })
}

const serveCard = async (request: Request, env: WalletEnv) => {
  const seen = request.headers.get("If-None-Match")
  const card = await fetchCard(request, env, seen ? { headers: { "If-None-Match": seen } } : undefined)
  if (card.status !== 200) return answer(card.status)
  const headers = new Headers(card.headers)
  headers.set("Content-Type", "application/vnd.apple.pkpass")
  return new Response(card.body, { headers })
}

const handleWallet = async (request: Request, env: WalletEnv, limits = LIMITS): Promise<Response> => {
  const [version, collection, ...rest] = new URL(request.url).pathname.slice(ROUTE_PREFIX.length).split("/")
  if (version !== "v1") return answer(404)

  if (collection === "devices") {
    const [deviceId, registrations, passType, serialNumber, ...extra] = rest
    if (registrations !== "registrations" || passType !== walletCard.passTypeIdentifier || extra.length > 0) return answer(404)
    if (!DEVICE_ID.test(deviceId)) return answer(400)

    // Apple sends no token here: knowing the device's code is the permission.
    if (request.method === "GET" && serialNumber === undefined) return listChanged(request, env, deviceId)

    if (serialNumber !== walletCard.serialNumber) return answer(404)
    if (request.method !== "POST" && request.method !== "DELETE") return answer(405)
    if (!isAuthorized(request)) return answer(401)
    return request.method === "POST" ? register(request, env, limits, deviceId) : unregister(env, deviceId)
  }

  if (collection === "passes") {
    const [passType, serialNumber, ...extra] = rest
    if (passType !== walletCard.passTypeIdentifier || serialNumber !== walletCard.serialNumber || extra.length > 0) return answer(404)
    if (request.method !== "GET") return answer(405)
    if (!isAuthorized(request)) return answer(401)
    return serveCard(request, env)
  }

  return answer(404)
}

export { LIMITS, ROUTE_PREFIX as WALLET_ROUTE_PREFIX, handleWallet }
export type { WalletEnv }
