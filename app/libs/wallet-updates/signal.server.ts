import { readFile } from "node:fs/promises"
import { signalPhones, type PushAnswer, type PushServer } from "./push.server.ts"
import { readPushTokens, removePushTokens, type Database } from "./registrations.server.ts"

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

// 410 says that the card left the phone. The other two say that Apple never
// gave out this token for this card, which is what a made-up registration gets.
const isGone = ({ status }: PushAnswer) => status === 410
const isUnknown = ({ status, reason }: PushAnswer) => status === 400 && (reason === "BadDeviceToken" || reason === "DeviceTokenNotForTopic")

const describe = (answer: PushAnswer | undefined) => (answer ? `${answer.status} ${answer.reason}`.trim() : "no answer")

const signalInstalledCards = async ({ publishedCard, committedCard, database, pushServer, log }: SignalOptions) => {
  await checkCardIsLive(publishedCard, committedCard)

  const tokens = await readPushTokens(database)
  if (!pushServer) {
    log(`${phones(tokens.length)} registered for updates. Nothing was sent.`)
    return { reached: 0, removed: 0, failed: 0 }
  }

  const answers = await signalPhones(tokens, pushServer)
  const withAnswer = (matches: (answer: PushAnswer) => boolean) => tokens.filter((token) => matches(answers.get(token) ?? { status: 0, reason: "" }))
  const reached = withAnswer(({ status }) => status === 200)
  // A phone does not register again on its own. If Apple knows none of them,
  // the likelier mistake is ours, and removing them all could not be undone.
  const removed = withAnswer((answer) => isGone(answer) || (reached.length > 0 && isUnknown(answer)))
  if (removed.length > 0) await removePushTokens(database, removed)

  const settled = new Set([...reached, ...removed])
  const failed = tokens.filter((token) => !settled.has(token))
  const reasons = Map.groupBy(failed, (token) => describe(answers.get(token)))

  log(`Signalled ${phones(tokens.length)}: ${reached.length} reached, ${removed.length} removed because the card is gone, ${failed.length} failed.`)
  for (const [reason, { length }] of reasons) log(`  ${length} failed: ${reason}`)

  return { reached: reached.length, removed: removed.length, failed: failed.length }
}

export { signalInstalledCards }
