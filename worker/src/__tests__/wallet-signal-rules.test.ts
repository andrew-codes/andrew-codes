import { execFileSync } from "node:child_process"
import { createHash } from "node:crypto"
import { readFileSync } from "node:fs"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { DatabaseSync } from "node:sqlite"
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import { walletCard } from "../../../app/data/wallet-card"
import { handleWallet, type WalletEnv } from "../wallet"
import { signalWalletCards, type SignalEnv } from "../wallet-signal"
import { readMigrations } from "./wallet-harness"

// Rules for the signals that tell phones about a changed card, whatever order
// deploys, checks, phones, Apple's answers and failures come in:
//
// 1. A phone is signalled only when the live card's details differ from those it
//    was last told, or the site has since handed it others, or may have: a
//    download names no phone. A phone that was signalled about the live card and
//    has not asked what changed for it since is also signalled again, at most
//    once in each round of repeats: the rounds open 1 and 6 hours after the card
//    was first sent and late in the day, and none lasts past the day.
// 2. Every phone signed up when new details go live is told, whatever fails,
//    repeats or stops, or the status says that sending failed. A phone the site
//    handed a card is corrected too when that card is taken back.
// 3. No web request, and nothing on a preview, causes a signal while the site
//    serves the card everyone was told about.
// 4. A phone is removed only when it asks, or Apple says the card is not on it.
// 5. The status says done only when every registered phone was told the live
//    card and none owes an ask: each one signalled about it has been seen asking
//    what changed since its first signal for it, which adding the card again
//    does not stand in for. Once they all have and Apple took every signal, it
//    does say done. This is about asks, not about what Wallet holds or shows,
//    which the site does not see.
//
// From every state that a sequence of up to DEPTH - 1 of the events below can
// reach, every event runs against the real handlers on SQLite, the engine inside
// D1: two phones, two versions of the card and a card that cannot be read, with
// one phone's event or one deploy arriving while Apple is being asked.
//
// A phone downloads the card as it is added and when it is signalled. Asking what
// changed and downloading are two requests, and a deploy can come between them.
// A signalled phone always finds a card.

// Rules 1 to 4 run from every sequence of up to DEPTH events. Repeats, and what
// each phone asked for, make many times more states, so a second search takes
// them in, and rule 5, to fewer events. A larger number finds more states, and
// takes longer than a test that runs on every change may.
const DEPTH = 8
const DEPTH_WITH_REPEATS = 6
const NOW = 1_798_700_000
const DAY = 86_400
const HOUR = 60 * 60
// How long ago the card was first sent: before any repeat, as each round opens,
// within each round, and from a day on.
const AGES = [0, HOUR, 3 * HOUR, 6 * HOUR, 8 * HOUR, 23 * HOUR, DAY, 2 * DAY]
// The ages at which a round of repeats opens, by their place above.
const DUE = [1, 3, 5]
// Which round is open at an age, none from a day on.
const roundAt = (age: number) => (age >= DAY ? 0 : DUE.filter((due) => age >= AGES[due]).length)
const DEVICES = ["a1".repeat(16), "b2".repeat(16)]
const tokenOf = (device: string) => device.repeat(2)

type Version = "today" | "next"
type Live = Version | "unreadable"
type Apple = "accepted" | "unheard" | "refused" | "lost" | "no answer" | "gone" | "stops before saving"
// What the phone and Apple know, which the Worker cannot see. "told" is what
// Apple accepted a signal for, or what everyone had when the phone signed up.
// "hasOther" says that the site handed it a card other than that. "isSpared"
// says that it has had the one extra signal the last download allows. "signalled"
// is the card of its first signal for a card, until it adds the card or is handed
// another one, "asked" that card once it has asked about it since, and "repeats"
// the rounds of repeats that have reached it since the card was sent. "isUnheard"
// says that Apple took a signal it never got and it has downloaded nothing since.
// Asking alone does not give it the card.
type Phone = { told: string; holds: Version; hasOther: boolean; isSpared?: boolean; signalled?: Version; asked?: Version; repeats?: number[]; isUnheard?: boolean }
type Row = { device_id: string; told: string | null; served: string | null; receipt: string | null }
type Signal = { seen: string | null; told: string | null; target: string | null; handed: string | null; recalled: "none" | "recent" | "old"; age: "none" | "fresh" | "a day"; failed: number; isBusy: boolean; sentCard: string | null; sent: number | null; round: number; from: string | null }
// "out" is what has been downloaded without the site knowing by which phone,
// "both" for more than one. Once it is not the live card, each phone may be
// signalled for it, until Apple has accepted one such signal.
// "read" is what the last check read, and "standing" the card that two checks in
// a row read with every phone, also when there is none, told it.
type State = { live: Live; signal: Signal; rows: Row[]; phones: Record<string, Phone>; out?: Version | "both"; read: Live; standing: Version }

let folder: string
// Whether the search takes repeats and what phones asked for into its states.
// Without, no card has a time it was first sent, so no repeat falls due.
let withRepeats = false
let database: DatabaseSync
let tables: string[] = []
const statements = new Map<string, ReturnType<DatabaseSync["prepare"]>>()
let state: State
// Set for one run of the check.
let apple: Apple = "accepted"
let meanwhile: (() => Promise<void> | void) | undefined
// Every answer of a wave waits for it, so that no phone's note overtakes it.
let acting: Promise<void> | void
let asked: string[] = []
// The card the run of the check reads as it starts, and signals about.
let sending: Version
let isChecking = false
// Rule 1's breaks, asserted after a run: the sender takes anything thrown while
// it asks Apple for an unanswered signal.
let needless: string[] = []

const cards = {} as Record<Version, Uint8Array>
const details = {} as Record<Version, string>
// Both ways between a version's name and its details, in a receipt also with
// "asked " before them once asked for.
const codes = new Map<string, string>()
const versions = new Map<string, string>()
const codeOf = (version: string | null) => (version === null ? null : (codes.get(version) ?? version))
const versionOf = (code: string | null) => (code === null ? null : (versions.get(code) ?? code))

// Each statement is prepared once, for the many runs below.
const query = (sql: string) => {
  let statement = statements.get(sql)
  if (!statement) statements.set(sql, (statement = database.prepare(sql)))
  return statement
}

const prepare = (sql: string, values: (string | number | null)[] = []): ReturnType<WalletEnv["WALLET_DB"]["prepare"]> => {
  const all = () => {
    // A run that is stopped writes nothing from then on.
    if (apple === "stops before saving" && asked.length > 0) throw new Error("stopped")
    return query(sql).all(...values.map((value) => (typeof value === "string" && value in details ? details[value as Version] : value)))
  }
  return {
    bind: (...bound) => prepare(sql, bound as (string | number)[]),
    first: async <Row>() => (all()[0] as Row) ?? null,
    run: async <Row>() => ({ results: all() as Row[] }),
  }
}

const env: WalletEnv & SignalEnv = {
  ASSETS: {
    fetch: async () => {
      return state.live === "unreadable" ? new Response(null, { status: 404 }) : new Response(cards[state.live] as BodyInit, { headers: { ETag: `"${state.live}"` } })
    },
  },
  WALLET_DB: { prepare, batch: <Row>(statements: ReturnType<typeof prepare>[]) => Promise.all(statements.map((statement) => statement.run<Row>())) },
  REGISTRATION_LIMIT: { limit: async () => ({ success: true }) },
  WALLET_SIGNAL: {
    fetch: async (url) => {
      const device = DEVICES.find((candidate) => url.endsWith(tokenOf(candidate)))!
      const live = sending
      asked.push(device)
      // Rule 1.
      const contacted = state.phones[device]
      const isNeeded = contacted.hasOther || contacted.told !== details[live]
      const isExtra = !isNeeded && (state.out ?? live) !== live && !contacted.isSpared
      const isRepeat = !isNeeded && !isExtra
      if (isRepeat) {
        const { sent_at } = query("SELECT sent_at FROM card_signal").get() as { sent_at: number | null }
        const round = sent_at === null ? 0 : roundAt(NOW - sent_at)
        if (contacted.signalled !== live || contacted.asked === live || round === 0 || contacted.repeats?.includes(round)) needless.push(device)
        contacted.repeats = [...(contacted.repeats ?? []), round]
      } else if (contacted.signalled !== live) {
        contacted.signalled = live
        delete contacted.asked
        delete contacted.repeats
      }
      const answered = apple
      const before = state.phones[device]
      if (meanwhile) {
        const act = meanwhile
        meanwhile = undefined
        acting = act()
      }
      await acting
      // Apple may have had the signal or not, and no answer says which.
      if (answered === "lost") throw new Error("no answer")
      if (answered === "refused") return Response.json({ reason: "TooManyRequests" }, { status: 429 })
      if (answered === "gone") {
        // Gone means the card left this phone, unless it was added anew meanwhile.
        if (state.phones[device] === before) delete state.phones[device]
        return Response.json({ reason: "Unregistered" }, { status: 410 })
      }
      // The phone asks what changed and fetches what is live by now, also one
      // that was added anew, before the run saves the answer. What one added
      // anew was told stays as it was added.
      if (state.phones[device] && answered === "unheard") state.phones[device].isUnheard = true
      else if (state.phones[device]) {
        // The phone's request is not part of the run that may be stopped.
        apple = "accepted"
        await askWhatChanged(device)
        await download(device)
        // Apple and the site cannot make up for a card that is not there when
        // the phone comes for it, so it came just before.
        if (state.live === "unreadable" && state.phones[device]) state.phones[device].holds = live
        apple = answered
      }
      // Read last: the phone may have been added again, or removed, by now. The
      // answer to a repeat settles nothing.
      const now = state.phones[device]
      if (now && !isRepeat) {
        const isSameRow = now === before
        // Accepting settles what the phone has only if it fetched what was sent.
        const isAccepted = answered === "accepted" || answered === "unheard"
        const isConfirmed = isSameRow && isAccepted && (answered === "unheard" || now.holds === live)
        // A phone signalled about one card that fetched another may have both.
        const hasOther = !isConfirmed && (now.hasOther || (isSameRow && now.holds !== live))
        const isSpared = now.isSpared || (isConfirmed && isExtra)
        state.phones[device] = { ...now, told: isConfirmed ? details[live] : now.told, hasOther, ...(isSpared && { isSpared }) }
      }
      if (answered === "no answer") throw new Error("no answer")
      return new Response(null)
    },
  },
}

const request = (method: string, path: string, host = "andrew.codes", body?: object) =>
  handleWallet(new Request(`https://${host}${path}`, { method, headers: { Authorization: `ApplePass ${walletCard.authenticationToken}` }, ...(body && { body: JSON.stringify(body) }) }), env)
const registration = (device: string) => `/wallet/v1/devices/${device}/registrations/pass.codes.andrew.card/andrew-smith`

// Wallet downloads the card as it is added, and then registers.
const addCard = async (device: string) => {
  if (state.live === "unreadable") return
  const known = query("SELECT 1 FROM registrations WHERE device_id = ?").get(device) !== undefined
  expect((await request("POST", registration(device), "andrew.codes", { pushToken: tokenOf(device) })).status).toBe(known ? 200 : 201)
  // Adding a card again does not settle that the site handed this phone another
  // one. A new phone counts as told what everyone was, and one added again what
  // it was told before.
  const { told: everyone } = query("SELECT told FROM card_signal").get() as { told: string }
  const before = state.phones[device]
  const told = known ? before.told : everyone
  // What a known phone was signalled about, and asked for, stays.
  const { signalled, asked: askedFor, repeats } = (known && before) || {}
  state.phones[device] = { told, holds: state.live, hasOther: (known && before.hasOther) || details[state.live] !== told, ...(signalled && { signalled }), ...(askedFor && { asked: askedFor }), ...(repeats && { repeats }) }
}
// Wallet asks what changed, and is named the live card. It is the same phone
// afterwards, so it is changed in place.
const askWhatChanged = async (device: string) => {
  const answered = await request("GET", `/wallet/v1/devices/${device}/registrations/pass.codes.andrew.card`)
  const phone = state.phones[device]
  if (answered.status !== 200 || !phone) return
  const live = state.live as Version
  // Until the card has its time, a phone told of it counts as signalled.
  const { sent_card, target } = query("SELECT sent_card, target FROM card_signal").get() as { sent_card: string | null; target: string | null }
  if (target === details[live] && sent_card !== details[live] && !phone.hasOther && phone.told === details[live]) phone.signalled = live
  if (phone.signalled === live) phone.asked = live
  // Handed another card than it was told of, it has to ask again once signalled.
  else if (!phone.hasOther && details[live] !== phone.told) delete phone.signalled
  if (details[live] !== phone.told) phone.hasOther = true
}
// The download names no phone. What a phone holds comes from the bytes it was
// sent, and that card may now be on any phone, unless it was the settled one:
// live, what every phone had last confirmed, and no signal for another out.
const download = async (device?: string) => {
  const answered = await request("GET", "/wallet/v1/passes/pass.codes.andrew.card/andrew-smith")
  if (answered.status !== 200) return
  const bytes = Buffer.from(await answered.arrayBuffer())
  const sent = (Object.keys(cards) as Version[]).find((version) => bytes.equals(cards[version]))!
  const phone = device === undefined ? undefined : state.phones[device]
  if (phone) phone.holds = sent
  if (phone) delete phone.isUnheard
  const phones = Object.values(state.phones)
  // With no phone signed up, only the checks say that a card is the settled one.
  const isSettled = (phones.length > 0 || sent === state.standing) && !(isChecking && sent !== sending) && sent === state.live && phones.every((other) => !other.hasOther && other.told === details[sent])
  if (isSettled) return
  for (const other of phones) delete other.isSpared
  state.out = state.out === undefined || state.out === sent ? sent : "both"
}
const removeCard = async (device: string) => {
  expect((await request("DELETE", registration(device))).status).toBe(200)
  delete state.phones[device]
}

const write = (next: State) => {
  // A run changes the phones in place, and nothing else that it shares.
  state = { ...next, phones: Object.fromEntries(Object.entries(next.phones).map(([device, phone]) => [device, { ...phone, told: codeOf(phone.told)! }])) }
  const { seen, told, target, handed, recalled, age, failed, isBusy, sentCard, sent, round, from } = next.signal
  query("UPDATE card_signal SET seen = ?, told = ?, target = ?, handed = ?, recalled = ?, since = ?, failed = ?, busy_until = ?, sent_card = ?, sent_at = ?, round = ?, repeat_from = ?, last_tried = '', sends = 0").run(
    codeOf(seen),
    codeOf(told),
    codeOf(target),
    codeOf(handed),
    recalled === "none" ? null : recalled === "recent" ? NOW : NOW - DAY,
    age === "none" ? null : age === "fresh" ? NOW : NOW - DAY,
    failed,
    isBusy ? NOW + 600 : 0,
    codeOf(sentCard),
    sent === null ? null : NOW - AGES[sent],
    round,
    from,
  )
  query("DELETE FROM registrations").run()
  // The day's limit on registrations has its own rules.
  query("UPDATE registration_totals SET written = 0").run()
  query("UPDATE published_card SET etag = '', changed_at = 0").run()
  const insert = query("INSERT INTO registrations (device_id, push_token, generation, told, served, receipt) VALUES (?, ?, ?, ?, ?, ?)")
  for (const row of next.rows) insert.run(row.device_id, tokenOf(row.device_id), `before-${row.device_id}`, codeOf(row.told), codeOf(row.served), codeOf(row.receipt))
}
// All that the Worker reads in this test: the live card and every stored row.
const readStored = () => JSON.stringify([state.live, ...tables.map((table) => query(`SELECT * FROM ${table}`).all())])
const readAll = (): State => {
  const signal = query("SELECT seen, told, target, handed, recalled, since, failed, busy_until, sent_card, sent_at, round, repeat_from FROM card_signal").get() as Record<string, number & string>
  return {
    live: state.live,
    read: state.read,
    standing: state.standing,
    ...(state.out && { out: state.out }),
    signal: {
      seen: versionOf(signal.seen),
      told: versionOf(signal.told),
      target: versionOf(signal.target),
      handed: versionOf(signal.handed),
      recalled: signal.recalled === null ? "none" : NOW - signal.recalled >= DAY / 4 ? "old" : "recent",
      age: signal.since === null ? "none" : NOW - signal.since >= DAY ? "a day" : "fresh",
      failed: signal.failed,
      isBusy: signal.busy_until > NOW,
      sentCard: versionOf(signal.sent_card),
      sent: signal.sent_at === null ? null : AGES.filter((age) => NOW - signal.sent_at >= age).length - 1,
      round: signal.round,
      from: signal.repeat_from,
    },
    rows: (query("SELECT device_id, told, served, receipt FROM registrations ORDER BY device_id").all() as Row[]).map((row) => ({ device_id: row.device_id, told: versionOf(row.told), served: versionOf(row.served), receipt: versionOf(row.receipt) })),
    phones: Object.fromEntries(
      DEVICES.filter((device) => state.phones[device]).map((device) => {
        // Always in one order, because the order too tells two states apart.
        const { told, holds, hasOther, isSpared, signalled, asked, repeats, isUnheard } = state.phones[device]
        return [device, { told: versionOf(told)!, holds, hasOther, isSpared, signalled, asked, repeats, isUnheard }]
      }),
    ),
  }
}

// What the search tells states apart by.
const takenIn = (all: State): State => {
  if (withRepeats) return all
  return {
    ...all,
    signal: { ...all.signal, sent: null, round: 0, from: null },
    rows: all.rows.map((row) => ({ ...row, receipt: null })),
    phones: Object.fromEntries(Object.entries(all.phones).map(([device, { signalled: _signalled, asked: _asked, repeats: _repeats, ...phone }]) => [device, phone])),
  }
}
const read = () => takenIn(readAll())

const check = async (answer: Apple = "accepted", during?: () => Promise<void> | void) => {
  apple = answer
  meanwhile = during
  acting = undefined
  asked = []
  sending = state.live as Version
  needless = []
  const before = query("SELECT device_id FROM registrations").all().length
  const first = state.live
  const isHeld = (query("SELECT busy_until FROM card_signal").get() as { busy_until: number }).busy_until > NOW
  const { signal } = read()
  const isRunning = !isHeld && first !== "unreadable" && first === state.read
  // A card sent anew starts its rounds of repeats anew.
  if (isRunning && first !== signal.target) for (const phone of Object.values(state.phones)) delete phone.repeats
  // A repeat falls due for every phone that was signalled about the live card
  // and has not asked since, unless a download may have it signalled anyway.
  const round = signal.sent === null ? 0 : roundAt(AGES[signal.sent])
  const isRepeatDue = isRunning && first === signal.target && first === signal.sentCard && round > 0 && (round > signal.round || signal.from !== null) && (state.out ?? first) === first
  const owed = !isRepeatDue
    ? []
    : DEVICES.filter((device) => {
        const phone = state.phones[device]
        return phone?.signalled === first && phone.told === details[first as Version] && !phone.hasOther && phone.asked !== first && !phone.repeats?.includes(round)
      })
  // A card the Worker before this one sent has no time yet. As this run gives it
  // one, every phone told of it counts as signalled.
  if (isRunning && first === signal.target && signal.sentCard !== first) {
    for (const phone of Object.values(state.phones)) {
      if (phone.told !== details[first as Version] || phone.hasOther) continue
      phone.signalled = first as Version
      delete phone.repeats
    }
  }
  isChecking = true
  try {
    await signalWalletCards(env)
    // A check that another holds off reads nothing, and one that is stopped
    // confirms nothing.
    if (!isHeld) {
      const isToldAll = Object.values(state.phones).every((phone) => !phone.hasOther && phone.told === details[first as Version])
      if (first !== "unreadable" && first === state.read && isToldAll) state.standing = first
      state.read = first
    }
  } catch (error) {
    if ((error as Error).message !== "stopped") throw error
    state.read = first
  } finally {
    isChecking = false
  }
  // Called to report only, as this runs hundreds of thousands of times.
  if (needless.length > 0) expect(needless, "signalled for what it was told already").toEqual([])
  // Each phone that is owed a repeat is asked of Apple in the same run.
  if (owed.length > 0 && answer === "accepted" && !during) expect(asked, "a repeat that did not go out").toEqual(expect.arrayContaining(owed))
  // Rule 4.
  if (answer !== "gone" && !during) expect(query("SELECT device_id FROM registrations").all()).toHaveLength(before)
  apple = "accepted"
}

// An event that would run exactly as another does is left out, to keep the run
// short: it changes nothing, or it is a check that asks Apple nothing, which
// runs the same whatever Apple would have answered or what happened meanwhile.
type Event = { name: string; act: () => unknown; isRepeat?: (before: State, asksApple: boolean) => boolean }

const deploy = (live: Live) => () => {
  state.live = live
}
const isRegistered = (before: State, device: string) => before.rows.some((row) => row.device_id === device)
const phoneEvents: Event[] = DEVICES.flatMap((device) => [
  { name: `${device.slice(0, 2)} adds the card`, act: () => addCard(device), isRepeat: (before: State) => before.live === "unreadable" },
  { name: `${device.slice(0, 2)} removes the card`, act: () => removeCard(device), isRepeat: (before: State) => !isRegistered(before, device) },
  {
    name: `${device.slice(0, 2)} removes and adds it`,
    act: async () => {
      await removeCard(device)
      await addCard(device)
    },
    isRepeat: (before: State) => !isRegistered(before, device),
  },
  { name: `${device.slice(0, 2)} asks what changed`, act: () => askWhatChanged(device), isRepeat: (before: State) => before.live === "unreadable" || !isRegistered(before, device) },
  { name: `${device.slice(0, 2)} downloads the card`, act: () => download(device), isRepeat: (before: State) => before.live === "unreadable" || !isRegistered(before, device) },
])
const deploys: Event[] = (["today", "next", "unreadable"] as const).map((live) => ({ name: `deploy ${live}`, act: deploy(live), isRepeat: (before) => before.live === live }))

const events: Event[] = [
  ...phoneEvents,
  ...deploys,
  // First of the checks: it says for the others whether this state asks Apple.
  { name: "check: accepted", act: () => check() },
  ...(["unheard", "refused", "lost", "no answer", "gone", "stops before saving"] as const).map((answer): Event => ({ name: `check: ${answer}`, act: () => check(answer), isRepeat: (_before, asksApple) => !asksApple })),
  ...[...phoneEvents, ...deploys].map(({ name, act, isRepeat }): Event => ({ name: `check, while: ${name}`, act: () => check("accepted", act as () => void), isRepeat: (before, asksApple) => !asksApple || !!isRepeat?.(before, asksApple) })),
  {
    name: "a day passes",
    act: () => {
      database.exec(`UPDATE card_signal SET since = since - ${DAY}, recalled = recalled - ${DAY}, sent_at = sent_at - ${DAY}, busy_until = 0`)
    },
  },
  {
    name: "the next repeat falls due",
    act: () => {
      const { sent } = read().signal
      query("UPDATE card_signal SET sent_at = ?, busy_until = 0").run(NOW - AGES[DUE.find((due) => due > sent!)!])
    },
    isRepeat: (before) => before.signal.sent === null || before.signal.sent >= DUE.at(-1)!,
  },
  {
    name: "time passes within a round",
    act: () => {
      const { sent } = read().signal
      query("UPDATE card_signal SET sent_at = ?, busy_until = 0").run(NOW - AGES[sent! + 1])
    },
    isRepeat: (before) => before.signal.sent === null || !DUE.includes(before.signal.sent),
  },
  // Rule 3.
  ...[
    ["GET", "/wallet/status", "andrew.codes"],
    ["POST", "/wallet/status", "andrew.codes"],
    ["GET", "/wallet/status", "preview.andrew-codes.workers.dev"],
  ].map(([method, path, host]) => ({
    name: `${method} ${host}${path}`,
    act: async () => {
      const before = read()
      asked = []
      await request(method, path, host)
      expect([asked, read()]).toEqual([[], before])
    },
  })),
  // Signals nobody by itself; a card on its way is acted on if it is withdrawn.
  {
    name: "a download by nobody in particular",
    act: async () => {
      asked = []
      await download()
      expect(asked).toEqual([])
    },
    isRepeat: (before) => before.live === "unreadable",
  },
]

const readState = async () => ((await (await request("GET", "/wallet/status")).json()) as { state: string }).state

beforeAll(async () => {
  folder = await mkdtemp(join(tmpdir(), "wallet-signal-rules-"))
  const served = resolve("app/public", walletCard.path.slice(1))
  const manifest = JSON.parse(execFileSync("unzip", ["-p", served, "manifest.json"]).toString())
  // Each version is kept to the served card's list alone, stored unpacked, which
  // reads far faster over the many runs below.
  const lists = { today: manifest, next: { ...manifest, "pass.json": "0".repeat(40) } }
  for (const [version, list] of Object.entries(lists) as [Version, object][]) {
    const card = join(folder, `${version}.pkpass`)
    await writeFile(join(folder, "manifest.json"), JSON.stringify(list))
    execFileSync("zip", ["-0", "-X", "-q", card, "manifest.json"], { cwd: folder })
    cards[version] = readFileSync(card)
    details[version] = createHash("sha256").update(JSON.stringify(list)).digest("hex")
    for (const mark of ["", "asked "]) {
      codes.set(mark + version, mark + details[version])
      versions.set(mark + details[version], mark + version)
    }
  }

  // The Worker's own clock and the database's read one time.
  vi.spyOn(Date, "now").mockReturnValue(NOW * 1000)
  database = new DatabaseSync(":memory:")
  database.function("unixepoch", () => NOW)
  database.function("date", { varargs: true }, () => "2026-12-31")
  for (const statement of await readMigrations()) database.exec(statement)
  tables = database.prepare("SELECT name FROM sqlite_schema WHERE type = 'table'").all().map(({ name }) => name as string)
})
afterAll(async () => {
  vi.restoreAllMocks()
  database.close()
  await rm(folder, { recursive: true })
})

describe("rules for signalling a changed card, in every order", () => {
  it.each([
    ["rules 1 to 4", false, DEPTH],
    ["rules 1 to 5, with repeats", true, DEPTH_WITH_REPEATS],
  ])("hold from every state that deploys, checks, phones and failures can reach: %s", async (_name, isWithRepeats, deepest) => {
    withRepeats = isWithRepeats
    const taken_in = events.filter(({ name }) => withRepeats || (name !== "check: unheard" && name !== "the next repeat falls due" && name !== "time passes within a round"))
    const nothingKnown: Signal = { seen: null, told: null, target: null, handed: null, recalled: "none", age: "none", failed: 0, isBusy: false, sentCard: null, sent: null, round: 0, from: null }
    // As it ships: phones stored by the Worker before, which keeps no marks.
    const starts: State[] = [[], DEVICES.slice(0, 1), DEVICES].map((devices) => ({
      live: "today",
      read: "today",
      standing: "today",
      signal: nothingKnown,
      rows: devices.map((device_id) => ({ device_id, told: null, served: null, receipt: null })),
      phones: Object.fromEntries(devices.map((device) => [device, { told: "today", holds: "today" as const, hasOther: false }])),
    }))
    // The first check comes before any other deploy.
    const reached = new Map<string, State>()
    for (const start of starts) {
      write(start)
      await check()
      expect(asked).toEqual([])
      const adopted = read()
      reached.set(JSON.stringify(adopted), adopted)
      if (!withRepeats) continue
      // A card the Worker before this one sent, which kept no time for it: its
      // phones count as signalled.
      const sentBefore = { ...adopted, signal: { ...adopted.signal, sentCard: null }, phones: Object.fromEntries(Object.entries(adopted.phones).map(([device, phone]) => [device, { ...phone, signalled: "today" as const }])) }
      reached.set(JSON.stringify(sentBefore), sentBefore)
      // And a change whose signals Apple took and no phone got, from which every
      // repeat is within reach.
      deploy("next")()
      await check()
      await check("unheard")
      const unheard = read()
      reached.set(JSON.stringify(unheard), unheard)
    }

    // A Map also visits what is added while it is read, in the order of the
    // fewest events that reach it.
    const depth = new Map([...reached.keys()].map((key) => [key, 0]))
    // Many events leave the same rows behind, and so do many states once left
    // alone. What the status says then, and what follows, is checked once.
    const asksDone = new Set<string>()
    const leftAlone = new Set<string>()
    for (const [key, before] of reached) {
      const taken = depth.get(key)!
      if (taken >= deepest) break
      let asksApple = false
      for (const { name, act, isRepeat } of taken_in) {
        if (isRepeat?.(before, asksApple)) continue
        write(before)
        try {
          await act()
        } catch (error) {
          throw new Error(`${name}, from ${key}: ${(error as Error).message}`)
        }
        if (name === "check: accepted") asksApple = asked.length > 0
        const after = read()
        const next = JSON.stringify(after)
        // Rule 5. Asked only when a phone has still to hear, the one case "done"
        // would be wrong.
        if (after.rows.some((row) => row.served !== null || (row.told ?? after.signal.told) !== after.live || (withRepeats && after.phones[row.device_id]?.signalled === after.live && after.phones[row.device_id].asked !== after.live))) {
          const stored = readStored()
          if (!asksDone.has(stored)) expect(await readState(), `after ${name}, from ${key}`).not.toBe("done")
          asksDone.add(stored)
        }
        if (!depth.has(next)) depth.set(next, taken + 1)
        reached.set(next, after)
      }

      // Rule 2: left alone, with Apple accepting, every phone comes to hold the
      // live card.
      if (before.live === "unreadable") continue
      // Left alone long enough that a withdrawn card has had its turn.
      write({ ...before, signal: { ...before.signal, isBusy: false, recalled: before.signal.recalled === "none" ? "none" : "old" } })
      let isKnown = false
      for (let run = 0; run < 3 && !isKnown; run++) {
        await check()
        // With what the phones know, which the checks above and below read.
        const left = `${run} ${readStored()} ${JSON.stringify(readAll())}`
        isKnown = leftAlone.has(left)
        leftAlone.add(left)
      }
      if (isKnown) continue
      const { signal } = read()
      const hasFailed = signal.failed === 1 && signal.target === before.live
      for (const phone of Object.values(state.phones)) {
        // One that never got its signal waits for a repeat.
        if (!hasFailed && !phone.isUnheard) expect(phone.holds, `never told, from ${key}`).toBe(before.live)
      }
      if (hasFailed || !withRepeats) continue
      // Rule 5: once every phone has asked, the status says done.
      for (const { device_id } of read().rows) await askWhatChanged(device_id)
      await check()
      await check()
      for (const { device_id } of read().rows) await askWhatChanged(device_id)
      expect(await readState(), `not done, from ${key}`).toBe("done")
    }

    const states = [...reached.values()]
    expect(states.every(({ signal }) => signal.round <= DUE.length)).toBe(true)
    // So that the above cannot pass by reaching nothing: a failed send, a sent
    // change, a change taken back half way, and with repeats the last of them and
    // a phone that never got its signal are among the states.
    expect(states.some(({ signal }) => signal.failed === 1)).toBe(true)
    expect(states.some(({ signal }) => signal.handed !== null)).toBe(true)
    if (!withRepeats) return
    expect(states.some(({ signal }) => signal.round === DUE.length)).toBe(true)
    expect(states.some(({ phones }) => Object.values(phones).some((phone) => phone.repeats?.length === DUE.length))).toBe(true)
    expect(states.some(({ phones }) => Object.values(phones).some((phone) => phone.isUnheard))).toBe(true)
    expect(states.some(({ signal }) => signal.told === "next")).toBe(true)
    expect(states.some(({ signal, rows }) => signal.told === "today" && signal.target === "today" && rows.some((row) => row.told === "next"))).toBe(true)
  }, 600_000)
})
