import { readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"

// Intent: no medium-or-higher Dependabot alert on andrew-codes-site may stay
// open because yarn.lock still resolves a flagged package version.
// Each floor is the first patched version GitHub lists for the open alerts
// (tar 325-354, cross-spawn 336/351/357, semver 355/356, dompurify 335/337),
// keyed by major line because semver 6.x and 7.x are patched separately.
const PATCHED_FLOORS: Record<string, Record<number, string>> = {
  tar: { 8: "8.0.2" },
  "cross-spawn": { 7: "7.1.1" },
  semver: { 6: "6.3.2", 7: "7.8.6" },
  dompurify: { 3: "3.5.0" },
}

const parse = (version: string) => version.split(".").map(Number)

const isBelow = (version: string, floor: string) => {
  const [a, b] = [parse(version), parse(floor)]
  for (let i = 0; i < 3; i++) {
    if (a[i] !== b[i]) return a[i] < b[i]
  }
  return false
}

// Reads each entry's `resolution: "name@npm:version"` line, which names the
// installed package exactly, instead of the entry header, which lists ranges
// and sometimes several descriptors.
const resolvedVersions = (lock: string) => {
  const resolved: Record<string, Set<string>> = {}
  for (const match of lock.matchAll(
    /^ {2}resolution: "(@?[^@"\n]+)@npm:([^"\n]+)"$/gm,
  )) {
    ;(resolved[match[1]] ??= new Set()).add(match[2])
  }
  return resolved
}

describe("yarn.lock", () => {
  const resolved = resolvedVersions(
    readFileSync(join(process.cwd(), "yarn.lock"), "utf8"),
  )

  it.each(Object.entries(PATCHED_FLOORS))(
    "resolves only patched versions of %s",
    (name, floors) => {
      const versions = [...(resolved[name] ?? [])]
      expect(versions.length).toBeGreaterThan(0)
      for (const version of versions) {
        const floor = floors[parse(version)[0]]
        expect(
          floor,
          `${name}@${version} is on a major line with no patched release`,
        ).toBeDefined()
        expect(
          isBelow(version, floor),
          `${name}@${version} is below patched ${floor}`,
        ).toBe(false)
      }
    },
  )
})
