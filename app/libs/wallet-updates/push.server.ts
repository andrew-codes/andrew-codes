import { X509Certificate } from "node:crypto"
import { connect, constants, type ClientHttp2Session } from "node:http2"

// Tells phones that their Apple Wallet card changed. The signal is empty: Apple
// passes it on, and each phone then asks the site what is new.
// https://developer.apple.com/documentation/usernotifications/sending-notification-requests-to-apns

type PushServer = {
  origin: string
  certificate: string
  privateKey: string
  // The pass type, which the certificate must belong to.
  topic: string
  // Trusted in place of the public authorities; a stand-in for Apple needs it.
  authority?: string
}
type PushAnswer = { status: number; reason: string }

const APPLE_PUSH_ORIGIN = "https://api.push.apple.com"

// How long Apple holds a signal for a phone that is off. It allows no more.
const KEEP_FOR_SECONDS = 30 * 24 * 60 * 60
const ANSWER_TIMEOUT_MS = 30_000
const MAX_SILENT_CONNECTIONS = 3

// With a certificate for another card, Apple could call every phone unknown.
// https://developer.apple.com/documentation/usernotifications/handling-notification-responses-from-apns
const checkSender = ({ certificate, topic }: PushServer) => {
  const isForCard = new X509Certificate(certificate).subject.split("\n").includes(`UID=${topic}`)
  if (!isForCard) throw new Error(`The certificate is not for ${topic}.`)
}

// Every reason Apple documents:
// https://developer.apple.com/documentation/usernotifications/handling-notification-responses-from-apns
const APPLE_REASONS = new Set([
  "BadCertificate", "BadCertificateEnvironment", "BadCollapseId", "BadDeviceToken", "BadEnvironmentKeyIdInToken", "BadExpirationDate", "BadMessageId", "BadPath", "BadPriority", "BadTopic",
  "DeviceTokenNotForTopic", "DuplicateHeaders", "ExpiredProviderToken", "ExpiredToken", "Forbidden", "IdleTimeout", "InternalServerError", "InvalidProviderToken", "InvalidPushType",
  "MethodNotAllowed", "MissingDeviceToken", "MissingProviderToken", "MissingTopic", "PayloadEmpty", "PayloadTooLarge", "ServiceUnavailable", "Shutdown", "TooManyProviderTokenUpdates",
  "TooManyRequests", "TopicDisallowed", "UnrelatedKeyIdInToken", "Unregistered",
])

// Anything but a documented reason is not repeated, because it could be a push
// token: one can be all letters, like a reason.
const readReason = (body: string) => {
  if (!body) return ""
  try {
    const { reason } = JSON.parse(body)
    if (APPLE_REASONS.has(reason)) return reason
  } catch {
    // Reported below.
  }
  return "with an unknown reason"
}

const signal = (session: ClientHttp2Session, topic: string, token: string) =>
  new Promise<PushAnswer | undefined>((resolve) => {
    if (session.destroyed || session.closed) return resolve(undefined)

    const stream = session.request({
      [constants.HTTP2_HEADER_METHOD]: "POST",
      [constants.HTTP2_HEADER_PATH]: `/3/device/${token}`,
      "apns-topic": topic,
      "apns-push-type": "background",
      // Apple refuses a background signal at any higher priority.
      "apns-priority": "5",
      "apns-expiration": String(Math.floor(Date.now() / 1000) + KEEP_FOR_SECONDS),
    })
    let status: number | undefined
    let body = ""
    let hasEnded = false
    stream.setEncoding("utf8")
    stream.setTimeout(ANSWER_TIMEOUT_MS, () => stream.close(constants.NGHTTP2_CANCEL))
    stream.on("response", (headers) => (status = Number(headers[constants.HTTP2_HEADER_STATUS])))
    stream.on("data", (chunk: string) => (body += chunk))
    stream.on("end", () => (hasEnded = true))
    stream.on("error", () => undefined)
    // A dropped connection also ends here. An answer cut short is no answer.
    stream.on("close", () => {
      const isWhole = status !== undefined && hasEnded && !stream.aborted && stream.rstCode === constants.NGHTTP2_NO_ERROR
      resolve(isWhole ? { status: status!, reason: readReason(body) } : undefined)
    })
    stream.end("{}")
  })

// Answers by token. A token without one was never answered.
const signalPhones = async (tokens: readonly string[], server: PushServer) => {
  const answers = new Map<string, PushAnswer>()
  let waiting = [...tokens]

  // Apple hangs up on a sender with many bad tokens, and made-up registrations
  // are exactly that. The rest go over a new connection, until several in a row
  // get no answer at all. A phone signalled twice only asks for the card twice.
  let silentConnections = 0
  while (waiting.length > 0 && silentConnections < MAX_SILENT_CONNECTIONS) {
    const session = connect(server.origin, { cert: server.certificate, key: server.privateKey, ca: server.authority })
    session.on("error", () => undefined)
    const answeredBefore = answers.size
    await Promise.all(
      waiting.map(async (token) => {
        const answer = await signal(session, server.topic, token)
        if (answer) answers.set(token, answer)
      }),
    )
    session.destroy()
    silentConnections = answers.size === answeredBefore ? silentConnections + 1 : 0
    waiting = waiting.filter((token) => !answers.has(token))
  }

  return answers
}

export { APPLE_PUSH_ORIGIN, checkSender, signalPhones }
export type { PushAnswer, PushServer }
