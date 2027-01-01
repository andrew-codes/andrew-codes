// Brings one class or object at Google to what this site publishes: created
// when it is missing, otherwise patched with only the fields that differ, and
// left alone when none do. The id never changes, so saved copies follow.
// https://developers.google.com/wallet/generic/use-cases/updates

type Kind = "genericClass" | "genericObject"
type Resource = { id: string; [field: string]: unknown }
type Synced = { outcome: "created" | "unchanged" } | { outcome: "patched"; fields: string[] }

const API = "https://walletobjects.googleapis.com/walletobjects/v1"

// Google takes GENERIC_OTHER and gives back genericOther, its older spelling of
// the same value. Only the fields that hold such a value are read that loosely.
const ENUMS = ["multipleDevicesAndHoldersAllowedStatus", "genericType", "state", "type"]

const same = (field: string, live: unknown, wanted: unknown) => {
  if (!ENUMS.includes(field) || typeof live !== "string" || typeof wanted !== "string") return live === wanted
  const spelling = (value: string) => value.replaceAll("_", "").toLowerCase()
  return spelling(live) === spelling(wanted)
}

// Google adds fields of its own, such as "kind", to what it gives back. Only
// what this site sets is compared; a list must be as long as this site's.
const holds = (live: unknown, wanted: unknown, field: string): boolean => {
  if (Array.isArray(wanted)) return Array.isArray(live) && live.length === wanted.length && wanted.every((item, at) => holds(live[at], item, field))
  if (wanted !== null && typeof wanted === "object") {
    return live !== null && typeof live === "object" && Object.entries(wanted).every(([inner, value]) => holds((live as Record<string, unknown>)[inner], value, inner))
  }
  return same(field, live, wanted)
}

const client = (kind: Kind, id: string, token: string, request: typeof fetch) => {
  const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }
  const address = `${API}/${kind}/${encodeURIComponent(id)}`
  const call = async (url: string, method: string, body?: object) => {
    const response = await request(url, { method, headers, ...(body && { body: JSON.stringify(body) }) })
    // Only "not there yet" is an answer to go on from.
    if (!response.ok && !(method === "GET" && response.status === 404)) throw new Error(`${method} ${kind} answered ${response.status}: ${await response.text()}`)
    return response
  }
  // Nothing when Google has no such resource.
  const read = async () => {
    const found = await call(address, "GET")
    return found.status === 404 ? undefined : ((await found.json()) as Record<string, unknown>)
  }
  return { read, create: (body: object) => call(`${API}/${kind}`, "POST", body), patch: (body: object) => call(address, "PATCH", body) }
}

const readResource = (kind: Kind, id: string, token: string, request: typeof fetch = fetch) => client(kind, id, token, request).read()

const syncResource = async (kind: Kind, wanted: Resource, token: string, request: typeof fetch = fetch): Promise<Synced> => {
  const { read, create, patch } = client(kind, wanted.id, token, request)
  const live = await read()
  if (!live) {
    await create(wanted)
    return { outcome: "created" }
  }
  const changed = Object.entries(wanted).filter(([field, value]) => !holds(live[field], value, field))
  if (changed.length === 0) return { outcome: "unchanged" }
  await patch(Object.fromEntries(changed))
  return { outcome: "patched", fields: changed.map(([field]) => field) }
}

// Puts other words in one labelled field of an object that is already there, and
// writes nothing else: no other field, no class, and it creates nothing.
const setObjectText = async (id: string, moduleId: string, body: string, token: string, request: typeof fetch = fetch): Promise<Synced> => {
  const { read, patch } = client("genericObject", id, token, request)
  const modules = (await read())?.textModulesData as { id: string; body: string }[] | undefined
  const target = modules?.find((module) => module.id === moduleId)
  if (!modules || !target) throw new Error(`Google has no object with the field "${moduleId}". Run without --updated first.`)
  if (target.body === body) return { outcome: "unchanged" }
  await patch({ textModulesData: modules.map((module) => (module === target ? { ...module, body } : module)) })
  return { outcome: "patched", fields: ["textModulesData"] }
}

// Fields Google sets itself. None of them draws anything on a pass.
const GOOGLE_OWN = ["kind", "version", "classReference", "hasUsers", "reviewStatus"]

const isEmpty = (value: unknown) => value === false || value === "" || (typeof value === "object" && value !== null && Object.keys(value).length === 0)

// Where what Google gave back reads otherwise than what this site set, or holds
// something the site never set, at any depth: another language's words or a
// barcode's caption would be shown too.
const strays = (live: unknown, wanted: unknown, path: string): string[] => {
  if (Array.isArray(wanted)) {
    return Array.isArray(live) && live.length === wanted.length ? wanted.flatMap((item, at) => strays(live[at], item, `${path}[${at}]`)) : [path]
  }
  if (wanted === null || typeof wanted !== "object") return same(path.slice(path.lastIndexOf(".") + 1), live, wanted) ? [] : [path]
  if (live === null || typeof live !== "object") return [path]
  const [given, set] = [live as Record<string, unknown>, wanted as Record<string, unknown>]
  return Object.keys({ ...set, ...given }).flatMap((field) => {
    const at = path ? `${path}.${field}` : field
    if (field in set) return strays(given[field], set[field], at)
    // Google writes "kind" wherever it likes. It draws nothing.
    return field === "kind" || isEmpty(given[field]) ? [] : [at]
  })
}

const differences = (live: Record<string, unknown> | undefined, wanted: Resource) => {
  if (!live) return [`${wanted.id} is not there`]
  return strays(Object.fromEntries(Object.entries(live).filter(([field]) => !GOOGLE_OWN.includes(field))), wanted, "")
}

export { differences, readResource, setObjectText, syncResource }
export type { Synced }
