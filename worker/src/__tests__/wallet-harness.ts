import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { vi } from "vitest"
import { createTestHarness, unstable_readConfig, unstable_splitSqlQuery } from "wrangler"
import { walletCard } from "../../../app/data/wallet-card"
import type { WalletEnv } from "../wallet"

// Runs the Worker in Cloudflare's own runtime with a real local D1 database,
// rate limiter and static assets, all from wrangler.toml. Only the assets
// folder is swapped, for one holding nothing but the card file, so that these
// tests need no build of the site.

const root = resolve(__dirname, "../../..")

// Publishing a card starts the local server again, which takes seconds on a busy
// machine. A test cut off while it starts also fails every test after it.
vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

type Registration = { device_id: string; push_token: string }
type Totals = { phones: number; day: string; written: number }

// The statements of the migration, for a database of a test's own.
const readMigration = async () => unstable_splitSqlQuery(await readFile(join(root, "worker/migrations/0001_wallet_registrations.sql"), "utf8"))

const startWalletWorker = async () => {
  const assets = await mkdtemp(join(tmpdir(), "wallet-assets-"))
  const { name, compatibility_date, compatibility_flags, d1_databases, ratelimits } = unstable_readConfig({ config: join(root, "wrangler.toml") })
  const options = () => ({
    workers: [{ config: { name, main: join(root, "worker/src/index.ts"), compatibility_date, compatibility_flags, d1_databases, ratelimits, assets: { directory: assets, binding: "ASSETS" } } }],
  })

  const server = createTestHarness(options())
  const { url } = await server.listen()
  const readEnv = async (): Promise<WalletEnv> => {
    const env = await server.getWorker<WalletEnv>().getEnv()
    const { WALLET_DB } = env
    // The local server forgets a statement once Node has collected it here, even
    // one still on its way in a batch. Naming them after the answer keeps them.
    const batch = async <Row>(statements: ReturnType<typeof WALLET_DB.prepare>[]) => (await WALLET_DB.batch<Row>(statements)).slice(0, statements.length)
    return { ...env, WALLET_DB: { prepare: (sql) => WALLET_DB.prepare(sql), batch } }
  }
  let env = await readEnv()
  const run = async <Row>(sql: string, ...values: unknown[]) => {
    const { results } = await env.WALLET_DB.prepare(sql)
      .bind(...values)
      .run<Row>()
    return results
  }
  for (const statement of await readMigration()) await run(statement)

  return {
    // Reached through the running Worker, as a phone reaches it.
    fetch: (path: string, init?: RequestInit) => server.fetch(path, init as never) as unknown as Promise<Response>,
    url: () => url.href,
    // For calling the handler itself with other limits or another address.
    env: () => env,
    run,
    registrations: () => run<Registration>("SELECT device_id, push_token FROM registrations ORDER BY device_id"),
    totals: async () => (await run<Totals>("SELECT phones, day, written FROM registration_totals"))[0],
    // The number of phones follows from the rows themselves.
    setState: async (registrations: readonly Registration[], { day, written }: Omit<Totals, "phones">) => {
      await env.WALLET_DB.batch([
        env.WALLET_DB.prepare("DELETE FROM registrations").bind(),
        ...registrations.map((row) => env.WALLET_DB.prepare("INSERT INTO registrations VALUES (?1, ?2, hex(randomblob(16)))").bind(row.device_id, row.push_token)),
        env.WALLET_DB.prepare("UPDATE registration_totals SET day = ?1, written = ?2").bind(day, written),
      ])
    },
    // Deploys a card file, or takes it down.
    publish: async (card: string | undefined) => {
      const file = join(assets, walletCard.path)
      await (card === undefined ? rm(file, { force: true }) : writeFile(file, card))
      await server.update(options())
      env = await readEnv()
    },
    close: async () => {
      await server.close()
      await rm(assets, { recursive: true })
    },
  }
}

type WalletWorker = Awaited<ReturnType<typeof startWalletWorker>>

export { readMigration, startWalletWorker }
export type { Registration, Totals, WalletWorker }
