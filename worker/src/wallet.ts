import { walletCard } from "../../app/data/wallet-card"
import type { AssetsBinding } from "./mcp"
import { noteAsked, noteDownload, readDetails, readLiveDetails, readStatus, servedNotes } from "./wallet-signal"

// The web service an installed Apple Wallet card talks to: a phone registers
// when the card is added, asks what changed after Apple signals it, fetches the
// new card, and unregisters when the card is removed.
// https://developer.apple.com/documentation/walletpasses/adding-a-web-service-to-update-passes
//
// No request signals a phone or changes the card. A deploy changes the card
// file, and the scheduled check in wallet-signal.ts then signals the phones. A
// public address says how far that got. A phone counts as updated once it asks
// what changed, not once Apple accepts its signal. A request that hands a phone
// a card marks it when that is not the card it was last told about. A download names no
// phone, so it notes the card instead.

type Statement = {
  bind(...values: unknown[]): Statement
  first<Row>(): Promise<Row | null>
  run<Row>(): Promise<{ results: Row[] }>
}
type WalletDatabase = {
  prepare(sql: string): Statement
  batch<Row>(statements: Statement[]): Promise<{ results: Row[] }[]>
}
type WalletEnv = {
  ASSETS: AssetsBinding
  WALLET_DB: WalletDatabase
  REGISTRATION_LIMIT: { limit(options: { key: string }): Promise<{ success: boolean }> }
}

const ROUTE_PREFIX = "/wallet/"

// The token is public, so anyone can register made-up phones. These bound what
// that can cost: an exhausted free D1 allowance stops every database in the
// Cloudflare account until the next day (UTC).
const LIMITS = { devices: 2_000, writesPerDay: 500 }

const DEVICE_ID = /^[\w.-]{1,100}$/
const PUSH_TOKEN = /^[\da-f]{32,200}$/i
const MAX_BODY_LENGTH = 1_000

const answer = (status: number) => new Response(null, { status })

const isAuthorized = (request: Request) => request.headers.get("Authorization") === `ApplePass ${walletCard.authenticationToken}`

const fetchCard = (request: Request, env: WalletEnv, init?: RequestInit) => env.ASSETS.fetch(new Request(new URL(walletCard.path, request.url), init))

// When the published card last changed, in Unix seconds. A deployed file carries
// no date, so the first request to meet a new ETag dates it. An ETag is a hash of
// the content, so a deploy that leaves the card alone is not an update.
const readChangeDate = async (card: Response, env: WalletEnv) => {
  const etag = card.headers.get("ETag")?.replace(/^W\/|"/g, "")
  if (!etag) throw new Error("The card file has no ETag, so its version is unknown.")

  const known = await env.WALLET_DB.prepare("SELECT etag, changed_at FROM published_card").first<{ etag: string; changed_at: number }>()
  if (known?.etag === etag) return known.changed_at

  // Apple needs a later date for a later card, also when two come within a
  // second. Requests that meet a new card together must agree on its date, so
  // the statement compares again.
  const dated = await env.WALLET_DB.prepare("UPDATE published_card SET changed_at = CASE WHEN etag = ?1 THEN changed_at ELSE max(unixepoch(), changed_at + 1) END, etag = ?1 RETURNING changed_at").bind(etag).first<{ changed_at: number }>()
  if (!dated) throw new Error("The database has no row for the published card.")
  return dated.changed_at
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

// One IPv6 customer holds a whole /64 and can use a new address every time, so
// these are the four groups that name it. "::" stands for any number of zeros.
const toNetwork = (address: string) => {
  if (!address.includes(":")) return address
  const [before, after = []] = address.split("::").map((part) => part.split(":").filter(Boolean))
  const groups = [...before, ...Array<string>(8 - before.length - after.length).fill("0"), ...after]
  return groups
    .slice(0, 4)
    .map((group) => parseInt(group, 16))
    .join(":")
}

const register = async (request: Request, env: WalletEnv, limits: typeof LIMITS, deviceId: string) => {
  const pushToken = await readPushToken(request)
  if (!pushToken) return answer(400)
  if (!(await fetchCard(request, env, { method: "HEAD" })).ok) return answer(404)

  const { success: isWithinRate } = await env.REGISTRATION_LIMIT.limit({ key: toNetwork(request.headers.get("CF-Connecting-IP") ?? "") })
  if (!isWithinRate) return answer(429)

  const notes = servedNotes(env.WALLET_DB, deviceId, await readLiveDetails(env))
  // One transaction, because requests that arrive together would all pass a
  // check made before the write, or all take themselves for the first, and a
  // phone stored without its note would count as holding what it was told.
  const [before, stored] = await env.WALLET_DB.batch<{ isKnown: number; isFull: number }>([
    env.WALLET_DB.prepare("SELECT EXISTS (SELECT 1 FROM registrations WHERE device_id = ?1) AS isKnown, phones >= ?2 AS isFull FROM registration_totals").bind(deviceId, limits.devices),
    env.WALLET_DB.prepare(
      // A new phone has no mark of its own, so it counts as told what every
      // phone was. A known phone keeps its mark. The notes after this say
      // whether the card this phone was handed is another one.
      // A phone is its push token: what it was signalled about, and whether it
      // asked, stays with the token however often its codes are added. Its codes
      // can differ, so the one about the card being sent counts.
      `INSERT INTO registrations (device_id, push_token, generation, receipt)
       SELECT ?1, ?2, hex(randomblob(16)), (SELECT receipt FROM registrations WHERE push_token = ?2 ORDER BY receipt IS NOT (SELECT target FROM card_signal), receipt IS NULL LIMIT 1) FROM registration_totals
       WHERE (phones < ?3 OR EXISTS (SELECT 1 FROM registrations WHERE device_id = ?1)) AND (day < date('now') OR written < ?4)
       ON CONFLICT (device_id) DO UPDATE SET push_token = excluded.push_token, generation = excluded.generation, receipt = excluded.receipt
       RETURNING 1`,
    ).bind(deviceId, pushToken, limits.devices, limits.writesPerDay),
    ...notes,
  ])
  const [{ isKnown, isFull }] = before.results
  if (stored.results.length > 0) return answer(isKnown ? 200 : 201)

  // A phone that is already stored is refused too. A signal's clean-up may be
  // about to remove its earlier registration, so "registered" could be untrue.
  return answer(isFull && !isKnown ? 503 : 429)
}

const unregister = async (env: WalletEnv, deviceId: string) => {
  await env.WALLET_DB.prepare("DELETE FROM registrations WHERE device_id = ?1").bind(deviceId).run()
  return answer(200)
}

const listChanged = async (request: Request, env: WalletEnv, deviceId: string) => {
  const known = await env.WALLET_DB.prepare("SELECT 1 FROM registrations WHERE device_id = ?1").bind(deviceId).first()
  if (!known) return answer(204)
  const card = await fetchCard(request, env)
  if (!card.ok) return answer(204)
  const lastUpdated = String(await readChangeDate(card, env))
  // From the bytes that were dated, as a deploy may land between two reads.
  const live = (await readDetails(await card.arrayBuffer())) ?? ""
  // Also a phone that has this card already has asked for it.
  await noteAsked(env.WALLET_DB, deviceId, live)
  if (lastUpdated === new URL(request.url).searchParams.get("passesUpdatedSince")) return answer(204)
  await env.WALLET_DB.batch(servedNotes(env.WALLET_DB, deviceId, live))
  return Response.json({ serialNumbers: [walletCard.serialNumber], lastUpdated })
}

const serveCard = async (request: Request, env: WalletEnv) => {
  const card = await fetchCard(request, env)
  if (!card.ok) return answer(card.status)

  const changedAt = (await readChangeDate(card, env)) * 1000
  // Only this card's own date says that the phone has it. A later date can come
  // from a copy of an older card that someone passed on after the change.
  if (Date.parse(request.headers.get("If-Modified-Since") ?? "") === changedAt) {
    await card.body?.cancel()
    return answer(304)
  }

  const headers = new Headers(card.headers)
  headers.set("Content-Type", "application/vnd.apple.pkpass")
  headers.set("Last-Modified", new Date(changedAt).toUTCString())
  // Noted from the bytes sent, as a deploy may land between two reads.
  const body = await card.arrayBuffer()
  await noteDownload(env.WALLET_DB, body)
  return new Response(body, { headers })
}

// A hosted preview runs unmerged code on the live database, where it could
// remove the phones of real people. Its address is always under workers.dev.
// https://developers.cloudflare.com/workers/versions-and-deployments/version-urls/
const isPreview = ({ hostname }: URL) => hostname.endsWith(".workers.dev")

const handleWallet = async (request: Request, env: WalletEnv, limits = LIMITS): Promise<Response> => {
  const url = new URL(request.url)
  const [version, collection, ...rest] = url.pathname.slice(ROUTE_PREFIX.length).split("/")
  if (isPreview(url)) return answer(404)
  // Read by the GitHub job that runs when a merge changes the card.
  if (version === "status" && collection === undefined) return request.method === "GET" ? Response.json(await readStatus(env), { headers: { "Cache-Control": "no-store" } }) : answer(405)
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
export type { WalletDatabase, WalletEnv }
