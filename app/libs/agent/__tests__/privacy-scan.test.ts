import { postAddress, sharePlaces } from "../../share"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { afterEach, describe, expect, it } from "vitest"
import { discoverArtifacts, formatViolations, scanBuildDir, scanText } from "../privacy-scan"

const dirs: string[] = []
const buildDir = (files: Record<string, string>) => {
  const dir = mkdtempSync(join(tmpdir(), "privacy-scan-"))
  dirs.push(dir)
  for (const [name, content] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, name)), { recursive: true })
    writeFileSync(join(dir, name), content)
  }
  return dir
}
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

describe("scanText", () => {
  const shareLink = (slug: string) => sharePlaces.find((place) => place.id === "email")!.address({ title: `Tom & Jerry's "quoted" post`, url: postAddress(slug) }).replace(/&/g, "&amp;")

  it("passes a post's own Share by email link, which names no one", () => {
    expect(scanText("posts/a-post/index.html", `<a href="${shareLink("a-post")}">Email</a>`)).toEqual([])
  })

  it.each([
    ["another post's page", "posts/b-post/index.html", `<a href="${shareLink("a-post")}">`],
    ["a text file", "llms.txt", `<a href="${shareLink("a-post")}">`],
    ["text outside an href", "posts/a-post/index.html", `write to ${shareLink("a-post")}`],
    ["an href outside a link", "posts/a-post/index.html", `write to href="${shareLink("a-post")}"`],
    ["an href that goes on", "posts/a-post/index.html", `<a href="${shareLink("a-post")}&amp;bcc=someone">`],
    ["a recipient", "posts/a-post/index.html", `<a href="${shareLink("a-post").replace("mailto:?", "mailto:?to=someone&amp;")}">`],
  ])("catches that link in %s", (_, file, text) => {
    expect(scanText(file, text).map((violation) => violation.kind)).toEqual(["mailto/tel link"])
  })

  it.each([
    ["email", "someone@example.com"],
    ["phone", "555 555 0142"],
  ])("still reads that link's subject for a planted %s", (kind, planted) => {
    const text = `<a href="mailto:?subject=${planted}&amp;body=${shareLink("a-post").split("body=")[1]}">Email</a>`
    expect(scanText("posts/a-post/index.html", text).map((violation) => violation.kind)).toEqual([kind])
  })

  it.each([
    ["email", "reach me at someone@example.com"],
    ["mailto/tel link", `<a href="mailto:someone@example.com">`],
    ["mailto/tel link", `<a href="tel:+15555550142">`],
    ["phone", "call 555 555 0142"],
    ["phone", "call (555) 555-0142"],
    ["phone", "call +1 555.555.0142"],
    ["phone", "call +44 20 7946 0958"],
    ["street address", "12 Peachtree Street"],
    ["zip code", "Atlanta, GA 30303"],
  ])("catches a planted %s", (kind, text) => {
    expect(scanText("planted.html", text).map((v) => v.kind)).toContain(kind)
  })

  it.each([
    ["social links", `<a href="https://www.linkedin.com/in/andrewcodes">in</a> https://github.com/andrew-codes`],
    ["domain names in text", "Visit andrew.codes or docs.github.com/en"],
    ["version numbers", "react 19.2.0, node v22.11.0, yarn 4.5.1"],
    ["ISO dates and timestamps", "2026-08-12 2026-08-12T10:00:00.000Z"],
    ["epoch millis", "1776816000000"],
    ["svg path data", `<path d="M11 107 203 4.5 3.25"/>`],
    ["city only location", "Atlanta, GA"],
    ["cache-control", "max-age=31536000"],
  ])("does not flag %s", (_, text) => {
    expect(scanText("ok.html", text)).toEqual([])
  })
})

describe("allowlist", () => {
  it("allows the vendored font contact in fonts/OFL.txt", () => {
    expect(scanText("fonts/OFL.txt", "Contact team@latofonts.com")).toEqual([])
  })

  it("still reports a planted email that follows the allowed one in the same file", () => {
    const found = scanText("fonts/OFL.txt", "team@latofonts.com and then owner@example.com")
    expect(found.map((v) => v.match)).toEqual(["owner@example.com"])
  })

  it("does not allow the font contact in other files", () => {
    expect(scanText("index.html", "team@latofonts.com").map((v) => v.kind)).toEqual(["email"])
  })

  it("reports every match of a kind, not just the first", () => {
    expect(scanText("a.txt", "a@example.com b@example.org").map((v) => v.match)).toEqual(["a@example.com", "b@example.org"])
  })
})

// Intent: the scan reads the contact file and allows the one published address
// in that one file.
describe("contact file", () => {
  const published = "EMAIL;TYPE=INTERNET;TYPE=WORK:jas@andrew.codes\r\n"

  it("is scanned, and passes with the published address", () => {
    const { scanned, violations } = scanBuildDir(buildDir({ "andrew-smith.vcf": published }))

    expect(scanned).toHaveLength(1)
    expect(violations).toEqual([])
  })

  it("reports any other address in it", () => {
    expect(scanText("andrew-smith.vcf", `${published}EMAIL:someone@example.com`).map((v) => v.match)).toEqual(["someone@example.com"])
  })

  it.each(["index.html", "connect.data", "other.vcf"])("reports the published address in %s", (file) => {
    expect(scanText(file, "write to jas@andrew.codes").map((v) => v.match)).toEqual(["jas@andrew.codes"])
  })

  it.each([
    "EMAIL;X-ALT=other@example.com:jas@andrew.codes",
    `EMAIL;X-ALT="other@example.com";TYPE=WORK:jas@andrew.codes`,
    "item1.EMAIL;X-ALT=other@exa\r\n mple.com:jas@andrew.codes",
  ])("reports another address in an email property's parameters: %s", (line) => {
    expect(scanText("andrew-smith.vcf", `${line}\r\n`).map((v) => v.match)).toEqual([expect.stringContaining("other@example.com")])
  })

  // Rule: wherever vCard folding breaks a line, the scan reads the address
  // whole. Every break point of both lines is tried.
  it("reads an address the same wherever folding splits its line", () => {
    const foldAt = (line: string, at: number) => `${line.slice(0, at)}\r\n ${line.slice(at)}\r\n`
    const planted = "EMAIL;TYPE=INTERNET:someone@example.com"

    for (let at = 1; at < published.trimEnd().length; at++) {
      expect(scanText("andrew-smith.vcf", foldAt(published.trimEnd(), at)), `published, split at ${at}`).toEqual([])
    }
    for (let at = 1; at < planted.length; at++) {
      expect(scanText("andrew-smith.vcf", foldAt(planted, at)).map((v) => v.match), `planted, split at ${at}`).toEqual(["someone@example.com"])
    }
  })

  it.each([
    ["andrew-smith.vcf", `EMAIL:"john doe"@example.com`, `"john doe"@example.com`],
    ["andrew-smith.vcf", "item4.email;type=home:someone@localhost", "someone@localhost"],
    ["OTHER.VCF", "EMAIL:some\r\n one@example.com", "someone@example.com"],
  ])("reports the whole value of an email property in %s: %s", (file, line, value) => {
    expect(scanText(file, `${line}\r\n`).map((v) => v.match)).toEqual([value])
  })

  it("does not read the photo's base64 as a phone number", () => {
    expect(scanText("andrew-smith.vcf", "PHOTO;ENCODING=b;TYPE=JPEG:9j/4AAQ/+12345\r\n /9k=\r\nEND:VCARD")).toEqual([])
  })
})

// Intent: the address is in the contact file only, so a browser script that
// carried it would fail the build too.
describe("browser scripts", () => {
  it("fail the scan when one carries the published address", () => {
    const dir = buildDir({ "assets/connect-a1b2.js": `const e="jas@andrew.codes";export{e}` })

    expect(formatViolations(scanBuildDir(dir).violations)).toEqual([`assets/connect-a1b2.js: email "jas@andrew.codes"`])
  })

  it("pass with minified text that only looks like a phone link, and a link to the resume PDF", () => {
    const dir = buildDir({ "assets/a.js": `var a={tel:1},b="+1 555 555 0142",c="/Resume.pdf"` })

    expect(scanBuildDir(dir).violations).toEqual([])
  })
})

describe("scanBuildDir", () => {
  it("discovers text artifacts by extension, including ones added later", () => {
    const dir = buildDir({ "a.html": "", "agent/x.json": "{}", "llms.txt": "", "later/new.md": "", "img.png": "", "assets/app.js": "", "css/a.css": "", "r.pdf": "" })
    expect(discoverArtifacts(dir).map((p) => p.slice(dir.length + 1))).toEqual(["a.html", "agent/x.json", "assets/app.js", "later/new.md", "llms.txt"])
  })

  it("fails on a planted violation in any discovered artifact", () => {
    const dir = buildDir({ "ok.html": "hello", "agent/planted.json": `{"email":"someone@example.com"}`, "sub/page.md": "call 555 555 0142" })
    expect(formatViolations(scanBuildDir(dir).violations)).toEqual([
      `agent/planted.json: email "someone@example.com"`,
      "sub/page.md: phone \"555 555 0142\"",
    ])
  })

  it("fails when a machine-facing output links the resume PDF", () => {
    const dir = buildDir({ "agent/resume.json": `{"url":"/James%20Andrew%20Smith%20-%20Resume.pdf"}`, "page/index.html": `<a href="/James%20Andrew%20Smith%20-%20Resume.pdf">PDF</a>` })
    expect(scanBuildDir(dir).violations.map((v) => v.file)).toEqual(["agent/resume.json"])
  })

  it("fails when a JSON-LD block in a page references the resume PDF", () => {
    const dir = buildDir({ "index.html": `<script type="application/ld+json">{"url":"https://andrew.codes/Resume.pdf"}</script>` })
    expect(scanBuildDir(dir).violations.map((v) => v.kind)).toEqual(["resume PDF reference"])
  })

  it("allows an ordinary page link to the resume PDF", () => {
    const dir = buildDir({ "index.html": `<script type="application/ld+json">{"name":"x"}</script><a href="/Resume.pdf">Download Resume</a>` })
    expect(scanBuildDir(dir).violations).toEqual([])
  })

  it("passes a clean build", () => {
    const dir = buildDir({ "index.html": `<a href="https://github.com/andrew-codes">gh</a>`, "sitemap.xml": "<lastmod>2026-08-12</lastmod>" })
    expect(scanBuildDir(dir).violations).toEqual([])
  })
})
