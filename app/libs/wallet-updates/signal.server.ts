import { readFile } from "node:fs/promises"
import { checkSender, signalPhones, type PushAnswer, type PushServer } from "./push.server.ts"
import { readRegistrations, removeRegistrations, type Database } from "./registrations.server.ts"

type SignalOptions = {
  // Where phones get the card, and the same card in this checkout.
  publishedCard: URL
  committedCard: string
  database: Database
  // Left out to count the phones and signal none.
  pushServer?: PushServer
  log: (line: string) => void
}

const phones = (count: number) => (count === 1 ? "1 phone" : `${count} phones`)

// A signal sent before the new card is live is wasted: each phone fetches the
// old one and is not told again.
const checkCardIsLive = async (publishedCard: URL, committedCard: string) => {
  const response = await fetch(publishedCard, { cache: "no-store" })
  if (response.status === 404) throw new Error(`No card is published at ${publishedCard}, so there is nothing to signal.`)
  if (!response.ok) throw new Error(`${publishedCard} answered ${response.status}.`)
  const published = Buffer.from(await response.arrayBuffer())
  if (!published.equals(await readFile(committedCard))) throw new Error(`The card at ${publishedCard} is not the one in ${committedCard}. Deploy the new card, or update this checkout, then try again.`)
}

const describe = (answer: PushAnswer | undefined) => (answer ? `${answer.status} ${answer.reason}`.trim() : "no answer")

// The first two say that the card left the phone. The others say that Apple
// never gave out this token for this card, which is what a made-up registration
// gets. No other answer removes a phone, because a phone does not register again
// on its own.
const GONE = ["410 Unregistered", "410 ExpiredToken", "400 BadDeviceToken", "400 DeviceTokenNotForTopic"]

const signalInstalledCards = async ({ publishedCard, committedCard, database, pushServer, log }: SignalOptions) => {
  if (pushServer) checkSender(pushServer)
  await checkCardIsLive(publishedCard, committedCard)

  const registrations = await readRegistrations(database)
  // One phone can hold two device codes with one push token.
  const tokens = [...new Set(registrations.map((row) => row.push_token))]
  if (!pushServer) {
    log(`${phones(tokens.length)} registered for updates. Nothing was sent.`)
    return { reached: 0, removed: 0, failed: 0 }
  }

  const answers = await signalPhones(tokens, pushServer)
  const reached = tokens.filter((token) => answers.get(token)?.status === 200)
  const removed = tokens.filter((token) => GONE.includes(describe(answers.get(token))))
  const removedTokens = new Set(removed)
  if (removed.length > 0) await removeRegistrations(database, registrations.filter((row) => removedTokens.has(row.push_token)))

  const settled = new Set([...reached, ...removed])
  const failed = tokens.filter((token) => !settled.has(token))
  const reasons = Map.groupBy(failed, (token) => describe(answers.get(token)))

  log(`Signalled ${phones(tokens.length)}: ${reached.length} reached, ${removed.length} removed because the card is gone, ${failed.length} failed.`)
  for (const [reason, { length }] of reasons) log(`  ${length} failed: ${reason}`)

  return { reached: reached.length, removed: removed.length, failed: failed.length }
}

export { signalInstalledCards }
