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
//    was last told, or an earlier signal to it was never confirmed, so that only
//    sending again can settle it.
// 2. Every phone signed up when new details go live is told, whatever fails,
//    repeats or stops, or the status says that sending failed.
// 3. No web request, and nothing on a preview, causes a signal.
// 4. A phone is removed only when it asks, or Apple says the card is not on it.
//
// From every state that a sequence of up to DEPTH - 1 of the events below can
// reach, every event runs against the real handlers on SQLite, the engine inside
// D1: two phones, two versions of the card and a card that cannot be read, with
// one phone's event or one deploy arriving while Apple is being asked.
//
// A phone fetches the card as it is added and when it is signalled. Rule 2
// cannot hold in one case, which is left out: a phone fetches a card before two
// checks in a row have read it, and the card is taken back before Apple accepts
// a signal for that phone. By what it was last told it is then up to date. The
// test keeps its own note of what checks read, so that the Worker's marks never
// say which phones to leave out.

// Every sequence of up to this many events. A larger number finds more states,
// and takes longer than a test that runs on every change may.
const DEPTH = 9
const NOW = 1_798_700_000
const DAY = 86_400
const DEVICES = ["a1".repeat(16), "b2".repeat(16)]
const tokenOf = (device: string) => device.repeat(2)

type Version = "today" | "next"
type Live = Version | "unreadable"
type Apple = "accepted" | "refused" | "lost" | "no answer" | "gone" | "stops before saving"
// What the phone and Apple know, which the Worker cannot see. "told" is empty
// when nobody can know it. "isInDoubt" says that a signal to it went without a
// confirmed answer: none came, or the run stopped before saving it.
type Phone = { told: string; holds: Version; isUnread: boolean; isInDoubt: boolean }
type Row = { device_id: string; told: string | null; asking: string | null }
// "inFlight" names the card and devices a stopped check was asking about.
type InFlight = { card: string; devices: string[] } | null
type Signal = { seen: string | null; told: string | null; target: string | null; age: "none" | "fresh" | "a day"; failed: number; isBusy: boolean; inFlight: InFlight }
// The card the last check read, and the last one two checks in a row read.
type Readings = { last: Live; stable: Version }
type State = { live: Live; signal: Signal; rows: Row[]; phones: Record<string, Phone>; readings: Readings }

let folder: string
let database: DatabaseSync
const statements = new Map<string, ReturnType<DatabaseSync["prepare"]>>()
let state: State
// Set for one run of the check.
let apple: Apple = "accepted"
let meanwhile: (() => Promise<void> | void) | undefined
let asked: string[] = []
// The card the run of the check reads as it starts, and signals about.
let sending: Version
// Set until the run of the check has read the card.
let isReading = false
// Rule 1's breaks, asserted after a run: the sender takes anything thrown while
// it asks Apple for an unanswered signal.
let needless: string[] = []

const cards = {} as Record<Version, Uint8Array>
const details = {} as Record<Version, string>
const versionOf = (code: string | null) => (Object.keys(details) as Version[]).find((version) => details[version] === code) ?? code

// Read once for the more than a million runs below.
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
      if (isReading) noteReading()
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
      const wasInDoubt = state.phones[device].isInDoubt
      if (!wasInDoubt && state.phones[device].told === details[live]) needless.push(device)
      state.phones[device] = { ...state.phones[device], isInDoubt: true }
      const answered = apple
      const act = meanwhile
      meanwhile = undefined
      const before = state.phones[device]
      await act?.()
      // Apple may have had the signal or not, and no answer says which.
      if (answered === "lost") {
        if (state.phones[device] === before) state.phones[device] = { ...before, told: "" }
        throw new Error("no answer")
      }
      if (answered === "refused") {
        if (state.phones[device] === before) state.phones[device] = { ...before, isInDoubt: wasInDoubt }
        return Response.json({ reason: "TooManyRequests" }, { status: 429 })
      }
      if (answered === "gone") {
        // Gone means the card left this phone, unless it was added anew meanwhile.
        if (state.phones[device] === before) delete state.phones[device]
        return Response.json({ reason: "Unregistered" }, { status: 410 })
      }
      // The phone fetches what is live by now, also one that was added anew.
      // What one added anew was told stays as it was added.
      const now = state.phones[device]
      if (now) {
        const holds = state.live === "unreadable" ? now.holds : state.live
        const told = now !== before ? now.told : answered === "accepted" ? details[live] : ""
        const isConfirmed = now === before && answered === "accepted"
        state.phones[device] = { told, holds, isUnread: holds !== state.readings.stable, isInDoubt: !isConfirmed && now.isInDoubt }
      }
      if (answered === "no answer") throw new Error("no answer")
      return new Response(null)
    },
  },
}

// Called as a check reads the card.
const noteReading = () => {
  isReading = false
  const { readings, live } = state
  if (live !== "unreadable" && live === readings.last) {
    readings.stable = live
  }
  readings.last = live
}

const request = (method: string, path: string, host = "andrew.codes", body?: object) =>
  handleWallet(new Request(`https://${host}${path}`, { method, headers: { Authorization: `ApplePass ${walletCard.authenticationToken}` }, ...(body && { body: JSON.stringify(body) }) }), env)
const registration = (device: string) => `/wallet/v1/devices/${device}/registrations/pass.codes.andrew.card/andrew-smith`

// Wallet fetches the card as it is added, and then registers.
const addCard = async (device: string) => {
  if (state.live === "unreadable") return
  const known = query("SELECT 1 FROM registrations WHERE device_id = ?").get(device) !== undefined
  // Adding a card again does not confirm a signal sent before.
  const isInDoubt = state.phones[device]?.isInDoubt ?? false
  expect((await request("POST", registration(device), "andrew.codes", { pushToken: tokenOf(device) })).status).toBe(known ? 200 : 201)
  // What it counts as told follows the rule for adding a card, from the change
  // the site has under way and what Apple accepted before. No change under way:
  // a new phone is told what everyone was. A phone added again stays told only
  // the card being sent. Otherwise nobody can say.
  const { seen, told: everyone, target } = query("SELECT seen, told, target FROM card_signal").get() as Record<string, string | null>
  const before = state.phones[device]
  const told = known ? (before.told === target && seen === target ? before.told : "") : seen === everyone && target === everyone ? everyone! : ""
  state.phones[device] = { told, holds: state.live, isUnread: state.live !== state.readings.stable, isInDoubt }
}
const removeCard = async (device: string) => {
  expect((await request("DELETE", registration(device))).status).toBe(200)
  delete state.phones[device]
}

const write = (next: State) => {
  state = structuredClone(next)
  const { seen, told, target, age, failed, isBusy, inFlight } = next.signal
  const code = (version: string | null) => (version !== null && version in details ? details[version as Version] : version)
  query("UPDATE card_signal SET seen = ?, told = ?, target = ?, since = ?, failed = ?, busy_until = ?, last_tried = '', in_flight = ?").run(
    code(seen),
    code(told),
    code(target),
    age === "none" ? null : age === "fresh" ? NOW : NOW - DAY,
    failed,
    isBusy ? NOW + 600 : 0,
    inFlight && JSON.stringify({ card: code(inFlight.card), tokens: inFlight.devices.map(tokenOf), generations: inFlight.devices.map((device) => `before-${device}`) }),
  )
  query("DELETE FROM registrations").run()
  // The day's limit on registrations has its own rules.
  query("UPDATE registration_totals SET written = 0").run()
  const insert = query("INSERT INTO registrations (device_id, push_token, generation, told, asking) VALUES (?, ?, ?, ?, ?)")
  for (const row of next.rows) insert.run(row.device_id, tokenOf(row.device_id), `before-${row.device_id}`, code(row.told), code(row.asking))
  for (const phone of Object.values(state.phones)) phone.told = code(phone.told)!
}
const read = (): State => {
  const signal = query("SELECT seen, told, target, since, failed, busy_until, in_flight FROM card_signal").get() as Record<string, number & string>
  const inFlight = signal.in_flight ? (JSON.parse(signal.in_flight) as { card: string; generations: string[] }) : null
  const registered = query("SELECT device_id, generation FROM registrations ORDER BY device_id").all() as Record<string, string>[]
  return {
    live: state.live,
    signal: {
      seen: versionOf(signal.seen),
      told: versionOf(signal.told),
      target: versionOf(signal.target),
      age: signal.since === null ? "none" : NOW - signal.since >= DAY ? "a day" : "fresh",
      failed: signal.failed,
      isBusy: signal.busy_until > NOW,
      inFlight: inFlight && { card: versionOf(inFlight.card)!, devices: registered.filter((row) => inFlight.generations.includes(row.generation)).map((row) => row.device_id) },
    },
    rows: (query("SELECT device_id, told, asking FROM registrations ORDER BY device_id").all() as Record<string, string>[]).map((row) => ({ device_id: row.device_id, told: versionOf(row.told), asking: versionOf(row.asking) })),
    readings: { ...state.readings },
    phones: Object.fromEntries(DEVICES.filter((device) => state.phones[device]).map((device) => [device, { ...state.phones[device], told: versionOf(state.phones[device].told)! }])),
  }
}

const check = async (answer: Apple = "accepted", during?: () => Promise<void> | void) => {
  apple = answer
  meanwhile = during
  asked = []
  sending = state.live as Version
  isReading = true
  needless = []
  const before = query("SELECT device_id FROM registrations").all().length
  try {
    await signalWalletCards(env)
  } catch (error) {
    if ((error as Error).message !== "stopped") throw error
  }
  isReading = false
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
      database.exec(`UPDATE card_signal SET since = since - ${DAY}, busy_until = 0`)
    },
  },
  // Rule 3.
  ...[
    ["GET", "/wallet/status", "andrew.codes"],
    ["POST", "/wallet/status", "andrew.codes"],
    ["GET", "/wallet/status", "preview.andrew-codes.workers.dev"],
    ["GET", "/wallet/v1/passes/pass.codes.andrew.card/andrew-smith", "andrew.codes"],
  ].map(([method, path, host]) => ({
    name: `${method} ${host}${path}`,
    act: async () => {
      const before = read()
      asked = []
      await request(method, path, host)
      expect([asked, read()]).toEqual([[], before])
    },
  })),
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
  database.function("date", () => "2026-12-31")
  for (const statement of await readMigrations()) database.exec(statement)
})
afterAll(async () => {
  database.close()
  await rm(folder, { recursive: true })
})

describe("rules for signalling a changed card, in every order", () => {
  it("hold from every state that deploys, checks, phones and failures can reach", async () => {
    const nothingKnown: Signal = { seen: null, told: null, target: null, age: "none", failed: 0, isBusy: false, inFlight: null }
    // As it ships: phones stored by the Worker before, which keeps no marks.
    const starts: State[] = [[], DEVICES.slice(0, 1), DEVICES].map((devices) => ({
      live: "today",
      signal: nothingKnown,
      rows: devices.map((device_id) => ({ device_id, told: null, asking: null })),
      phones: Object.fromEntries(devices.map((device) => [device, { told: "today", holds: "today" as const, isUnread: false, isInDoubt: false }])),
      readings: { last: "today", stable: "today" },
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
        if (after.rows.some((row) => row.asking !== null || (row.told ?? after.signal.told) !== after.live)) {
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
      write({ ...before, signal: { ...before.signal, isBusy: false } })
      for (let run = 0; run < 3; run++) await check()
      const { signal } = read()
      const hasFailed = signal.failed === 1 && signal.target === before.live
      for (const phone of Object.values(state.phones)) {
        if (!hasFailed && !phone.isUnread) expect(phone.holds, `never told, from ${JSON.stringify(before)}`).toBe(before.live)
      }
    }

    // So that the above cannot pass by reaching nothing: a failed send, a sent
    // change and a change taken back half way are among the states.
    const states = [...reached.values()]
    expect(states.some(({ signal }) => signal.failed === 1)).toBe(true)
    expect(states.some(({ signal }) => signal.told === "next")).toBe(true)
    expect(states.some(({ signal, rows }) => signal.told === "today" && signal.target === "today" && rows.some((row) => row.told === "next"))).toBe(true)
  }, 600_000)
})
