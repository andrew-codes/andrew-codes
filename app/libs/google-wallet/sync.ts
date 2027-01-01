// Brings one class or object at Google to what this site publishes: created
// when it is missing, otherwise patched with only the fields that differ, and
// left alone when none do. The id never changes, so saved copies follow.
// https://developers.google.com/wallet/generic/use-cases/updates

type Resource = { id: string; [field: string]: unknown }
type Synced = { outcome: "created" | "unchanged" } | { outcome: "patched"; fields: string[] }

const API = "https://walletobjects.googleapis.com/walletobjects/v1"

// Google adds fields of its own, such as "kind", to what it gives back. Only
// what this site sets is compared; a list must be as long as this site's.
const holds = (live: unknown, wanted: unknown): boolean => {
  if (Array.isArray(wanted)) return Array.isArray(live) && live.length === wanted.length && wanted.every((item, at) => holds(live[at], item))
  if (wanted !== null && typeof wanted === "object") {
    return live !== null && typeof live === "object" && Object.entries(wanted).every(([field, value]) => holds((live as Record<string, unknown>)[field], value))
  }
  return live === wanted
}

const syncResource = async (kind: "genericClass" | "genericObject", wanted: Resource, token: string, request: typeof fetch = fetch): Promise<Synced> => {
  const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }
  const address = `${API}/${kind}/${encodeURIComponent(wanted.id)}`
  const call = async (url: string, method: string, body?: object) => {
    const response = await request(url, { method, headers, ...(body && { body: JSON.stringify(body) }) })
    // Only "not there yet" is an answer to go on from.
    if (!response.ok && !(method === "GET" && response.status === 404)) throw new Error(`${method} ${kind} answered ${response.status}: ${await response.text()}`)
    return response
  }

  const found = await call(address, "GET")
  if (found.status === 404) {
    await call(`${API}/${kind}`, "POST", wanted)
    return { outcome: "created" }
  }
  const live = (await found.json()) as Record<string, unknown>
  const changed = Object.entries(wanted).filter(([field, value]) => !holds(live[field], value))
  if (changed.length === 0) return { outcome: "unchanged" }
  await call(address, "PATCH", Object.fromEntries(changed))
  return { outcome: "patched", fields: changed.map(([field]) => field) }
}

export { syncResource }
export type { Synced }
