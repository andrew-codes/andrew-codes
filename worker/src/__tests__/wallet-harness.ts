import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { createTestHarness, unstable_readConfig, unstable_splitSqlQuery } from "wrangler"
import { walletCard } from "../../../app/data/wallet-card"
import type { WalletEnv } from "../wallet"

// Runs the Worker in Cloudflare's own runtime with a real local D1 database,
// rate limiter and static assets, all from wrangler.toml. Only the assets
// folder is swapped, for one holding nothing but the card file, so that these
// tests need no build of the site.

const root = resolve(__dirname, "../../..")

type Registration = { device_id: string; push_token: string }
type Totals = { phones: number; day: string; written: number }

const migrations = join(root, "worker/migrations")

// The statements of the migrations, in order, for a database of a test's own.
const readMigrations = async () => {
  const files = (await readdir(migrations)).sort()
  return (await Promise.all(files.map(async (file) => unstable_splitSqlQuery(await readFile(join(migrations, file), "utf8"))))).flat()
}

// The local server hands over a copy of each answer, and its body is thrown away
// once Node has collected the original, even with the copy still unread. Reading
// it at once leaves no time for that.
const readAtOnce = async (answer: Response) => new Response(answer.body && (await answer.arrayBuffer()), answer)

// "apple" names a module that answers in place of the certificate binding. It is
// a second entrypoint of the one Worker, because the local server starts again
// for each Worker whenever a card is published.
const startWalletWorker = async ({ apple }: { apple?: string } = {}) => {
  const assets = await mkdtemp(join(tmpdir(), "wallet-assets-"))
  const source = join(root, "worker/src/index.ts")
  const main = apple ? `${apple}.main.mjs` : source
  if (apple) await writeFile(main, `export { default } from ${JSON.stringify(source)}\nexport { default as apple } from ${JSON.stringify(apple)}\n`)
  const { name, compatibility_date, compatibility_flags, d1_databases, ratelimits } = unstable_readConfig({ config: join(root, "wrangler.toml") })
  const options = () => ({
    workers: [
      {
        config: {
          name,
          main,
          compatibility_date,
          compatibility_flags,
          d1_databases,
          ratelimits,
          assets: { directory: assets, binding: "ASSETS" },
          ...(apple && { services: [{ binding: "WALLET_SIGNAL", service: name!, entrypoint: "apple" }] }),
        },
      },
    ],
  })

  const server = createTestHarness(options())
  const { url } = await server.listen()
  const readEnv = async (): Promise<WalletEnv> => {
    const env = await server.getWorker<WalletEnv>().getEnv()
    const { ASSETS, WALLET_DB } = env
    // The local server forgets a statement once Node has collected it here, even
    // one still on its way in a batch. Naming them after the answer keeps them.
    const batch = async <Row>(statements: ReturnType<typeof WALLET_DB.prepare>[]) => (await WALLET_DB.batch<Row>(statements)).slice(0, statements.length)
    return { ...env, ASSETS: { fetch: async (request) => readAtOnce(await ASSETS.fetch(request)) }, WALLET_DB: { prepare: (sql) => WALLET_DB.prepare(sql), batch } }
  }
  let env = await readEnv()
  const run = async <Row>(sql: string, ...values: unknown[]) => {
    const { results } = await env.WALLET_DB.prepare(sql)
      .bind(...values)
      .run<Row>()
    return results
  }
  for (const statement of await readMigrations()) await run(statement)

  return {
    // Reached through the running Worker, as a phone reaches it.
    fetch: async (path: string, init?: RequestInit) => readAtOnce((await server.fetch(path, init as never)) as unknown as Response),
    url: () => url.href,
    // For calling the handler itself with other limits or another address.
    env: () => env,
    // Runs the schedule's handler, as Cloudflare does.
    scheduled: () => server.getWorker().scheduled({ cron: "*/5 * * * *", scheduledTime: new Date() }),
    run,
    registrations: () => run<Registration>("SELECT device_id, push_token FROM registrations ORDER BY device_id"),
    totals: async () => (await run<Totals>("SELECT phones, day, written FROM registration_totals"))[0],
    // The number of phones follows from the rows themselves.
    setState: async (registrations: readonly Registration[], { day, written }: Omit<Totals, "phones">) => {
      await env.WALLET_DB.batch([
        env.WALLET_DB.prepare("DELETE FROM registrations").bind(),
        env.WALLET_DB.prepare("INSERT INTO registrations (device_id, push_token, generation) SELECT value ->> 'device_id', value ->> 'push_token', hex(randomblob(16)) FROM json_each(?1)").bind(
          JSON.stringify(registrations),
        ),
        env.WALLET_DB.prepare("UPDATE registration_totals SET day = ?1, written = ?2").bind(day, written),
      ])
    },
    // Deploys a card file, or takes it down.
    publish: async (card: string | Uint8Array | undefined) => {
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

export { readMigrations, startWalletWorker }
export type { Registration, Totals, WalletWorker }
