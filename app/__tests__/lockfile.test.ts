import { readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"

// Intent: no medium-or-higher Dependabot alert on andrew-codes-site may stay
// open because yarn.lock still resolves a flagged package version.
// Vulnerable ranges are the union of the tracked alerts' published ranges, as
// [from, below) pairs: tar 325-334, 341-350 and 352-354 (below 8.0.2), cross-spawn 336,
// 351 and 357 (7.0.0 up to 7.1.1), dompurify 335 and 337 (below 3.5.0), semver
// 355 (6.x) and 356 (7.x), ws 340, 373 and 376 (8.x) and 372 and 375 (7.x),
// js-yaml 368 (3.x) and 369 (4.x), glob 360, 361 and 374 (10.4.0 up to 15.0.5),
// minimatch 359 (11.x), and ua-parser-js 358 (2.x). GitHub auto-dismissed 340
// as a development-only dependency, but ws still runs in wrangler's local
// dev server, so it is held to the same rule. A package that is absent, or
// resolved on a major no alert names, is not flagged, so removing a package or
// moving to a new major stays allowed.
const VULNERABLE: Record<string, [string, string][]> = {
  tar: [["0.0.0", "8.0.2"]],
  "cross-spawn": [["7.0.0", "7.1.1"]],
  dompurify: [["0.0.0", "3.5.0"]],
  semver: [
    ["6.0.0", "6.3.2"],
    ["7.0.0", "7.8.6"],
  ],
  ws: [
    ["7.0.0", "7.5.16"],
    ["8.0.0", "8.23.4"],
  ],
  "js-yaml": [
    ["3.0.0", "3.15.3"],
    ["4.0.0", "4.3.3"],
  ],
  glob: [["10.4.0", "15.0.5"]],
  minimatch: [["11.0.0", "11.0.25"]],
  "ua-parser-js": [["2.0.0", "2.0.11"]],
}

type Core = [number, number, number]

// SemVer precedence: build metadata (after "+") is ignored, and a prerelease
// (after the first "-" of what remains) sorts below its own release.
const split = (version: string): [Core, boolean] => {
  const [release, ...pre] = version.split("+")[0].split("-")
  const [x, y, z] = release.split(".").map(Number)
  return [[x, y, z], pre.length > 0]
}

const compare = (a: string, b: string) => {
  const [[ca, pa], [cb, pb]] = [split(a), split(b)]
  for (let i = 0; i < 3; i++) {
    if (ca[i] !== cb[i]) return ca[i] < cb[i] ? -1 : 1
  }
  return pa === pb ? 0 : pa ? -1 : 1
}

const isVulnerable = (name: string, version: string) => (VULNERABLE[name] ?? []).some(([from, below]) => compare(version, from) >= 0 && compare(version, below) < 0)

// Resolves a Yarn locator to the real package name and version, following npm
// aliases ("alias@npm:real@1.2.3") and patch locators
// ("name@patch:name@npm%3A1.2.3#...").
const locate = (locator: string): [string, string] | null => {
  const at = locator.indexOf("@", 1)
  const name = locator.slice(0, at)
  const rest = locator.slice(at + 1)
  if (rest.startsWith("patch:")) {
    return locate(decodeURIComponent(rest.slice("patch:".length).split("#")[0]))
  }
  if (!rest.startsWith("npm:")) return null
  const spec = rest.slice("npm:".length)
  const aliasAt = spec.indexOf("@", 1)
  return aliasAt > 0 ? [spec.slice(0, aliasAt), spec.slice(aliasAt + 1)] : [name, spec]
}

const vulnerableResolutions = (lock: string) => {
  const found: string[] = []
  for (const match of lock.matchAll(/^ {2}resolution: "([^"\n]+)"$/gm)) {
    const located = locate(match[1])
    if (located && isVulnerable(...located)) found.push(located.join("@"))
  }
  return found.sort()
}

describe("yarn.lock", () => {
  it("resolves no flagged version", () => {
    const lock = readFileSync(join(process.cwd(), "yarn.lock"), "utf8")
    expect(vulnerableResolutions(lock)).toEqual([])
  })

  // Resolution lines copied from main's yarn.lock before the fix.
  it("flags the pre-fix resolutions, including both semver lines", () => {
    const before = [
      "cross-spawn@npm:7.0.6",
      "dompurify@npm:3.4.16",
      "semver@npm:6.3.1",
      "semver@npm:7.5.4",
      "semver@npm:7.7.4",
      "semver@npm:7.8.6",
      "tar@npm:7.5.23",
      "fsevents@patch:fsevents@npm%3A2.3.3#optional!builtin<compat/fsevents>::version=2.3.3&hash=df0bf1",
    ]
      .map((locator) => `  resolution: "${locator}"`)
      .join("\n")
    expect(vulnerableResolutions(before)).toEqual(["cross-spawn@7.0.6", "dompurify@3.4.16", "semver@6.3.1", "semver@7.5.4", "semver@7.7.4", "tar@7.5.23"])
  })

  // Resolution lines copied from main's yarn.lock before alerts 358 to 376 were
  // fixed. minimatch 3.1.5 is on a major that alert 359 does not name.
  it("flags both ws and both js-yaml lines, glob, minimatch 11 and ua-parser-js", () => {
    const before = ["glob@npm:14.0.6", "js-yaml@npm:3.15.2", "js-yaml@npm:4.3.2", "minimatch@npm:11.0.9", "minimatch@npm:3.1.5", "ua-parser-js@npm:2.0.10", "ws@npm:7.5.14", "ws@npm:8.23.1"]
      .map((locator) => `  resolution: "${locator}"`)
      .join("\n")
    expect(vulnerableResolutions(before)).toEqual(["glob@14.0.6", "js-yaml@3.15.2", "js-yaml@4.3.2", "minimatch@11.0.9", "ua-parser-js@2.0.10", "ws@7.5.14", "ws@8.23.1"])
  })

  // 7.5.15 and 8.23.3 are the last ws releases before the fixes, and 7.5.16 and
  // 8.23.4 the first fixed ones.
  it("flags ws up to the last release before each fix and accepts the fix", () => {
    const lock = ["ws@npm:7.5.15", "ws@npm:7.5.16", "ws@npm:8.23.3", "ws@npm:8.23.4"].map((locator) => `  resolution: "${locator}"`).join("\n")
    expect(vulnerableResolutions(lock)).toEqual(["ws@7.5.15", "ws@8.23.3"])
  })

  it("handles aliases, patched locators, prereleases and safe new majors", () => {
    const lock = [
      'resolution: "old-tar@npm:tar@7.5.23"',
      'resolution: "tar@patch:tar@npm%3A7.5.23#hash"',
      'resolution: "tar@npm:8.0.2-rc.1"',
      'resolution: "tar@npm:9.0.0"',
      'resolution: "semver@npm:8.0.0"',
      'resolution: "cross-spawn@npm:6.0.5"',
      'resolution: "tar@npm:8.0.1+build-1"',
    ]
      .map((line) => `  ${line}`)
      .join("\n")
    expect(vulnerableResolutions(lock)).toEqual(["tar@7.5.23", "tar@7.5.23", "tar@8.0.1+build-1", "tar@8.0.2-rc.1"])
  })
})
