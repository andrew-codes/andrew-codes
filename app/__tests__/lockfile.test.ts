import { readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"

// Intent: no medium-or-higher Dependabot alert on andrew-codes-site may stay
// open because yarn.lock still resolves a flagged package version.
// Vulnerable ranges are the union of the tracked alerts' published ranges, as
// [from, below) pairs: tar 325-334, 341-350 and 352-354 (below 8.0.2), cross-spawn 336,
// 351 and 357 (7.0.0 up to 7.1.1), dompurify 335 and 337 (below 3.5.0), semver
// 355 (6.x) and 356 (7.x), and ws 340 (8.0.0 up to 8.23.0). GitHub auto-dismissed
// 340 as a development-only dependency, but ws still runs in wrangler's local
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
  ws: [["8.0.0", "8.23.0"]],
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
  it("resolves no flagged version of tar, cross-spawn, semver, dompurify or ws", () => {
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

  // Resolution lines copied from main's yarn.lock before wrangler 4.176.2:
  // miniflare pinned ws 8.21.0, and chrome-remote-interface's ws 7.x is
  // outside alert 340's range.
  it("flags wrangler 4.165.0's ws and leaves ws 7.x alone", () => {
    const before = ['  resolution: "ws@npm:8.21.0"', '  resolution: "ws@npm:7.5.14"'].join("\n")
    expect(vulnerableResolutions(before)).toEqual(["ws@8.21.0"])
  })

  // 8.22.2 is the last ws release before the fix; 8.23.0 is the first fixed one.
  it("flags ws up to the last release before 8.23.0 and accepts 8.23.0", () => {
    const lock = ['  resolution: "ws@npm:8.22.2"', '  resolution: "ws@npm:8.23.0"'].join("\n")
    expect(vulnerableResolutions(lock)).toEqual(["ws@8.22.2"])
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
