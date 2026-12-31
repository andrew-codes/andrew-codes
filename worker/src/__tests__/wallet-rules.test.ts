import { DatabaseSync } from "node:sqlite"
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import { walletCard } from "../../../app/data/wallet-card"
import { handleWallet, type WalletEnv } from "../wallet"
import { readMigration, startWalletWorker, type Budget, type Registration, type WalletWorker } from "./wallet-harness"

// Rules that hold whatever phones and strangers send, and in whatever order.
// They come from what was asked of the update service and from the privacy page:
//
// 1. Only a request with the card's token adds, changes or removes a phone, and
//    only the phone whose code it names.
// 2. Once a phone removes its card, nothing about that phone stays stored.
// 3. No more phones are stored than the limit, and no more registrations are
//    written in a day than the limit.
// 4. A registered phone is offered the card exactly when the card it last saw
//    is not the published one.

const LIMITS = { devices: 2, writesPerDay: 3 }
const TODAY = "2026-12-30"
const YESTERDAY = "2026-12-29"

const PHONES = ["a1", "b2", "c3"].map((pair) => pair.repeat(16))
const PUSH_TOKENS = ["d4", "e5"].map((pair) => pair.repeat(32))

// The limit for one network address counts by the minute, so it has its own test.
const REGISTRATION_LIMIT = { limit: async () => ({ success: true }) }

const send = async (env: WalletEnv, method: "POST" | "DELETE", phone: string, pushToken = PUSH_TOKENS[0], token = walletCard.authenticationToken) => {
  const init = { method, headers: { Authorization: `ApplePass ${token}` }, ...(method === "POST" && { body: JSON.stringify({ pushToken }) }) }
  const request = new Request(`https://andrew.codes/wallet/v1/devices/${phone}/registrations/pass.codes.andrew.card/andrew-smith`, init)
  return (await handleWallet(request, env, LIMITS)).status
}

beforeAll(() => {
  // Fixes the day the handler counts in. Timers stay real for the runtime.
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(`${TODAY}T12:00:00Z`) })
})
afterAll(() => {
  vi.useRealTimers()
})

// From every state that any sequence of actions can reach, every action runs
// against the real handler, so a sequence of any length is covered. Small
// limits keep the states few enough to try each one. D1 needs a round trip for
// each statement, so these run on SQLite, the engine inside it.
describe("rules 1 to 3, in every order", () => {
  type State = { registrations: Registration[]; budget: Budget }

  let database: DatabaseSync
  let env: WalletEnv

  beforeAll(async () => {
    database = new DatabaseSync(":memory:")
    for (const statement of await readMigration()) database.exec(statement)
    const prepare = (sql: string, values: string[] = []): ReturnType<WalletEnv["WALLET_DB"]["prepare"]> => ({
      bind: (...bound) => prepare(sql, bound as string[]),
      first: async <Row>() => (database.prepare(sql).get(...values) as Row) ?? null,
      run: async () => ({ meta: { changes: Number(database.prepare(sql).run(...values).changes) } }),
    })
    env = { ASSETS: { fetch: async () => new Response(null, { headers: { ETag: '"card"' } }) }, WALLET_DB: { prepare }, REGISTRATION_LIMIT }
  })
  afterAll(() => database.close())

  const read = <Row>(sql: string) => database.prepare(sql).all().map((row) => ({ ...row })) as Row[]
  const readState = (): State => ({
    registrations: read("SELECT device_id, push_token FROM registrations ORDER BY device_id"),
    budget: read<Budget>("SELECT day, used FROM registration_budget")[0],
  })
  const setState = ({ registrations, budget }: State) => {
    database.exec("DELETE FROM registrations")
    for (const row of registrations) database.prepare("INSERT INTO registrations VALUES (?, ?)").run(row.device_id, row.push_token)
    database.prepare("UPDATE registration_budget SET day = ?, used = ?").run(budget.day, budget.used)
  }

  const find = (state: State, phone: string) => state.registrations.find((row) => row.device_id === phone)
  const without = (state: State, phone: string) => state.registrations.filter((row) => row.device_id !== phone)
  const usedToday = ({ budget }: State) => (budget.day === TODAY ? budget.used : 0)

  const add = (phone: string, pushToken: string) => async (before: State) => {
    const status = await send(env, "POST", phone, pushToken)
    const after = readState()

    expect(without(after, phone)).toEqual(without(before, phone))
    const known = find(before, phone)
    if (known?.push_token === pushToken) {
      expect([status, after]).toEqual([200, before])
    } else if (usedToday(before) === LIMITS.writesPerDay) {
      expect([status, after]).toEqual([429, before])
    } else {
      const isFull = !known && before.registrations.length === LIMITS.devices
      expect(status).toBe(isFull ? 503 : known ? 200 : 201)
      expect(find(after, phone)?.push_token).toBe(isFull ? undefined : pushToken)
      expect(usedToday(after)).toBe(usedToday(before) + 1)
    }
  }
  const remove = (phone: string) => async (before: State) => {
    expect(await send(env, "DELETE", phone)).toBe(200)

    expect(without(readState(), phone)).toEqual(without(before, phone))
    // Every table, so that a copy kept anywhere else is found too.
    for (const { name } of read<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table'")) {
      expect(JSON.stringify(read(`SELECT * FROM ${name}`)), name).not.toContain(phone)
    }
  }
  const forge = (method: "POST" | "DELETE", phone: string) => async (before: State) => {
    expect(await send(env, method, phone, PUSH_TOKENS[1], "0".repeat(32))).toBe(401)
    expect(readState()).toEqual(before)
  }
  const passDay = async (before: State) => setState({ ...before, budget: { ...before.budget, day: YESTERDAY } })

  const actions = [
    ...PHONES.flatMap((phone) => [...PUSH_TOKENS.map((pushToken) => add(phone, pushToken)), remove(phone), forge("POST", phone), forge("DELETE", phone)]),
    passDay,
  ]

  it("hold from every state that phones and strangers can reach", async () => {
    const start: State = { registrations: [], budget: { day: YESTERDAY, used: 0 } }
    const reached = new Map([[JSON.stringify(start), start]])

    // A Map also visits what is added while it is read.
    for (const before of reached.values()) {
      for (const act of actions) {
        setState(before)
        await act(before)
        const after = readState()
        expect(after.registrations.length).toBeLessThanOrEqual(LIMITS.devices)
        expect(after.budget.used).toBeLessThanOrEqual(LIMITS.writesPerDay)
        reached.set(JSON.stringify(after), after)
      }
    }

    // None, one or two of three phones, each with either push token.
    const sets = new Set(Array.from(reached.values(), ({ registrations }) => JSON.stringify(registrations)))
    expect(sets.size).toBe(1 + 3 * 2 + 3 * 2 * 2)
  })
})

describe("rules on a local D1 database", () => {
  let worker: WalletWorker

  beforeAll(async () => {
    worker = await startWalletWorker()
    await worker.publish("the first card")
  })
  afterAll(() => worker.close())

  it("holds rule 3 when registrations arrive at once, from every number of phones and writes", async () => {
    for (let stored = 0; stored <= LIMITS.devices; stored++) {
      for (let used = 0; used <= LIMITS.writesPerDay; used++) {
        const before = Array.from({ length: stored }, (_, index) => ({ device_id: `before-${index}`, push_token: PUSH_TOKENS[0] }))
        await worker.setState(before, { day: TODAY, used })

        const statuses = await Promise.all(Array.from({ length: 8 }, (_, index) => send({ ...worker.env(), REGISTRATION_LIMIT }, "POST", `arriving-${index}`)))

        const added = Math.min(LIMITS.devices - stored, LIMITS.writesPerDay - used)
        const label = `${stored} phones, ${used} writes`
        expect(statuses.filter((status) => status === 201), label).toHaveLength(added)
        expect(await worker.registrations(), label).toHaveLength(stored + added)
        expect((await worker.budget()).used, label).toBe(LIMITS.writesPerDay)
      }
    }
  })

  it("holds rule 4 for no card, the published card and each earlier card last seen", async () => {
    const [registered, stranger] = PHONES
    const listChanges = async (phone: string, seen?: string) => {
      const query = seen === undefined ? "" : `?passesUpdatedSince=${seen}`
      const response = await worker.fetch(`/wallet/v1/devices/${phone}/registrations/pass.codes.andrew.card${query}`)
      return response.status === 200 ? ((await response.json()).lastUpdated as string) : undefined
    }
    await worker.setState([{ device_id: registered, push_token: PUSH_TOKENS[0] }], { day: TODAY, used: 1 })

    const earlier: string[] = []
    for (const card of ["the first card", "the second card", "the third card"]) {
      await worker.publish(card)
      const published = (await listChanges(registered))!

      expect(published).toMatch(/^\w+$/)
      expect(earlier).not.toContain(published)
      expect(await listChanges(registered, published)).toBeUndefined()
      for (const seen of earlier) expect(await listChanges(registered, seen)).toBe(published)
      for (const seen of [undefined, published, ...earlier]) expect(await listChanges(stranger, seen)).toBeUndefined()
      earlier.push(published)
    }
  })
})
