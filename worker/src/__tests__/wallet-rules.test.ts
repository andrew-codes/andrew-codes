import { DatabaseSync } from "node:sqlite"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { walletCard } from "../../../app/data/wallet-card"
import { handleWallet, type WalletEnv } from "../wallet"
import { readMigration, startWalletWorker, type Registration, type Totals, type WalletWorker } from "./wallet-harness"

// Rules that hold whatever phones and strangers send, and in whatever order.
// They come from what was asked of the update service and from the privacy page:
//
// 1. Only a request with the card's token adds, changes or removes a phone, and
//    only the phone whose code it names.
// 2. Once a phone removes its card, nothing about that phone stays stored.
// 3. No more phones are stored than the limit, and no more registrations are
//    written in a day than the limit. A refused one uses up nothing.
// 4. A registered phone is offered the card exactly when the card it last saw
//    is not the published one.

const LIMITS = { devices: 2, writesPerDay: 3 }

const PHONES = ["a1", "b2", "c3"].map((pair) => pair.repeat(16))
const PUSH_TOKENS = ["d4", "e5"].map((pair) => pair.repeat(32))

// The limit for one network address counts by the minute, so its count has its
// own test.
const REGISTRATION_LIMIT = { limit: async () => ({ success: true }) }

const send = async (env: WalletEnv, method: "POST" | "DELETE", phone: string, pushToken = PUSH_TOKENS[0], token = walletCard.authenticationToken) => {
  const init = { method, headers: { Authorization: `ApplePass ${token}` }, ...(method === "POST" && { body: JSON.stringify({ pushToken }) }) }
  const request = new Request(`https://andrew.codes/wallet/v1/devices/${phone}/registrations/pass.codes.andrew.card/andrew-smith`, init)
  return (await handleWallet(request, env, LIMITS)).status
}

// From every state that any sequence of actions can reach, every action runs
// against the real handler, so a sequence of any length is covered. Small
// limits keep the states few enough to try each one. D1 needs a round trip for
// each statement, so these run on SQLite, the engine inside it.
describe("rules 1 to 3, in every order", () => {
  type State = { registrations: Registration[]; totals: Totals }

  const YESTERDAY = "2026-12-30"
  const TODAY = "2026-12-31"
  const TOMORROW = "2027-01-01"

  let database: DatabaseSync
  let env: WalletEnv

  beforeAll(async () => {
    database = new DatabaseSync(":memory:")
    // The database's own clock decides the day, so this sets that clock.
    database.function("date", () => TODAY)
    for (const statement of await readMigration()) database.exec(statement)
    const prepare = (sql: string, values: (string | number)[] = []): ReturnType<WalletEnv["WALLET_DB"]["prepare"]> => ({
      bind: (...bound) => prepare(sql, bound as (string | number)[]),
      first: async <Row>() => (database.prepare(sql).get(...values) as Row) ?? null,
      run: async <Row>() => ({ results: database.prepare(sql).all(...values) as Row[] }),
    })
    const batch = <Row>(statements: ReturnType<typeof prepare>[]) => Promise.all(statements.map((statement) => statement.run<Row>()))
    env = { ASSETS: { fetch: async () => new Response(null, { headers: { ETag: '"card"' } }) }, WALLET_DB: { prepare, batch }, REGISTRATION_LIMIT }
  })
  afterAll(() => database.close())

  const read = <Row>(sql: string) => database.prepare(sql).all().map((row) => ({ ...row })) as Row[]
  const readState = (): State => ({
    registrations: read("SELECT device_id, push_token FROM registrations ORDER BY device_id"),
    totals: read<Totals>("SELECT phones, day, written FROM registration_totals")[0],
  })
  const setState = ({ registrations, totals }: State) => {
    database.exec("DELETE FROM registrations")
    for (const row of registrations) database.prepare("INSERT INTO registrations VALUES (?, ?, ?)").run(row.device_id, row.push_token, `before-${row.device_id}`)
    database.prepare("UPDATE registration_totals SET day = ?, written = ?").run(totals.day, totals.written)
  }
  const generationOf = (phone: string) => read<{ device_id: string; generation: string }>("SELECT device_id, generation FROM registrations").find((row) => row.device_id === phone)?.generation

  const find = (state: State, phone: string) => state.registrations.find((row) => row.device_id === phone)
  const without = (state: State, phone: string) => state.registrations.filter((row) => row.device_id !== phone)
  const writtenToday = ({ totals }: State) => (totals.day === YESTERDAY ? 0 : totals.written)

  const add = (phone: string, pushToken: string) => async (before: State) => {
    const known = find(before, phone)
    const isFull = !known && before.registrations.length === LIMITS.devices
    const isSpent = writtenToday(before) === LIMITS.writesPerDay

    const status = await send(env, "POST", phone, pushToken)
    const after = readState()

    // Refused, also when this phone is stored with this token: no yes without a
    // new registration, because the earlier one may be about to be cleared up.
    if (isFull || isSpent) {
      expect([status, after]).toEqual([isFull ? 503 : 429, before])
      return
    }
    expect(status).toBe(known ? 200 : 201)
    expect(without(after, phone)).toEqual(without(before, phone))
    expect(find(after, phone)?.push_token).toBe(pushToken)
    // What tells a phone that registered again from the one read before it.
    expect(generationOf(phone)).toMatch(/^[\dA-F]{32}$/)
    expect(after.totals).toEqual({ phones: before.registrations.length + (known ? 0 : 1), day: before.totals.day === TOMORROW ? TOMORROW : TODAY, written: writtenToday(before) + 1 })
  }
  const addFromFlood = (phone: string) => async (before: State) => {
    const flooded = { ...env, REGISTRATION_LIMIT: { limit: async () => ({ success: false }) } }
    expect([await send(flooded, "POST", phone), readState()]).toEqual([429, before])
  }
  const remove = (phone: string) => async (before: State) => {
    const known = find(before, phone)
    expect(await send(env, "DELETE", phone)).toBe(200)
    const left = without(before, phone)

    expect(readState()).toEqual({ registrations: left, totals: { ...before.totals, phones: left.length } })
    // Every table, so that a copy kept anywhere else is found too. Another phone
    // may still hold the same push token.
    const everything = JSON.stringify(read<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table'").map(({ name }) => read(`SELECT * FROM ${name}`)))
    expect(everything).not.toContain(phone)
    if (known && !left.some((row) => row.push_token === known.push_token)) expect(everything).not.toContain(known.push_token)
  }
  const forge = (method: "POST" | "DELETE", phone: string) => async (before: State) => {
    expect(await send(env, method, phone, PUSH_TOKENS[1], "0".repeat(32))).toBe(401)
    expect(readState()).toEqual(before)
  }
  // Against the clock above, a stored day falls behind when midnight passes and
  // runs ahead when the database moves to a machine whose clock is behind.
  const store = (day: string) => async (before: State) => setState({ ...before, totals: { ...before.totals, day } })

  const actions = [
    ...PHONES.flatMap((phone) => [...PUSH_TOKENS.map((pushToken) => add(phone, pushToken)), addFromFlood(phone), remove(phone), forge("POST", phone), forge("DELETE", phone)]),
    store(YESTERDAY),
    store(TOMORROW),
  ]

  it("hold from every state that phones and strangers can reach", async () => {
    const start: State = { registrations: [], totals: { phones: 0, day: YESTERDAY, written: 0 } }
    const reached = new Map([[JSON.stringify(start), start]])

    // A Map also visits what is added while it is read.
    for (const before of reached.values()) {
      for (const act of actions) {
        setState(before)
        await act(before)
        const after = readState()
        expect(after.registrations.length).toBeLessThanOrEqual(LIMITS.devices)
        expect(after.totals.phones).toBe(after.registrations.length)
        expect(after.totals.written).toBeLessThanOrEqual(LIMITS.writesPerDay)
        reached.set(JSON.stringify(after), after)
      }
    }

    // None, one or two of three phones, each with either push token.
    const sets = new Set(Array.from(reached.values(), ({ registrations }) => JSON.stringify(registrations)))
    expect(sets.size).toBe(1 + 3 * 2 + 3 * 2 * 2)
  })
})

// Hundreds of round trips to a local server, which a busy machine answers slowly.
describe("rules on a local D1 database", { timeout: 30_000 }, () => {
  let worker: WalletWorker

  beforeAll(async () => {
    worker = await startWalletWorker()
    await worker.publish("the first card")
  })
  afterAll(() => worker.close())

  it("holds rule 3 when registrations arrive at once, from every number of phones and writes", async () => {
    // A day that cannot end while this runs.
    const day = "9999-12-31"
    for (let stored = 0; stored <= LIMITS.devices; stored++) {
      for (let written = 0; written <= LIMITS.writesPerDay; written++) {
        const before = Array.from({ length: stored }, (_, index) => ({ device_id: `before-${index}`, push_token: PUSH_TOKENS[0] }))
        await worker.setState(before, { day, written })

        const statuses = await Promise.all(Array.from({ length: 8 }, (_, index) => send({ ...worker.env(), REGISTRATION_LIMIT }, "POST", `arriving-${index}`)))

        const added = Math.min(LIMITS.devices - stored, LIMITS.writesPerDay - written)
        const label = `${stored} phones, ${written} writes`
        expect(statuses.filter((status) => status === 201), label).toHaveLength(added)
        expect(await worker.registrations(), label).toHaveLength(stored + added)
        expect(await worker.totals(), label).toEqual({ phones: stored + added, day, written: written + added })
      }
    }
  })

  // Apple's answers for a phone: 201 the first time it is stored, 200 after.
  it("tells one of two simultaneous registrations of a phone that it is the first", async () => {
    await worker.setState([], { day: "", written: 0 })

    const statuses = await Promise.all([1, 2].map(() => send({ ...worker.env(), REGISTRATION_LIMIT }, "POST", PHONES[0])))

    expect(statuses.sort()).toEqual([200, 201])
    expect(await worker.registrations()).toEqual([{ device_id: PHONES[0], push_token: PUSH_TOKENS[0] }])
  })

  const listChanges = async (phone: string, seen?: string) => {
    const query = seen === undefined ? "" : `?passesUpdatedSince=${seen}`
    const response = await worker.fetch(`/wallet/v1/devices/${phone}/registrations/pass.codes.andrew.card${query}`)
    return [response.status, await response.text()]
  }
  const offer = (published: number) => [200, `{"serialNumbers":["andrew-smith"],"lastUpdated":"${published}"}`]
  // The date given to a card that phones first asked for just after this time.
  const readDate = async (asked: number) => {
    const [{ changed_at: published }] = await worker.run<{ changed_at: number }>("SELECT changed_at FROM published_card")
    expect(published).toBeGreaterThanOrEqual(asked)
    expect(published).toBeLessThan(asked + 60)
    return published
  }
  const now = () => Math.floor(Date.now() / 1000)

  it("holds rule 4 for no card, the published card and each earlier card last seen", async () => {
    const [registered, stranger] = PHONES
    const nothingNew = [204, ""]
    await worker.setState([{ device_id: registered, push_token: PUSH_TOKENS[0] }], { day: "", written: 0 })

    // The cards a phone can have seen last, by the date each was given.
    const earlier: string[] = []
    for (const card of ["the first card", "the second card", undefined, "the third card"]) {
      await worker.publish(card)
      if (card === undefined) {
        for (const seen of [undefined, ...earlier]) expect(await listChanges(registered, seen)).toEqual(nothingNew)
        continue
      }

      const asked = now()
      const first = await listChanges(registered)
      const published = await readDate(asked)

      expect(first).toEqual(offer(published))
      for (const seen of earlier) expect(published).toBeGreaterThan(Number(seen))
      for (const seen of [undefined, ...earlier]) expect(await listChanges(registered, seen)).toEqual(offer(published))
      expect(await listChanges(registered, String(published))).toEqual(nothingNew)
      for (const seen of [undefined, String(published), ...earlier]) expect(await listChanges(stranger, seen)).toEqual(nothingNew)
      earlier.push(String(published))
    }
  })

  it("gives a new card one date when many phones ask at once", async () => {
    await worker.setState([{ device_id: PHONES[0], push_token: PUSH_TOKENS[0] }], { day: "", written: 0 })
    await worker.publish("a card nobody has asked for")

    const asked = now()
    const answers = await Promise.all(Array.from({ length: 8 }, () => listChanges(PHONES[0])))

    expect(answers).toEqual(Array(8).fill(offer(await readDate(asked))))
  })
})
