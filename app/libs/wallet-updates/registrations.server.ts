import { readFile } from "node:fs/promises"

// The Worker's table of phones that have the Apple Wallet card, read from
// outside the Worker through Cloudflare's own API, so that the site needs no
// address that lists or removes phones.
// https://developers.cloudflare.com/api/resources/d1/subresources/database/methods/query/

type Database = { queryUrl: string; apiToken: string }

type Registration = { push_token: string; generation: string }

const readDatabase = async (wranglerConfig: string, api: string, apiToken: string): Promise<Database> => {
  const config = await readFile(wranglerConfig, "utf8")
  const read = (name: string) => {
    const value = config.match(new RegExp(`^${name} = "([\\da-f-]+)"$`, "m"))?.[1]
    if (!value) throw new Error(`${wranglerConfig} has no ${name}.`)
    return value
  }
  return { queryUrl: `${api}/client/v4/accounts/${read("account_id")}/d1/database/${read("database_id")}/query`, apiToken }
}

const query = async <Row>({ queryUrl, apiToken }: Database, sql: string, params: string[] = []): Promise<Row[]> => {
  const response = await fetch(queryUrl, {
    method: "POST",
    headers: { Authorization: `Bearer ${apiToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({ sql, params }),
  })
  const { success, result, errors } = await response.json()
  if (!success) throw new Error(`Cloudflare refused the database query: ${errors.map((error: { message: string }) => error.message).join("; ")}`)
  return result[0].results
}

const readRegistrations = (database: Database) => query<Registration>(database, "SELECT push_token, generation FROM registrations")

// By generation, so that a phone which registered again since they were read
// stays. One list as one value, because D1 binds at most 100 values to a query.
// Answers how many were there to remove.
const removeRegistrations = async (database: Database, registrations: readonly Registration[]) => {
  const removed = await query(database, "DELETE FROM registrations WHERE generation IN (SELECT value FROM json_each(?1)) RETURNING 1", [JSON.stringify(registrations.map((row) => row.generation))])
  return removed.length
}

export { readDatabase, readRegistrations, removeRegistrations }
export type { Database }
