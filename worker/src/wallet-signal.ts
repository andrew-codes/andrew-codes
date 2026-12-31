import { readCardDetails } from "../../app/libs/wallet-card/details"
import { walletCard } from "../../app/data/wallet-card"
import type { WalletDatabase, WalletEnv } from "./wallet"

// Signals the phones that have the Apple Wallet card when the published card
// shows something new. A schedule runs it (wrangler.toml); no request can. It
// compares what is live with what each phone was told, so a repeated or failed
// deploy, or a card only signed again, signals nobody, and a run that stops
// half way leaves the rest for the next one.
// https://developer.apple.com/documentation/usernotifications/sending-notification-requests-to-apns

type SignalEnv = Pick<WalletEnv, "ASSETS" | "WALLET_DB"> & {
  // Presents the Pass Type ID certificate that only sends signals.
  // https://developers.cloudflare.com/workers/runtime-apis/bindings/mtls/
  WALLET_SIGNAL: { fetch(input: string, init: RequestInit): Promise<Response> }
}

const APPLE = "https://api.push.apple.com"

// The free plan allows a run 50 outside requests.
const PHONES_PER_RUN = 40
// And 6 connections open at once, so a longer queue would use up its own timeouts.
const AT_ONCE = 6
const ANSWER_TIMEOUT_MS = 30_000
// Cloudflare stops a scheduled run after 15 minutes, so a turn outlasts any run.
// https://developers.cloudflare.com/workers/platform/limits/#duration
const BUSY_SECONDS = 20 * 60
const GIVE_UP_AFTER_SECONDS = 24 * 60 * 60
// How long Apple holds a signal for a phone that is off. It allows no more.
const KEEP_FOR_SECONDS = 30 * 24 * 60 * 60

// The first two say that the card left the phone. The others say that Apple
// never gave out this token for this card, which is what a made-up registration
// gets. No other answer removes a phone, because a phone does not register again
// on its own.
// https://developer.apple.com/documentation/usernotifications/handling-notification-responses-from-apns
const GONE = ["410 Unregistered", "410 ExpiredToken", "400 BadDeviceToken", "400 DeviceTokenNotForTopic"]

type Signal = { seen: string | null; told: string | null; target: string | null; since: number | null; failed: number; last_tried: string; in_flight: string | null }
// The rows Apple is being asked about, and the card they are asked to fetch.
type InFlight = { card: string; tokens: string[]; generations: string[] }
type Phone = { push_token: string; turn: string; generations: string }

// Nothing when the published card cannot be read.
const readLiveDetails = async (env: Pick<WalletEnv, "ASSETS">) => {
  try {
    const card = await env.ASSETS.fetch(new Request(new URL(walletCard.path, walletCard.webServiceURL)))
    return card.ok ? await readCardDetails(await card.arrayBuffer()) : undefined
  } catch {
    return undefined
  }
}

const readSignal = (database: WalletDatabase) => database.prepare("SELECT seen, told, target, since, failed FROM card_signal").first<Signal>()

// Done, waiting or failed, for the live card. It gives no number of phones.
const readStatus = async (env: Pick<WalletEnv, "ASSETS" | "WALLET_DB">) => {
  const [live = null, signal] = await Promise.all([readLiveDetails(env), readSignal(env.WALLET_DB)])
  const isAimedAtLive = live !== null && signal?.target === live
  const state = isAimedAtLive && signal.failed ? "failed" : isAimedAtLive && signal.told === live && signal.since === null ? "done" : "waiting"
  return { live, told: signal?.told ?? null, state }
}

const signalPhone = async (env: SignalEnv, token: string) => {
  try {
    const response = await env.WALLET_SIGNAL.fetch(`${APPLE}/3/device/${token}`, {
      method: "POST",
      headers: {
        "apns-topic": walletCard.passTypeIdentifier,
        "apns-push-type": "background",
        // Apple refuses a background signal at any higher priority.
        "apns-priority": "5",
        "apns-expiration": String(Math.floor(Date.now() / 1000) + KEEP_FOR_SECONDS),
      },
      // The signal is empty: the phone then asks the site what is new.
      body: "{}",
      signal: AbortSignal.timeout(ANSWER_TIMEOUT_MS),
    })
    const body = await response.text()
    if (response.status === 200) return "accepted"
    if (GONE.includes(`${response.status} ${JSON.parse(body).reason}`)) return "gone"
    // A server error does not say whether Apple took the signal before it.
    return response.status < 500 ? "refused" : "unanswered"
  } catch {
    // No answer, or one that cannot be read, does not say whether Apple took it.
    return "unanswered"
  }
}

// Only the rows read before asking: a phone that registers meanwhile is new.
const OF_THIS_ATTEMPT = "push_token = ?1 AND generation IN (SELECT value FROM json_each(?2))"

const tell = async (env: SignalEnv, live: string, { push_token, generations }: Phone) => {
  const answer = await signalPhone(env, push_token)
  const save = (sql: string, ...values: unknown[]) =>
    env.WALLET_DB.prepare(sql)
      .bind(push_token, generations, ...values)
      .run()
  // Saved phone by phone, so a run that stops repeats at most what was in flight.
  if (answer === "gone") return save(`DELETE FROM registrations WHERE ${OF_THIS_ATTEMPT}`)
  if (answer === "accepted") return save(`UPDATE registrations SET told = ?3, asking = NULL WHERE ${OF_THIS_ATTEMPT}`, live)
  // A refusal writes nothing, so that refusals all day cost no writes per phone,
  // and leaves alone what an earlier signal with no answer said.
  if (answer === "unanswered") return save(`UPDATE registrations SET asking = ?3 WHERE ${OF_THIS_ATTEMPT} AND asking IS NOT ?3`, live)
}

// A run that stopped while asking saved no answer, so the phones it was asking
// about, and had not marked, may have the card. A phone added again since then
// has new rows, which register() marks by itself.
const recover = async (database: WalletDatabase, { card, tokens, generations }: InFlight) => {
  await database
    .prepare("UPDATE registrations SET asking = ?1 WHERE push_token IN (SELECT value FROM json_each(?2)) AND generation IN (SELECT value FROM json_each(?3)) AND told IS NOT ?1 AND asking IS NOT ?1")
    .bind(card, JSON.stringify(tokens), JSON.stringify(generations))
    .run()
  await database.prepare("UPDATE card_signal SET in_flight = NULL").run()
}

// A phone waits while what it was last told differs from the live card, or while
// a signal to it has had no answer, so nobody knows which card it has.
const WAITING = "(coalesce(registrations.told, card_signal.told) IS NOT ?1 OR registrations.asking IS NOT NULL)"

const send = async (env: SignalEnv, signal: Signal) => {
  const database = env.WALLET_DB
  if (signal.in_flight) await recover(database, JSON.parse(signal.in_flight))
  const live = (await readLiveDetails(env)) ?? null

  // A card seen once may not be everywhere yet, and a phone sent to fetch the
  // old one is not told again. So two checks in a row must read the same.
  // The first check ever takes the card as known, in one statement so that no
  // stop can leave it half known.
  if (!live || live !== signal.seen) {
    await database
      .prepare("UPDATE card_signal SET seen = ?1, told = coalesce(told, ?1), target = coalesce(target, ?1), since = CASE WHEN told IS NOT NULL AND seen IS NOT ?1 THEN coalesce(since, unixepoch()) ELSE since END")
      .bind(live)
      .run()
    return
  }

  if (live !== signal.target) {
    await database.prepare("UPDATE card_signal SET target = ?1, since = unixepoch(), failed = 0").bind(live).run()
  } else if (signal.failed || (signal.since === null && signal.told === live)) return

  // One phone can hold two device codes with one push token. The queue carries
  // on from where the last run left it, and then starts again.
  const { results: phones } = await database
    .prepare(
      `WITH queue AS (
         SELECT push_token, min(generation) AS turn FROM registrations, card_signal WHERE ${WAITING}
         GROUP BY push_token ORDER BY turn <= ?3, turn LIMIT ?2
       )
       SELECT push_token, turn, json_group_array(generation) AS generations
       FROM queue JOIN registrations USING (push_token) GROUP BY push_token ORDER BY turn <= ?3, turn`,
    )
    .bind(live, PHONES_PER_RUN, signal.last_tried)
    .run<Phone>()

  if (phones.length > 0) {
    const waited = await database.prepare("UPDATE card_signal SET since = coalesce(since, unixepoch()) RETURNING unixepoch() - since AS seconds").first<{ seconds: number }>()
    if (waited && waited.seconds >= GIVE_UP_AFTER_SECONDS) {
      await database.prepare("UPDATE card_signal SET failed = 1").run()
      return
    }
    for (let next = 0; next < phones.length; next += AT_ONCE) {
      const group = phones.slice(next, next + AT_ONCE)
      // Written before asking, so a run that stops leaves them waiting. One row,
      // however many registrations a push token has.
      const inFlight: InFlight = { card: live, tokens: group.map((phone) => phone.push_token), generations: group.flatMap((phone) => JSON.parse(phone.generations)) }
      await database.prepare("UPDATE card_signal SET in_flight = ?1").bind(JSON.stringify(inFlight)).run()
      // Every send ends before this check can, so that none runs beside the next.
      const failed = (await Promise.allSettled(group.map((phone) => tell(env, live, phone)))).find((outcome) => outcome.status === "rejected")
      if (failed) throw failed.reason
    }
    await database.prepare("UPDATE card_signal SET last_tried = ?1, in_flight = NULL").bind(phones.at(-1)!.turn).run()
  }

  // One statement, so no phone can register between the look and the mark.
  await database.prepare(`UPDATE card_signal SET told = ?1, since = NULL WHERE NOT EXISTS (SELECT 1 FROM registrations WHERE ${WAITING})`).bind(live).run()
}

const signalWalletCards = async (env: SignalEnv) => {
  const database = env.WALLET_DB
  const signal = await database.prepare("UPDATE card_signal SET busy_until = unixepoch() + ?1 WHERE busy_until <= unixepoch() RETURNING seen, told, target, since, failed, last_tried, in_flight, busy_until").bind(BUSY_SECONDS).first<Signal & { busy_until: number }>()
  if (!signal) return
  try {
    await send(env, signal)
  } finally {
    // Only its own turn, in case it outlived that after all.
    await database.prepare("UPDATE card_signal SET busy_until = 0 WHERE busy_until = ?1").bind(signal.busy_until).run()
  }
}

export { readStatus, signalWalletCards }
export type { SignalEnv }
