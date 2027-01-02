import { beforeAll, describe, expect, it } from "vitest"
import { getPostMarkdown } from "../../agent/post-markdown.server"
import { buildSearchFile } from "../../agent/search-file.server"
import { getPrerenderPaths, getSiteGraph } from "../../agent/site-graph.server"
import { connectCard, groupsFor, pageKind, type Context, type Group, type PageKind } from "../model"
import type { SearchFile } from "../types"
import { resume } from "../../../data/resume"
import { buildResumeView } from "../../resume-view"
import { postAddress, sharePlaces } from "../../share"

// Intent: the palette's main pages are there at once, one search covers the
// whole site, and a command searches one kind only.

let file: SearchFile
let context: Context

beforeAll(async () => {
  file = await buildSearchFile(await getSiteGraph(), getPostMarkdown)
  context = { file, touch: false, shortcutName: "Ctrl K" }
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
  const listing = (groups: Group[]) => groups.map((group) => [group.name, group.rows.map((row) => row.title)])

  it("lists the resume first, then profiles and contact details, which its words filter", () => {
    expect(listing(step("connect"))).toEqual([
      ["Resume", ["Read my resume", "Download resume"]],
      ["Profiles", ["LinkedIn", "GitHub"]],
      ["Contact details", ["Save my contact", "Contact card"]],
    ])
    expect(names(step("connect", "git"))).toEqual(["Profiles"])
  })

  it("lists the Wallet card after Save my contact on a device that can add it, and finds it by its words", () => {
    for (const wallet of ["iphone", "mac"] as const) {
      const on = (scope: string, query = "") => groupsFor({ scope }, query, { ...context, wallet })

      expect(titles(on("connect"), "Contact details")).toEqual(["Save my contact", "Add my card to Apple Wallet", "Contact card"])
      for (const word of ["wallet", "apple", "business", "card", "digital", "pass", "phone", "iphone"]) {
        expect(titles(on("connect", word), "Contact details"), word).toContain("Add my card to Apple Wallet")
        expect(titles(on("", word), "Commands"), word).toContain("Add my card to Apple Wallet")
      }
      expect(titles(on("", "Wallet"), "Pages")).toContain("Privacy")
      expect(names(on("connect", "git"))).toEqual(["Profiles"])
    }
    expect(titles(step("", "Wallet"), "Commands")).toBeUndefined()
  })

  // Rule: on every device, page and Wallet state, Connect lists each of its items
  // exactly once, and typing an item's title or any of its words finds it, once.
  // Read my resume is an item on every page but the resume, where Menu never lists it.
  it("lists each item exactly once and finds it by its title and words, on every device, page and Wallet state", async () => {
    const readItem = { "Read my resume": "cv online page experience" }
    const items: Record<string, string> = {
      "Download resume": "cv pdf save print file",
      LinkedIn: "JamesAndrewSmith message social profile hire",
      GitHub: "andrew-codes follow social profile open source",
      "Save my contact": "vcard phone",
      "Contact card": "qr code scan show",
    }
    const walletItem = { "Add my card to Apple Wallet": "business card digital pass phone iphone" }
    const built = (await getPrerenderPaths(await getSiteGraph())).filter((path) => !/\.\w+$/.test(path))
    expect(new Set(built.map(pageKind)).size).toBe(4)

    for (const path of [...built, "/resume/"]) {
      const page = pageKind(path)
      const onResume = path === "/resume" || path === "/resume/"
      for (const wallet of [undefined, "iphone", "mac"] as const) {
        for (const touch of [false, true]) {
          for (const searchFile of [file, undefined]) {
            const on = (query: string, scope = "connect") => groupsFor({ scope }, query, { ...context, file: searchFile, page, wallet, touch }).flatMap((group) => group.rows.map((row) => row.title))
            const expected = { ...(!onResume && readItem), ...items, ...(wallet && walletItem) }
            const about = JSON.stringify({ path, wallet, touch, file: Boolean(searchFile) })

            expect(on("").slice().sort(), about).toEqual(Object.keys(expected).sort())
            expect(on("").slice(0, 2), about).toEqual(onResume ? ["Download resume", "LinkedIn"] : ["Read my resume", "Download resume"])
            if (onResume) {
              for (const query of ["", "Read my resume", "read", ...readItem["Read my resume"].split(" ")]) {
                expect([...on(query), ...on(query, "")], `${about} ${query}`).not.toContain("Read my resume")
              }
            }
            for (const [title, words] of Object.entries(expected)) {
              for (const query of [title, title.toUpperCase(), ...words.split(" ")]) {
                expect(
                  on(query).filter((found) => found === title),
                  `${about} ${query}`,
                ).toHaveLength(1)
              }
            }
          }
        }
      }
    }
  })

  // Rule: each highlight's number, and the entry of the resume it opens, are in the resume data.
  it("keeps each career highlight's number in the resume entry it opens", () => {
    const view = buildResumeView(resume)
    const entries = new Map<string, string>([...view.experience.map((job) => [job.id, [job.company, job.summary, ...job.highlights].join("\n")] as const), ...view.community.map((item) => [item.id, item.label] as const)])
    // Each number with the words around it in the resume, so that 16 teams or under 4K members fails.
    const claims = [
      ["2B+", "serving 2B+ users", "Microsoft"],
      ["6 teams", "across 6 teams", "Rovo Desktop"],
      ["4K+", "with over 4K members", "ReactATL"],
    ]

    expect(connectCard.highlights.map(({ figure }) => figure)).toEqual(claims.map(([figure]) => figure))
    connectCard.highlights.forEach(({ row }, index) => {
      const [figure, claim, named] = claims[index]
      const [path, fragment] = row.href!.split("#")
      expect(path, figure).toBe("/resume")
      expect(entries.get(fragment), figure).toContain(claim)
      expect(entries.get(fragment), figure).toContain(named)
    })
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

  // Rule: staff and principal find each other's results in the resume alone.
  it("takes staff and principal for each other in the resume, and nowhere else", () => {
    const resumeTitles = ["Principal Software Engineer, Atlassian", "Staff-level Software Engineer, Microsoft", "Lead Front-End Engineer (Staff-level), Experience", "Summary"]

    for (const word of ["staff", "principal"]) {
      for (const query of [word, `${word} engineer`]) {
        expect(titles(step("resume", query), "Resume"), query).toEqual(resumeTitles)
        expect(step("", query)[0], query).toMatchObject({ name: "Resume", found: 4 })
        for (const [scope, name] of [
          ["posts", "Posts"],
          ["recommendations", "Recommendations"],
        ]) {
          const own = step(scope, query)
          const mixed = step("", query).filter((group) => group.name === name)
          const about = `${query} in ${name}`

          for (const row of own.flatMap((group) => group.rows)) expect(row.fields.map(([text]) => text).join("\n"), about).toMatch(new RegExp(`\\b${word}`, "i"))
          // The first step lists the same results, three at most, and both mark the typed words alone.
          expect(mixed.flatMap((group) => group.rows.filter((row) => !row.keepQuery).map((row) => row.key)), about).toEqual(own.flatMap((group) => group.rows.slice(0, 3).map((row) => row.key)))
          for (const group of [...own, ...mixed]) expect(group.words, about).toEqual(query.split(" "))
        }
      }
    }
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

// Intent: a result leads to the recommendation's card, and the link copied to
// share is the one that the host answers without a redirect.
describe("a recommendation's actions", () => {
  it("opens the card, and copies its canonical link", () => {
    const [actions] = step("recommendation:walker-smith")

    expect(actions.rows.map((row) => row.href ?? row.copy)).toEqual(["/recommendations#walker-smith", "https://andrew.codes/recommendations/#walker-smith"])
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

// Rules: on a post, each place's address gives back exactly the canonical link,
// and the title where the place takes one, whatever characters the title has,
// and no row shows twice.
describe("sharing a post", () => {
  // Marks that mean something in an address or in HTML, and letters beyond ASCII.
  const pool = [
    ..." &#?%+=/\\:;,.!'\"()<>@[]{}|^`~*-_$\n\t",
    "a",
    "Z",
    "7",
    "é",
    "ß",
    "Ω",
    "ж",
    "中",
    "ع",
    "ע",
    "‏",
    "\u00a0",
    "\u2028",
    "\u0000",
    "🚀",
    "👩‍💻",
    "%20",
    "%2F",
    "&amp;",
    "&url=",
    "#x",
    "Share this post…",
    "Copy link",
  ]

  // mulberry32, so that each run checks the same titles.
  let seed = 20270101
  const random = (below: number) => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return Math.floor((((t ^ (t >>> 14)) >>> 0) / 4294967296) * below)
  }

  const codePoint = (): string => {
    const point = random(0x110000)
    // Half of a surrogate pair is not a character.
    return point >= 0xd800 && point <= 0xdfff ? codePoint() : String.fromCodePoint(point)
  }

  const title = () => Array.from({ length: 1 + random(24) }, () => (random(4) ? pool[random(pool.length)] : codePoint())).join("")

  // What each place reads. A mail app does not take "+" for a space, so its address is decoded without that rule.
  const reads = (href: string) => {
    const [base, search] = href.split("?")
    const values = search.split("&").map((pair) => {
      const [name, value] = pair.split("=")
      return [name, decodeURIComponent(base === "mailto:" ? value : value.replace(/\+/g, " "))]
    })
    return { base, values: Object.fromEntries(values), names: values.length }
  }

  const expected: Record<string, (title: string, url: string) => [string, Record<string, string>]> = {
    LinkedIn: (_, url) => ["https://www.linkedin.com/sharing/share-offsite/", { url }],
    Bluesky: (title, url) => ["https://bsky.app/intent/compose", { text: `${title} ${url}` }],
    Facebook: (_, url) => ["https://www.facebook.com/sharer/sharer.php", { u: url }],
    "Hacker News": (title, url) => ["https://news.ycombinator.com/submitlink", { u: url, t: title }],
    Mastodon: (title, url) => ["https://share.joinmastodon.org/", { text: `${title} ${url}` }],
    Reddit: (title, url) => ["https://www.reddit.com/submit", { url, title }],
    Threads: (title, url) => ["https://www.threads.com/intent/post", { text: title, url }],
    X: (title, url) => ["https://x.com/intent/tweet", { text: title, url }],
    Email: (title, url) => ["mailto:", { subject: title, body: url }],
  }

  const checkAddresses = (title: string, url: string, shareSheet: boolean) => {
    const groups = groupsFor({ scope: "share" }, "", { ...context, page: "posts", post: { title, url }, shareSheet })
    const rows = groups.flatMap((group) => group.rows)
    const names = rows.map((row) => row.title)
    const about = JSON.stringify(title)

    expect(names, about).toEqual(["Copy link", ...(shareSheet ? ["More apps…"] : []), ...Object.keys(expected)])
    expect(new Set(rows.map((row) => row.key)).size, about).toBe(rows.length)
    expect(rows[0].copy, about).toBe(url)
    if (shareSheet) expect(rows[1].native, about).toEqual({ title, url })
    for (const [place, read] of Object.entries(expected)) {
      const href = rows.find((row) => row.title === place)?.href
      expect(href, `${place} ${about}`).toBeDefined()
      const [base, values] = read(title, url)
      expect(reads(href!), `${place} ${about}`).toEqual({ base, values, names: Object.keys(values).length })
    }
  }

  it("gives back the canonical link from every place, and any title from each that takes one, with no row twice", () => {
    for (let index = 0; index < 2000; index++) {
      const words = title()
      checkAddresses(words, postAddress(file.posts[random(file.posts.length)].slug), index % 2 === 0)
    }
    expect(sharePlaces.map((place) => place.name)).toEqual(Object.keys(expected))
  })

  it("does so for every post, whose link ends in a slash", () => {
    for (const post of file.posts) {
      expect(postAddress(post.slug)).toBe(`https://andrew.codes/posts/${post.slug}/`)
      checkAddresses(post.title, postAddress(post.slug), false)
    }
  })

  const onPost = (scope: string, query = "") => groupsFor({ scope }, query, { ...context, page: "posts", post: { title: "A post", url: postAddress("a-post") } })
  const everyTitle = (groups: Group[]) => groups.flatMap((group) => group.rows.map((row) => row.title))

  it("is third on a post, first for a search of its name, and in Help", () => {
    expect(titles(onPost(""), "Posts")).toEqual(["Search posts…", "Search by topic…", "Share this post…"])
    expect(onPost("", "share")[0].rows[0].title).toBe("Share this post…")
    for (const groups of [onPost(""), onPost("", "share"), onPost("help")]) {
      const listed = everyTitle(groups)
      expect(listed.filter((name) => name === "Share this post…")).toHaveLength(1)
      expect(new Set(listed).size).toBe(listed.length)
    }
  })

  it("is nowhere off a post", () => {
    for (const groups of [step(""), step("", "share"), step("help"), step("share")]) expect(everyTitle(groups)).not.toContain("Share this post…")
    expect(step("share")).toEqual([])
  })

  it("copies the canonical link from a listed post's details too", () => {
    const [actions] = step("post:software-craftsmanship")

    expect(actions.rows.map((row) => row.href ?? row.copy)).toEqual(["/posts/software-craftsmanship", "https://andrew.codes/posts/software-craftsmanship/"])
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
