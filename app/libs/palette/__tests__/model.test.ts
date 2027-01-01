import { beforeAll, describe, expect, it } from "vitest"
import { getPostMarkdown } from "../../agent/post-markdown.server"
import { buildSearchFile } from "../../agent/search-file.server"
import { getPrerenderPaths, getSiteGraph } from "../../agent/site-graph.server"
import { groupsFor, pageKind, type Context, type Group, type PageKind } from "../model"
import type { SearchFile } from "../types"

// Intent: the palette's main pages are there at once, one search covers the
// whole site, and a command searches one kind only.

let file: SearchFile
let context: Context

beforeAll(async () => {
  file = await buildSearchFile(await getSiteGraph(), getPostMarkdown)
  context = { file, touch: false, shortcutName: "Ctrl K", siteUrl: "https://andrew.codes" }
})

const step = (scope: string, query = "") => groupsFor({ scope }, query, context)

const names = (groups: Group[]) => groups.map((group) => group.name)
const titles = (groups: Group[], name: string) => groups.find((group) => group.name === name)?.rows.map((row) => row.title)

// A page's address as the router knows it.
const pathOf = (href: string) => new URL(href, "https://andrew.codes").pathname.replace(/(.)\/$/, "$1")

describe("the palette's first step", () => {
  it("lists the five main pages first, before anything is typed", () => {
    const [menu] = step("")

    expect(menu.rows.map((row) => row.title)).toEqual(["Home", "Posts", "Recommendations", "Resume", "Connect with me"])
  })
})

describe("Connect", () => {
  it("lists profiles and ways to reach out, which its words filter", () => {
    expect(step("connect").map((group) => [group.name, group.rows.map((row) => row.title)])).toEqual([
      ["Profiles", ["LinkedIn", "GitHub"]],
      ["Reach out", ["Save my contact", "Download resume", "Read the resume", "Contact card"]],
    ])
    expect(names(step("connect", "git"))).toEqual(["Profiles"])
  })
})

// Rules: on every page no row shows twice on Menu's first screen, and the page's
// own group comes first. With words typed its kind leads, unless they start the
// name of a page or command.
describe("what a page puts first", () => {
  const own: Record<PageKind, { group: string; commands: string[] }> = {
    posts: { group: "Posts", commands: ["Search posts…", "Search by topic…"] },
    recommendations: { group: "Recommendations", commands: ["Search recommendations…"] },
    resume: { group: "Resume", commands: ["Download resume", "Search resume…"] },
  }

  const kindOf = (path: string): PageKind | undefined => (/^\/(posts|tags)(\/|$)/.test(path) ? "posts" : path === "/recommendations" ? "recommendations" : path === "/resume" ? "resume" : undefined)
  const on = (page: PageKind | undefined, query = "") => groupsFor({ scope: "" }, query, { ...context, page })

  it.each([
    ["/posts", "posts"],
    ["/posts/devtools/", "posts"],
    ["/tags/ai", "posts"],
    ["/recommendations", "recommendations"],
    ["/resume", "resume"],
    ["/resume/", "resume"],
    ["/", undefined],
    ["/connect", undefined],
    ["/privacy", undefined],
  ])("takes %s as a page of %s", (path, kind) => {
    expect(pageKind(path)).toBe(kind)
  })

  it("puts its own searches first on every built page, and lists nothing twice", async () => {
    const built = (await getPrerenderPaths(await getSiteGraph())).filter((path) => !/\.\w+$/.test(path))
    expect(built.length).toBeGreaterThan(40)

    for (const path of built) {
      const groups = on(pageKind(path))
      const listed = groups.flatMap((group) => group.rows.map((row) => row.title))
      const kind = kindOf(path)

      expect(new Set(listed).size, path).toBe(listed.length)
      expect(listed.slice(0, kind ? own[kind].commands.length : 2), path).toEqual(kind ? own[kind].commands : ["Home", "Posts"])
      expect(groups[0].name, path).toBe(kind ? own[kind].group : "Menu")
    }
  })

  // The names a visitor can start to type, listed here so that a row Menu drops is missed.
  const named = [
    "Home",
    "Posts",
    "Recommendations",
    "Resume",
    "Connect with me",
    "Privacy",
    "Contact card",
    "Search posts…",
    "Search by topic…",
    "Search recommendations…",
    "Search resume…",
    "Download resume",
    "Help…",
  ].map((name) => name.toLowerCase())
  const startsAName = (words: string) => named.some((name) => name.startsWith(words))

  // Words that the page's own kind is sure to hold.
  const ownWords: Record<PageKind, () => string[]> = {
    posts: () => [...file.posts.flatMap((post) => post.tags), ...file.posts.flatMap((post) => post.topics.map((slug) => file.topics.find((topic) => topic.slug === slug)!.label))],
    recommendations: () => file.recommendations.flatMap((person) => [person.name, person.company]),
    // The technologies are words that posts and topics hold too, often in a better field, so only the page's kind can put the resume first.
    resume: () => file.resume.flatMap((entry) => [entry.title, ...entry.keywords.split(", ")]).filter(Boolean),
  }

  it.each(["posts", "recommendations", "resume"] as const)("leads typed results with %s, unless the words start a page or command", (kind) => {
    for (const query of new Set(named.flatMap((name) => Array.from(name, (_, index) => name.slice(0, index + 1).trim())))) {
      const [first] = on(kind, query)

      expect(["Pages", "Commands"], query).toContain(first.name)
      expect(first.rows[0].title.toLowerCase().startsWith(query), query).toBe(true)
    }

    const queries = new Set(ownWords[kind]().map((words) => words.toLowerCase().split(/\s+/).join(" ")))
    expect(queries.size).toBeGreaterThan(10)
    for (const query of queries) {
      if (!startsAName(query)) expect(on(kind, query)[0]?.name, query).toBe(own[kind].group)
    }
  })
})

describe("searching the whole site", () => {
  it.each([
    ["CodeKata", "Posts", "Software Craftsmanship"],
    ["spotlight", "Recommendations", "Walker Smith"],
    ["Rovo", "Resume", "Principal Software Engineer, Atlassian"],
    ["Wallet", "Pages", "Privacy"],
    ["contact card", "Pages", "Contact card"],
    ["Atlanta", "Resume", "Principal Software Engineer, Atlassian"],
    ["November", "Resume", "Principal Software Engineer, Atlassian"],
    ["Columbus GA", "Resume", "Columbus State University"],
    ["ansible", "Topics", "Ansible"],
    ["linkedin", "Pages", "Connect with me"],
    ["github", "Pages", "Connect with me"],
    ["contact", "Pages", "Connect with me"],
    ["vcard", "Pages", "Connect with me"],
  ])("finds %s among %s", (query, group, title) => {
    expect(titles(step("", query), group)).toContain(title)
  })

  it("finds nothing for a word the site does not have", () => {
    expect(step("", "xylophone")).toEqual([])
  })
})

describe("the resume page", () => {
  it("is where Resume in Menu and a result of Search resume lead, in the same tab", () => {
    const [menuRow] = step("")[0].rows.filter((row) => row.title === "Resume")
    const results = step("resume")[0].rows

    expect(menuRow).toMatchObject({ href: "/resume" })
    expect(results.map((row) => row.href)).toEqual(file.resume.map((entry) => `/resume#${entry.id}`))
    for (const row of [menuRow, ...results]) expect([row.newTab, row.document], row.title).toEqual([undefined, undefined])
  })
})

// Intent: a result's address opens a recommendation's whole text, and the link
// that is copied to share stays the plain one the site already publishes.
describe("a recommendation's actions", () => {
  it("opens the whole text, and copies the plain link", () => {
    const [actions] = step("recommendation:walker-smith")

    expect(actions.rows.map((row) => row.href ?? row.copy)).toEqual(["/recommendations?open=walker-smith#walker-smith", "https://andrew.codes/recommendations#walker-smith"])
  })
})

describe("searching one kind", () => {
  it.each([
    ["posts", "Posts"],
    ["topics", "Topics"],
    ["recommendations", "Recommendations"],
    ["resume", "Resume"],
  ])("gives only %s", (scope, group) => {
    // "a" starts a word in posts, topics, people and jobs alike.
    expect(names(step(scope, "a"))).toEqual([group])
  })
})

// Rule: every built page can be reached from the menu or its search. Every page
// the build prerenders is checked against every step the palette can go into.
describe("reaching every page", () => {
  const walk = () => {
    const found = new Set<string>()
    const scopes = [""]
    for (let index = 0; index < scopes.length; index++) {
      for (const row of step(scopes[index]).flatMap((group) => group.rows)) {
        if (row.href && !row.document) found.add(pathOf(row.href))
        if (row.scope && !scopes.includes(row.scope)) scopes.push(row.scope)
      }
    }
    return found
  }

  it("lists or finds each prerendered page", async () => {
    // Addresses with a file extension are documents for programs, not pages.
    const built = (await getPrerenderPaths(await getSiteGraph())).map(pathOf).filter((path) => !/\.\w+$/.test(path))
    const listed = walk()

    expect(built.length).toBeGreaterThan(40)
    // Privacy alone is left out of the lists. Its name finds it.
    expect(built.filter((path) => !listed.has(path))).toEqual(["/privacy"])
    expect(step("", "Privacy").flatMap((group) => group.rows.map((row) => row.href))).toContain("/privacy")
  })
})
