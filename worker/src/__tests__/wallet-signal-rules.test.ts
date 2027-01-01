import { execFileSync } from "node:child_process"
import { createHash } from "node:crypto"
import { readFileSync } from "node:fs"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { DatabaseSync } from "node:sqlite"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { walletCard } from "../../../app/data/wallet-card"
import { handleWallet, type WalletEnv } from "../wallet"
import { signalWalletCards, type SignalEnv } from "../wallet-signal"
import { readMigrations } from "./wallet-harness"

// Rules for the signals that tell phones about a changed card, whatever order
// deploys, checks, phones, Apple's answers and failures come in:
//
// 1. A phone is signalled only when the live card's details differ from those it
//    was last told, or the site has since handed it others, or may have: a
//    download names no phone.
// 2. Every phone signed up when new details go live is told, whatever fails,
//    repeats or stops, or the status says that sending failed. A phone the site
//    handed a card is corrected too when that card is taken back.
// 3. No web request, and nothing on a preview, causes a signal while the site
//    serves the card everyone was told about.
// 4. A phone is removed only when it asks, or Apple says the card is not on it.
//
// From every state that a sequence of up to DEPTH - 1 of the events below can
// reach, every event runs against the real handlers on SQLite, the engine inside
// D1: two phones, two versions of the card and a card that cannot be read, with
// one phone's event or one deploy arriving while Apple is being asked.
//
// A phone downloads the card as it is added and when it is signalled. Asking what
// changed and downloading are two requests, and a deploy can come between them.
// A signalled phone always finds a card.

// Every sequence of up to this many events. A larger number finds more states,
// and takes longer than a test that runs on every change may.
const DEPTH = 8
const NOW = 1_798_700_000
const DAY = 86_400
const DEVICES = ["a1".repeat(16), "b2".repeat(16)]
const tokenOf = (device: string) => device.repeat(2)

type Version = "today" | "next"
type Live = Version | "unreadable"
type Apple = "accepted" | "refused" | "lost" | "no answer" | "gone" | "stops before saving"
// What the phone and Apple know, which the Worker cannot see. "told" is what
// Apple accepted a signal for, or what everyone had when the phone signed up.
// "hasOther" says that the site handed it a card other than that. "isSpared"
// says that it has had the one extra signal the last download allows.
type Phone = { told: string; holds: Version; hasOther: boolean; isSpared?: boolean }
type Row = { device_id: string; told: string | null; served: string | null }
type Signal = { seen: string | null; told: string | null; target: string | null; handed: string | null; recalled: "none" | "recent" | "old"; age: "none" | "fresh" | "a day"; failed: number; isBusy: boolean }
// "out" is what has been downloaded without the site knowing by which phone,
// "both" for more than one. Once it is not the live card, each phone may be
// signalled for it, until Apple has accepted one such signal.
// "read" is what the last check read, and "standing" the card that two checks in
// a row read with every phone, also when there is none, told it.
type State = { live: Live; signal: Signal; rows: Row[]; phones: Record<string, Phone>; out?: Version | "both"; read: Live; standing: Version }

let folder: string
let database: DatabaseSync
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
const versionOf = (code: string | null) => (Object.keys(details) as Version[]).find((version) => details[version] === code) ?? code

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
      const isExtra = !state.phones[device].hasOther && state.phones[device].told === details[live]
      if (isExtra && ((state.out ?? live) === live || state.phones[device].isSpared)) needless.push(device)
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
      if (state.phones[device]) {
        // The phone's request is not part of the run that may be stopped.
        apple = "accepted"
        await askWhatChanged(device)
        await download(device)
        // Apple and the site cannot make up for a card that is not there when
        // the phone comes for it, so it came just before.
        if (state.live === "unreadable" && state.phones[device]) state.phones[device].holds = live
        apple = answered
      }
      // Read last: the phone may have been added again, or removed, by now.
      const now = state.phones[device]
      if (now) {
        const isSameRow = now === before
        // Accepting settles what the phone has only if it fetched what was sent.
        const isConfirmed = isSameRow && answered === "accepted" && now.holds === live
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
  state.phones[device] = { told, holds: state.live, hasOther: (known && before.hasOther) || details[state.live] !== told }
}
// Wallet asks what changed, and is named the live card. It is the same phone
// afterwards, so it is changed in place.
const askWhatChanged = async (device: string) => {
  const answered = await request("GET", `/wallet/v1/devices/${device}/registrations/pass.codes.andrew.card`)
  const phone = state.phones[device]
  if (answered.status !== 200 || !phone) return
  const live = state.live as Version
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
  state = structuredClone(next)
  const { seen, told, target, handed, recalled, age, failed, isBusy } = next.signal
  const code = (version: string | null) => (version !== null && version in details ? details[version as Version] : version)
  query("UPDATE card_signal SET seen = ?, told = ?, target = ?, handed = ?, recalled = ?, since = ?, failed = ?, busy_until = ?, last_tried = ''").run(
    code(seen),
    code(told),
    code(target),
    code(handed),
    recalled === "none" ? null : recalled === "recent" ? NOW : NOW - DAY,
    age === "none" ? null : age === "fresh" ? NOW : NOW - DAY,
    failed,
    isBusy ? NOW + 600 : 0,
  )
  query("DELETE FROM registrations").run()
  // The day's limit on registrations has its own rules.
  query("UPDATE registration_totals SET written = 0").run()
  const insert = query("INSERT INTO registrations (device_id, push_token, generation, told, served) VALUES (?, ?, ?, ?, ?)")
  for (const row of next.rows) insert.run(row.device_id, tokenOf(row.device_id), `before-${row.device_id}`, code(row.told), code(row.served))
  for (const phone of Object.values(state.phones)) phone.told = code(phone.told)!
}
const read = (): State => {
  const signal = query("SELECT seen, told, target, handed, recalled, since, failed, busy_until FROM card_signal").get() as Record<string, number & string>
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
    },
    rows: (query("SELECT device_id, told, served FROM registrations ORDER BY device_id").all() as Record<string, string>[]).map((row) => ({ device_id: row.device_id, told: versionOf(row.told), served: versionOf(row.served) })),
    phones: Object.fromEntries(DEVICES.filter((device) => state.phones[device]).map((device) => [device, { ...state.phones[device], told: versionOf(state.phones[device].told)! }])),
  }
}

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
  expect(needless, "signalled for what it was told already").toEqual([])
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
  ...(["refused", "lost", "no answer", "gone", "stops before saving"] as const).map((answer): Event => ({ name: `check: ${answer}`, act: () => check(answer), isRepeat: (_before, asksApple) => !asksApple })),
  ...[...phoneEvents, ...deploys].map(({ name, act, isRepeat }): Event => ({ name: `check, while: ${name}`, act: () => check("accepted", act as () => void), isRepeat: (before, asksApple) => !asksApple || !!isRepeat?.(before, asksApple) })),
  {
    name: "a day passes",
    act: () => {
      database.exec(`UPDATE card_signal SET since = since - ${DAY}, recalled = recalled - ${DAY}, busy_until = 0`)
    },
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

beforeAll(async () => {
  folder = await mkdtemp(join(tmpdir(), "wallet-signal-rules-"))
  const served = resolve("app/public", walletCard.path.slice(1))
  const manifest = JSON.parse(execFileSync("unzip", ["-p", served, "manifest.json"]).toString())
  // Each version is kept to the served card's list alone, stored unpacked, which
  // reads far faster over the many runs below.
  const versions = { today: manifest, next: { ...manifest, "pass.json": "0".repeat(40) } }
  for (const [version, list] of Object.entries(versions) as [Version, object][]) {
    const card = join(folder, `${version}.pkpass`)
    await writeFile(join(folder, "manifest.json"), JSON.stringify(list))
    execFileSync("zip", ["-0", "-X", "-q", card, "manifest.json"], { cwd: folder })
    cards[version] = readFileSync(card)
    details[version] = createHash("sha256").update(JSON.stringify(list)).digest("hex")
  }

  database = new DatabaseSync(":memory:")
  database.function("unixepoch", () => NOW)
  database.function("date", { varargs: true }, () => "2026-12-31")
  for (const statement of await readMigrations()) database.exec(statement)
})
afterAll(async () => {
  database.close()
  await rm(folder, { recursive: true })
})

describe("rules for signalling a changed card, in every order", () => {
  it("hold from every state that deploys, checks, phones and failures can reach", async () => {
    const nothingKnown: Signal = { seen: null, told: null, target: null, handed: null, recalled: "none", age: "none", failed: 0, isBusy: false }
    // As it ships: phones stored by the Worker before, which keeps no marks.
    const starts: State[] = [[], DEVICES.slice(0, 1), DEVICES].map((devices) => ({
      live: "today",
      read: "today",
      standing: "today",
      signal: nothingKnown,
      rows: devices.map((device_id) => ({ device_id, told: null, served: null })),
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
    }

    // A Map also visits what is added while it is read, in the order of the
    // fewest events that reach it.
    const depth = new Map([...reached.keys()].map((key) => [key, 0]))
    for (const [key, before] of reached) {
      const taken = depth.get(key)!
      if (taken >= DEPTH) break
      let asksApple = false
      for (const { name, act, isRepeat } of events) {
        if (isRepeat?.(before, asksApple)) continue
        write(before)
        try {
          await act()
        } catch (error) {
          throw new Error(`${name}, from ${JSON.stringify(before)}: ${(error as Error).message}`)
        }
        if (name === "check: accepted") asksApple = asked.length > 0
        const after = read()
        // Asked only when a phone waits, the one case "done" would be wrong.
        if (after.rows.some((row) => row.served !== null || (row.told ?? after.signal.told) !== after.live)) {
          const status = (await (await request("GET", "/wallet/status")).json()) as { state: string }
          expect(status.state, `after ${name}, from ${JSON.stringify(before)}`).not.toBe("done")
        }
        const next = JSON.stringify(after)
        if (!depth.has(next)) depth.set(next, taken + 1)
        reached.set(next, after)
      }

      // Rule 2: left alone, with Apple accepting, every phone comes to hold the
      // live card.
      if (before.live === "unreadable") continue
      // Left alone long enough that a withdrawn card has had its turn.
      write({ ...before, signal: { ...before.signal, isBusy: false, recalled: before.signal.recalled === "none" ? "none" : "old" } })
      for (let run = 0; run < 3; run++) await check()
      const { signal } = read()
      const hasFailed = signal.failed === 1 && signal.target === before.live
      for (const phone of Object.values(state.phones)) {
        if (!hasFailed) expect(phone.holds, `never told, from ${JSON.stringify(before)}`).toBe(before.live)
      }
    }

    // So that the above cannot pass by reaching nothing: a failed send, a sent
    // change and a change taken back half way are among the states.
    const states = [...reached.values()]
    expect(states.some(({ signal }) => signal.failed === 1)).toBe(true)
    expect(states.some(({ signal }) => signal.handed !== null)).toBe(true)
    expect(states.some(({ signal }) => signal.told === "next")).toBe(true)
    expect(states.some(({ signal, rows }) => signal.told === "today" && signal.target === "today" && rows.some((row) => row.told === "next"))).toBe(true)
  }, 600_000)
})
