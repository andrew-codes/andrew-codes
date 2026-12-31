import { beforeAll, describe, expect, it } from "vitest"
import { getPostMarkdown } from "../../agent/post-markdown.server"
import { buildSearchFile } from "../../agent/search-file.server"
import { getPrerenderPaths, getSiteGraph } from "../../agent/site-graph.server"
import { groupsFor, type Context, type Group } from "../model"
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
    ["linkedin", "Commands", "Contact and profiles…"],
  ])("finds %s among %s", (query, group, title) => {
    expect(titles(step("", query), group)).toContain(title)
  })

  it("finds nothing for a word the site does not have", () => {
    expect(step("", "xylophone")).toEqual([])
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
