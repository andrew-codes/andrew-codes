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
    stream.setEncoding("utf8")
    stream.setTimeout(ANSWER_TIMEOUT_MS, () => stream.close(constants.NGHTTP2_CANCEL))
    stream.on("response", (headers) => (status = Number(headers[constants.HTTP2_HEADER_STATUS])))
    stream.on("data", (chunk: string) => (body += chunk))
    // A dropped connection also ends here, with no status.
    stream.on("error", () => undefined)
    stream.on("close", () => resolve(status === undefined ? undefined : { status, reason: body ? JSON.parse(body).reason : "" }))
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

export { APPLE_PUSH_ORIGIN, signalPhones }
export type { PushAnswer, PushServer }
