import { readCardDetails } from "../../app/libs/wallet-card/details"
import { walletCard } from "../../app/data/wallet-card"
import type { WalletDatabase, WalletEnv } from "./wallet"

// Signals the phones that have the Apple Wallet card when the published card
// shows something new. A schedule runs it (wrangler.toml); no request can. It
// compares what is live with what each phone was told, so a repeated or failed
// deploy, or a card only signed again, signals nobody, and a run that stops
// half way leaves the rest for the next one. Apple may accept a signal that
// never reaches the phone, so a phone that has not asked what changed since is
// signalled again a few times.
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
// At the 2,000 registrations the site stores, queuing and then telling every
// one of them four times a day is 16,000 of the 100,000 rows it may write. The
// repeats of a new card add three more such times.
const RECALL_EVERY_SECONDS = 6 * 60 * 60
const GIVE_UP_AFTER_SECONDS = 24 * 60 * 60
// When a phone that has not asked is signalled again, after the card was first
// sent. Then no more.
const REPEAT_AFTER_SECONDS = [1, 6, 24].map((hours) => hours * 60 * 60)
// How long Apple holds a signal for a phone that is off. It allows no more.
const KEEP_FOR_SECONDS = 30 * 24 * 60 * 60

// The first two say that the card left the phone. The others say that Apple
// never gave out this token for this card, which is what a made-up registration
// gets. No other answer removes a phone, because a phone does not register again
// on its own.
// https://developer.apple.com/documentation/usernotifications/handling-notification-responses-from-apns
const GONE = ["410 Unregistered", "410 ExpiredToken", "400 BadDeviceToken", "400 DeviceTokenNotForTopic"]

type Signal = { seen: string | null; told: string | null; target: string | null; handed: string | null; may_recall: number; age: number | null; repeats: number; since: number | null; failed: number; last_tried: string }
type Phone = { push_token: string; turn: string; generations: string }

// Nothing when a card's bytes are not a card that can be read.
const readDetails = async (card: ArrayBuffer) => {
  try {
    return await readCardDetails(card)
  } catch {
    return undefined
  }
}

// Nothing when the published card cannot be read.
const readLiveDetails = async (env: Pick<WalletEnv, "ASSETS">) => {
  try {
    const card = await env.ASSETS.fetch(new Request(new URL(walletCard.path, walletCard.webServiceURL)))
    return card.ok ? await readDetails(await card.arrayBuffer()) : undefined
  } catch {
    return undefined
  }
}

const readSignal = (database: WalletDatabase) => database.prepare("SELECT seen, told, target, handed, since, failed FROM card_signal").first<Signal>()

// Looks three times in the index of what phones asked for, so that this public
// address reads a few rows however many phones there are.
const HAS_UNASKED = "SELECT EXISTS (SELECT 1 FROM registrations WHERE asked IS NULL) OR EXISTS (SELECT 1 FROM registrations WHERE asked < ?1) OR EXISTS (SELECT 1 FROM registrations WHERE asked > ?1) AS found"

// For the live card: done once every phone has asked for it, sent while Apple
// took every signal and a phone has not, waiting or failed before that. It gives
// no number of phones.
const readStatus = async (env: Pick<WalletEnv, "ASSETS" | "WALLET_DB">) => {
  const [live = null, signal] = await Promise.all([readLiveDetails(env), readSignal(env.WALLET_DB)])
  const isAimedAtLive = live !== null && signal?.target === live
  // A downloaded card that is not the live one has still to be acted on.
  const isSettled = signal?.since === null && (signal.handed === null || signal.handed === live)
  let state = isAimedAtLive && signal.failed ? "failed" : "waiting"
  if (state === "waiting" && isAimedAtLive && signal.told === live && isSettled) {
    const unasked = await env.WALLET_DB.prepare(HAS_UNASKED).bind(live).first<{ found: number }>()
    state = unasked?.found ? "sent" : "done"
  }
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
  } catch {
    // No answer, or one that cannot be read, is no reason to remove or mark.
  }
  return "kept"
}

// Records that a phone asked what changed while the card being sent was live.
// Anyone can repeat the request, so it writes once for each card.
const noteAsked = (database: WalletDatabase, deviceId: string, live: string) => database.prepare("UPDATE registrations SET asked = ?2 WHERE device_id = ?1 AND asked IS NOT ?2 AND (SELECT target FROM card_signal) = ?2").bind(deviceId, live).run()

// Only the rows read before asking: a phone that registers meanwhile is new.
const OF_THIS_ATTEMPT = "push_token = ?1 AND generation IN (SELECT value FROM json_each(?2))"

const tell = async (env: SignalEnv, live: string, sends: number, { push_token, generations }: Phone) => {
  const answer = await signalPhone(env, push_token)
  const save = (sql: string, ...values: unknown[]) =>
    env.WALLET_DB.prepare(sql)
      .bind(push_token, generations, ...values)
      .run()
  // Saved phone by phone, so a run that stops repeats at most what was in flight.
  if (answer === "gone") return save(`DELETE FROM registrations WHERE ${OF_THIS_ATTEMPT}`)
  // A card handed out during this send may have reached the phone after the
  // signalled one, so the phone goes on waiting.
  if (answer === "accepted") return save(`UPDATE registrations SET told = ?3, served = NULL WHERE ${OF_THIS_ATTEMPT} AND overtaken_in IS NOT ?4`, live, sends)
  // Any other answer writes nothing, so that refusals all day cost no writes per
  // phone. A signal that reached the phone without an answer still makes it ask
  // what changed, and servedNotes() marks what it gets then.
}

// The statements to run where the site hands a named phone the live card,
// without knowing which phone took which before: it is added, or it asks what
// changed. If that card is not what the phone was last told, it may now hold
// either, so it waits for a signal even if the card is taken back before two
// checks have read it. Before the first check there is nothing to take it back
// to. A card that cannot be read is noted as empty, which matches none.
//
// A card other than the one a running check sends also marks that send, even
// for a card noted before, so that its answer does not settle the phone. Anyone
// can repeat these requests: a phone is written for its first such card, and
// once more for each send it overtakes.
const DIFFERS = "(SELECT coalesce(registrations.told, card_signal.told) FROM card_signal) IS NOT ?2"
const OVERTAKES = "(SELECT busy_until > unixepoch() AND target IS NOT ?2 FROM card_signal)"
const servedNotes = (database: WalletDatabase, deviceId: string, live = "") => [
  database
    .prepare(
      `UPDATE registrations SET
         served = coalesce(served, CASE WHEN ${DIFFERS} THEN ?2 END),
         overtaken_in = CASE WHEN ${OVERTAKES} THEN (SELECT sends FROM card_signal) ELSE overtaken_in END
       WHERE device_id = ?1 AND (SELECT told FROM card_signal) IS NOT NULL
         AND ((served IS NULL AND ${DIFFERS}) OR (${OVERTAKES} AND overtaken_in IS NOT (SELECT sends FROM card_signal)))`,
    )
    .bind(deviceId, live),
  // So that the next check looks for it.
  database.prepare("UPDATE card_signal SET since = unixepoch() WHERE since IS NULL AND EXISTS (SELECT 1 FROM registrations WHERE device_id = ?1 AND served IS NOT NULL)").bind(deviceId),
]

// Wallet updates a card with a request that does not say which phone asks. So a
// card sent that way while phones wait, or that is not the card everyone was
// told about and is being sent, is noted: if it is withdrawn, every phone that
// may have it can be signalled. Two such cards are noted as empty, which matches
// none. Anyone can repeat the request, so a card already noted writes nothing.
// The file the Add to Apple Wallet button links to does not come this way; the
// registration that follows it names the phone.
const noteDownload = async (database: WalletDatabase, card: ArrayBuffer) => {
  await database
    .prepare(
      `UPDATE card_signal SET handed = CASE WHEN handed IS NULL OR handed = ?1 THEN ?1 ELSE '' END
       WHERE told IS NOT NULL AND (since IS NOT NULL OR told IS NOT ?1 OR target IS NOT ?1) AND handed IS NOT ?1 AND handed IS NOT ''`,
    )
    .bind((await readDetails(card)) ?? "")
    .run()
}

// A phone waits while what it was last told differs from the live card, or while
// nobody knows which card it has, because the site handed it another one.
const WAITING = "(coalesce(registrations.told, card_signal.told) IS NOT ?1 OR registrations.served IS NOT NULL)"

const send = async (env: SignalEnv, signal: Signal) => {
  const database = env.WALLET_DB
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

  const isNewTarget = live !== signal.target
  if (isNewTarget) await database.prepare("UPDATE card_signal SET target = ?1, since = unixepoch(), failed = 0, recalled = NULL, sent_at = unixepoch(), repeats = 0").bind(live).run()

  // A downloaded card that is no longer live may be on any phone, so each one
  // waits. The phones are marked first, so that a check stopped in between does
  // it again. A deploy still spreading can send cards out again and again, and
  // queuing everyone each time would use up the database's daily allowance, so
  // between two new cards a card stays noted until its turn. The wait and a
  // failure carry on, so that sending still stops after 24 hours.
  const isWithdrawn = signal.handed !== null && signal.handed !== live && (isNewTarget || !!signal.may_recall)
  if (isWithdrawn) {
    await database.prepare("UPDATE registrations SET served = ?1 WHERE served IS NULL AND (SELECT coalesce(registrations.told, card_signal.told) FROM card_signal) IS NOT ?1").bind(signal.handed).run()
    await database.prepare("UPDATE card_signal SET handed = NULL, recalled = unixepoch(), since = coalesce(since, unixepoch()) WHERE handed IS ?1").bind(signal.handed).run()
  }

  // A phone that was told and has not asked for the card may never have had its
  // signal, so it waits again, as one that may hold another card. One that Apple
  // has not taken a signal for waits already. The phones are marked
  // first, so that a check stopped in between does it again. Repeats that fell
  // due together go out as one.
  const due = isNewTarget || signal.age === null ? 0 : REPEAT_AFTER_SECONDS.filter((after) => signal.age! >= after).length
  const isRepeat = !signal.failed && due > signal.repeats
  if (isRepeat) {
    await database.prepare("UPDATE registrations SET served = '' WHERE served IS NULL AND asked IS NOT ?1 AND (SELECT coalesce(registrations.told, card_signal.told) FROM card_signal) IS ?1").bind(live).run()
    await database.prepare("UPDATE card_signal SET repeats = ?1, since = coalesce(since, unixepoch())").bind(due).run()
  }

  if (!isNewTarget && !isWithdrawn && !isRepeat && (signal.failed || (signal.since === null && signal.told === live))) return

  // Counted before the queue is read, so that a card handed out from here on
  // marks this send.
  const attempt = await database.prepare("UPDATE card_signal SET sends = sends + 1, since = coalesce(since, unixepoch()) RETURNING sends, unixepoch() - since AS seconds").first<{ sends: number; seconds: number }>()
  if (!attempt) return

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
    if (attempt.seconds >= GIVE_UP_AFTER_SECONDS) {
      await database.prepare("UPDATE card_signal SET failed = 1").run()
      return
    }
    // A phone counts as having asked only if it asks after its latest signal.
    // The + keeps this to the rows of these push tokens.
    await database
      .prepare("UPDATE registrations SET asked = NULL WHERE push_token IN (SELECT value FROM json_each(?1)) AND +asked IS NOT NULL")
      .bind(JSON.stringify(phones.map((phone) => phone.push_token)))
      .run()
    for (let next = 0; next < phones.length; next += AT_ONCE) {
      const group = phones.slice(next, next + AT_ONCE)
      // Every send ends before this check can, so that none runs beside the next.
      const failed = (await Promise.allSettled(group.map((phone) => tell(env, live, attempt.sends, phone)))).find((outcome) => outcome.status === "rejected")
      if (failed) throw failed.reason
    }
    await database.prepare("UPDATE card_signal SET last_tried = ?1").bind(phones.at(-1)!.turn).run()
  }

  // One statement, so no phone can register between the look and the mark.
  await database
    .prepare(`UPDATE card_signal SET told = ?1, since = NULL, handed = CASE WHEN handed IS NOT ?1 THEN handed END WHERE NOT EXISTS (SELECT 1 FROM registrations WHERE ${WAITING})`)
    .bind(live)
    .run()
}

const signalWalletCards = async (env: SignalEnv) => {
  const database = env.WALLET_DB
  const signal = await database.prepare("UPDATE card_signal SET busy_until = unixepoch() + ?1 WHERE busy_until <= unixepoch() RETURNING seen, told, target, handed, recalled IS NULL OR recalled <= unixepoch() - ?2 AS may_recall, unixepoch() - sent_at AS age, repeats, since, failed, last_tried, busy_until").bind(BUSY_SECONDS, RECALL_EVERY_SECONDS).first<Signal & { busy_until: number }>()
  if (!signal) return
  try {
    await send(env, signal)
  } finally {
    // Only its own turn, in case it outlived that after all.
    await database.prepare("UPDATE card_signal SET busy_until = 0 WHERE busy_until = ?1").bind(signal.busy_until).run()
  }
}

export { noteAsked, noteDownload, readDetails, readLiveDetails, readStatus, servedNotes, signalWalletCards }
export type { SignalEnv }
