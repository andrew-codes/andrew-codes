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
// Longer than the slowest run, which waits out every timeout.
const BUSY_SECONDS = 10 * 60
const GIVE_UP_AFTER_SECONDS = 24 * 60 * 60
// How long Apple holds a signal for a phone that is off. It allows no more.
const KEEP_FOR_SECONDS = 30 * 24 * 60 * 60

// The first two say that the card left the phone. The others say that Apple
// never gave out this token for this card, which is what a made-up registration
// gets. No other answer removes a phone, because a phone does not register again
// on its own.
// https://developer.apple.com/documentation/usernotifications/handling-notification-responses-from-apns
const GONE = ["410 Unregistered", "410 ExpiredToken", "400 BadDeviceToken", "400 DeviceTokenNotForTopic"]

type Signal = { seen: string | null; told: string | null; target: string | null; since: number | null; failed: number; last_tried: string }
type Phone = { push_token: string; turn: string; generations: string; asking: string | null }

const readLiveDetails = async (env: Pick<WalletEnv, "ASSETS">) => {
  const card = await env.ASSETS.fetch(new Request(new URL(walletCard.path, walletCard.webServiceURL)))
  return card.ok ? readCardDetails(await card.arrayBuffer()) : undefined
}

const readSignal = (database: WalletDatabase) => database.prepare("SELECT seen, told, target, since, failed FROM card_signal").first<Signal>()

// Done, waiting or failed, for the live card. It gives no number of phones.
const readStatus = async (env: Pick<WalletEnv, "ASSETS" | "WALLET_DB">) => {
  const [live = null, signal] = await Promise.all([readLiveDetails(env), readSignal(env.WALLET_DB)])
  const isAimedAtLive = signal !== null && signal.target === live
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
    return GONE.includes(`${response.status} ${JSON.parse(body).reason}`) ? "gone" : "refused"
  } catch {
    // No answer, or one that cannot be read, does not say whether Apple took it.
    return "unanswered"
  }
}

const tell = async (env: SignalEnv, live: string, { push_token, generations, asking }: Phone) => {
  const answer = await signalPhone(env, push_token)
  const database = env.WALLET_DB
  // Saved phone by phone, so a run that stops repeats at most what was in flight.
  // By generation, a phone that registered again since it was read is not removed.
  if (answer === "gone") return database.prepare("DELETE FROM registrations WHERE generation IN (SELECT value FROM json_each(?1))").bind(generations).run()
  if (answer === "accepted") return database.prepare("UPDATE registrations SET told = ?2, asking = NULL WHERE push_token = ?1").bind(push_token, live).run()
  // A refusal says Apple did not take this signal, and nothing about an earlier
  // one that went unanswered.
  if (answer === "refused" && asking === null) return database.prepare("UPDATE registrations SET asking = NULL WHERE push_token = ?1").bind(push_token).run()
}

// A phone waits while what it was last told differs from the live card, or while
// a signal to it has had no answer, so nobody knows which card it has.
const WAITING = "(coalesce(registrations.told, card_signal.told) IS NOT ?1 OR registrations.asking IS NOT NULL)"

const send = async (env: SignalEnv, signal: Signal) => {
  const database = env.WALLET_DB
  const live = await readLiveDetails(env)

  // A card seen once may not be everywhere yet, and a phone sent to fetch the
  // old one is not told again. So two checks in a row must read the same.
  if (!live || live !== signal.seen) {
    await database
      .prepare("UPDATE card_signal SET seen = ?1")
      .bind(live ?? null)
      .run()
    // The first check ever takes the card as known: nobody was told anything else.
    if (live && signal.told === null) await database.prepare("UPDATE card_signal SET told = ?1, target = ?1").bind(live).run()
    return
  }

  if (live !== signal.target) {
    await database.prepare("UPDATE card_signal SET target = ?1, since = unixepoch(), failed = 0").bind(live).run()
  } else if (signal.failed) return

  // One phone can hold two device codes with one push token. The queue carries
  // on from where the last run left it, and then starts again.
  const { results: phones } = await database
    .prepare(
      `SELECT push_token, min(generation) AS turn, json_group_array(generation) AS generations, max(asking) AS asking FROM registrations, card_signal
       WHERE ${WAITING}
       GROUP BY push_token ORDER BY turn <= ?3, turn LIMIT ?2`,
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
      // Written before asking, so a run that stops leaves them waiting.
      await database
        .prepare("UPDATE registrations SET asking = ?1 WHERE push_token IN (SELECT value FROM json_each(?2))")
        .bind(live, JSON.stringify(group.map((phone) => phone.push_token)))
        .run()
      await Promise.all(group.map((phone) => tell(env, live, phone)))
    }
    await database.prepare("UPDATE card_signal SET last_tried = ?1").bind(phones.at(-1)!.turn).run()
  }

  // One statement, so no phone can register between the look and the mark.
  await database.prepare(`UPDATE card_signal SET told = ?1, since = NULL WHERE NOT EXISTS (SELECT 1 FROM registrations WHERE ${WAITING})`).bind(live).run()
}

const signalWalletCards = async (env: SignalEnv) => {
  const database = env.WALLET_DB
  const signal = await database.prepare("UPDATE card_signal SET busy_until = unixepoch() + ?1 WHERE busy_until <= unixepoch() RETURNING seen, told, target, since, failed, last_tried").bind(BUSY_SECONDS).first<Signal>()
  if (!signal) return
  try {
    await send(env, signal)
  } finally {
    await database.prepare("UPDATE card_signal SET busy_until = 0").run()
  }
}

export { readStatus, signalWalletCards }
export type { SignalEnv }
