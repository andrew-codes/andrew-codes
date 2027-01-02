// What the palette lists: the rows of each step, and the steps a row leads to.
import { contactCard, getSocialLink, profile } from "../../data/profile"
import { walletCard } from "../../data/wallet-card"
import { tryFormatDate } from "../utils"
import { resumeHref } from "../resume"
import { postAddress, recommendationAddress, sharePlaces, type SharedPost } from "../share"
import { find, resumeSynonyms, score, toWords, type Fields, type Word } from "./search"
import type { WalletDevice } from "../wallet-device"
import type { SearchFile, SearchPost, SearchRecommendation } from "./types"

type Row = {
  key: string
  icon?: string
  title: string
  // Where choosing the row goes. A row with a `scope` and no `href` goes into that step instead.
  href?: string
  // Where a row that goes into a step leads while the page's scripts have not run.
  fallback?: string
  // A plain address the browser loads itself, not a page of this site.
  document?: boolean
  newTab?: boolean
  download?: boolean
  // The step that Tab or the arrow goes into.
  scope?: string
  // A step that shows one item's actions, rather than a list to search.
  details?: boolean
  keepQuery?: boolean
  copy?: string
  // What the device's own share sheet is given.
  native?: { title: string; url: string }
  // An address on another site, which is told nothing of the page it was opened from.
  external?: boolean
  // Text at the row's end, and a key that chooses the row from an empty first step.
  side?: string
  shortcut?: string
  // A line of help, not a choice.
  still?: boolean
  // The line under the title, shown in a search and inside a command.
  sub?: string
  // In Connect every row's line wraps as far as it needs. With this set it does in a search too, where others are cut short.
  wholeSub?: boolean
  body?: string
  fields: Fields
}

// `words` are what a search found the rows by.
type Group = { name: string; rows: Row[]; found?: number; words?: Word[] }

type Step = { scope: string }

// A page whose own kind of search comes first in the palette.
type PageKind = "posts" | "recommendations" | "resume"

// `post` is the post being read, and `shareSheet` says that a touch screen has a share sheet of its own.
// `wallet` is set on a device that can add the Wallet card.
type Context = { file: SearchFile | undefined; touch: boolean; shortcutName: string; page?: PageKind; post?: SharedPost; shareSheet?: boolean; wallet?: WalletDevice }

const row = (entry: Omit<Row, "fields"> & { keywords?: string; fields?: Fields }): Row => {
  const { keywords = "", fields, ...rest } = entry
  return {
    ...rest,
    fields: fields ?? [
      [rest.title, 120],
      [keywords, 40],
      [rest.body ?? "", 6],
    ],
  }
}

const pages: Row[] = [
  row({ key: "p-home", icon: "home", title: "Home", href: "/", keywords: "start" }),
  row({ key: "p-posts", icon: "article", title: "Posts", href: "/posts", keywords: "blog articles writing read" }),
  row({ key: "p-recommendations", icon: "quote", title: "Recommendations", href: "/recommendations?priority=featured", keywords: "references testimonials" }),
  row({ key: "p-resume", icon: "resume", title: "Resume", href: "/resume", keywords: "cv experience" }),
  row({ key: "p-connect", icon: "connect", title: "Connect with me", scope: "connect", fallback: "/connect", keywords: "contact hire linkedin github social email vcard" }),
]

// Pages that the first step leaves out and search still finds.
const morePages = (file: SearchFile | undefined): Row[] => [row({ key: "p-privacy", icon: "resume", title: "Privacy", href: "/privacy", keywords: "data tracking analytics", body: file?.privacy })]

const commands: Row[] = [
  row({ key: "c-posts", icon: "search", title: "Search posts…", scope: "posts", keywords: "blog articles", sub: "Find a post by any word in it" }),
  row({ key: "c-topics", icon: "tag", title: "Search by topic…", scope: "topics", shortcut: "#", keywords: "tags topics browse", sub: "List the topics, then the posts in one" }),
  row({ key: "c-recommendations", icon: "quote", title: "Search recommendations…", scope: "recommendations", shortcut: "@", keywords: "people references", sub: "Find a person, company or phrase" }),
  row({ key: "c-resume", icon: "work", title: "Search resume…", scope: "resume", keywords: "jobs skills experience cv", sub: "Find a job, skill or company" }),
  row({ key: "c-download", icon: "download", title: "Download resume", href: resumeHref, document: true, download: true, keywords: "cv save pdf", sub: "Save the PDF" }),
  row({ key: "c-help", icon: "help", title: "Help…", scope: "help", keywords: "keys shortcuts commands", sub: "Every command and key" }),
]

const shareCommand = row({
  key: "c-share",
  icon: "share",
  title: "Share this post…",
  scope: "share",
  keywords: "copy link send social email linkedin bluesky facebook hacker news mastodon reddit threads x",
  sub: "Copy the link or post it somewhere",
})

// On a post, Share follows the commands that search posts.
const commandsFor = (post: SharedPost | undefined) => (post ? commands.flatMap((command) => (command.key === "c-topics" ? [command, shareCommand] : [command])) : commands)

const shareRows = (post: SharedPost, shareSheet: boolean | undefined): Row[] => [
  row({ key: "s-copy", icon: "copy", title: "Copy link", copy: post.url, sub: post.url.replace(/^https?:\/\//, "") }),
  ...(shareSheet ? [row({ key: "s-more", icon: "share", title: "More apps…", native: { title: post.title, url: post.url } })] : []),
  ...sharePlaces.map(({ id, name, address }) => {
    const href = address(post)
    // An address for a mail app opens no page, so it asks for no new tab.
    return row({ key: `s-${id}`, icon: id, title: name, href, document: true, external: true, newTab: !href.startsWith("mailto:") })
  }),
]

const profileRow = (id: "linkedin" | "github", sub: string, keywords: string) => {
  const { label, handle, url } = getSocialLink(id)
  return row({ key: `k-${id}`, icon: id, title: label, href: url, document: true, newTab: true, side: handle, sub, keywords: `${handle} ${keywords}` })
}

const profiles: Row[] = [profileRow("linkedin", "Send me a connection request", "message social profile hire"), profileRow("github", "Follow my open source work", "follow social profile open source")]

// Also found by a search of the whole site, being a page of its own.
const contactCardRow = row({ key: "k-card", icon: "qr", title: "Contact card", href: "/connect", sub: "A QR code to show or scan", keywords: "qr code scan show" })

const saveContactRow = row({ key: "k-save", icon: "person", title: "Save my contact", href: contactCard.path, document: true, sub: "Adds Andrew to your phone's contacts", keywords: "vcard phone" })

const WALLET_KEY = "k-wallet"

const walletSubs: Record<WalletDevice, string> = { iphone: "Keeps my details and links on your phone", mac: "Your iPhone gets it through iCloud" }

const walletRows = (wallet: WalletDevice | undefined): Row[] =>
  wallet
    ? [row({ key: WALLET_KEY, icon: "wallet", title: "Add my card to Apple Wallet", href: walletCard.path, document: true, sub: walletSubs[wallet], wholeSub: true, keywords: "business card digital pass phone iphone" })]
    : []

const listsWallet = (rows: readonly Row[]) => rows.some((entry) => entry.key === WALLET_KEY)

const readRow = row({ key: "k-read", icon: "resume", title: "Read my resume", href: "/resume", sub: "Opens on this site", keywords: "cv online page experience" })
const downloadRow = row({ key: "k-download", icon: "download", title: "Download resume", href: resumeHref, document: true, download: true, sub: "Saves the PDF", keywords: "cv pdf save print file" })

// The resume page is being read already, so there only the download is offered.
const resumeChoices = (page: PageKind | undefined): Row[] => (page === "resume" ? [downloadRow] : [readRow, downloadRow])

const contactRows = (wallet: WalletDevice | undefined): Row[] => [saveContactRow, ...walletRows(wallet), contactCardRow]

// A result of the resume that Connect puts forward. `entry` is its place on /resume,
// and a test keeps the figure in that entry of the resume data.
const highlight = (figure: string, text: string, entry: string) => ({ figure, text, row: row({ key: `h-${entry}`, title: `${figure} ${text}`, href: `/resume#${entry}` }) })

// Who Connect is about, shown beside its rows.
const connectCard = {
  name: profile.displayName,
  title: profile.currentRole.title,
  blurb: `${profile.bio} I like meeting people who care about building software well. Say hello, or follow along.`,
  highlights: [
    highlight("2B+", "users on the front-end platform I architected at Microsoft", "microsoft-2020-12"),
    highlight("6 teams", "aligned to release Rovo Desktop, a native desktop app, at Atlassian", "atlassian-2025-11"),
    highlight("4K+", "members in ReactATL, the Atlanta meetup I co-founded", "community-1"),
  ],
}

const posts = (count: number) => (count === 1 ? "1 post" : `${count} posts`)

const topicLabel = (file: SearchFile, slug: string) => file.topics.find((topic) => topic.slug === slug)?.label ?? slug

const postsIn = (file: SearchFile, slug: string) => file.posts.filter((post) => post.topics.includes(slug))

const postRow = (file: SearchFile, post: SearchPost): Row =>
  row({
    key: `a-${post.slug}`,
    icon: "article",
    title: post.title,
    href: `/posts/${post.slug}`,
    scope: `post:${post.slug}`,
    details: true,
    sub: post.description,
    body: post.body,
    fields: [
      [post.title, 100],
      [[...post.topics.map((slug) => topicLabel(file, slug)), ...post.tags, post.category].join(" "), 45],
      [post.description, 25],
      [post.body, 6],
    ],
  })

const topicRows = (file: SearchFile): Row[] =>
  file.topics
    .map((topic) => ({ topic, count: postsIn(file, topic.slug).length }))
    .sort((a, b) => b.count - a.count || a.topic.label.localeCompare(b.topic.label))
    .map(({ topic, count }) =>
      row({
        key: `t-${topic.slug}`,
        icon: "tag",
        title: topic.label,
        scope: `topic:${topic.slug}`,
        side: posts(count),
        fields: [
          [topic.label, 70],
          [topic.slug, 40],
        ],
      }),
    )

const openRecommendation = (id: string) => `/recommendations#${id}`

const recommendationRow = ({ id, name, title, company, paragraphs }: SearchRecommendation): Row => {
  const body = paragraphs.join("\n")
  return row({
    key: `r-${id}`,
    icon: "quote",
    title: name,
    href: openRecommendation(id),
    scope: `recommendation:${id}`,
    details: true,
    sub: `${title}, ${company}`,
    body,
    fields: [
      [name, 100],
      [company, 50],
      [title, 25],
      [body, 6],
    ],
  })
}

const resumeRows = (file: SearchFile): Row[] =>
  file.resume.map((entry, index) =>
    row({
      key: `j-${index}`,
      icon: "work",
      title: entry.title,
      href: `/resume#${entry.id}`,
      sub: entry.detail,
      body: entry.body,
      fields: [
        [entry.title, 80],
        [entry.keywords, 40],
        [entry.detail, 25],
        [entry.body, 6],
      ],
    }),
  )

const collections = (file: SearchFile) => ({
  posts: { name: "Posts", rows: () => file.posts.map((post) => postRow(file, post)) },
  topics: { name: "Topics", rows: () => topicRows(file) },
  recommendations: { name: "Recommendations", rows: () => file.recommendations.map(recommendationRow) },
  resume: { name: "Resume", rows: () => resumeRows(file) },
})

type Collection = keyof ReturnType<typeof collections>

const COLLECTIONS: readonly string[] = ["posts", "topics", "recommendations", "resume"] satisfies Collection[]

const needsFile = (scope: string) => COLLECTIONS.includes(scope) || /^(topic|post|recommendation):/.test(scope)

const keyRows = (shortcutName: string): Row[] =>
  [
    ["Open or close the menu", shortcutName],
    ["Move up or down", "↑ ↓"],
    ["Open the selected row", "Enter"],
    ["Go into a command or see a post's details", "Tab"],
    ["Go back one step, then close", "Esc"],
    ["Go back when the box is empty", "⌫"],
  ].map(([title, side], index) =>
    row({
      key: `key-${index}`,
      title,
      side,
      still: true,
      fields: [
        [title, 100],
        [side, 50],
      ],
    }),
  )

const SHOWN_PER_GROUP = 3

// What a kind of page puts first: its group's name and the commands that search it.
const pageActions: Record<PageKind, { name: string; keys: readonly string[] }> = {
  posts: { name: "Posts", keys: ["c-posts", "c-topics", "c-share"] },
  recommendations: { name: "Recommendations", keys: ["c-recommendations"] },
  resume: { name: "Resume", keys: ["c-download", "c-resume"] },
}

const pageKind = (pathname: string): PageKind | undefined => {
  if (/^\/(posts|tags)(\/|$)/.test(pathname)) return "posts"
  if (/^\/recommendations(\/|$)/.test(pathname)) return "recommendations"
  if (/^\/resume(\/|$)/.test(pathname)) return "resume"
  return undefined
}

const firstStep = (page: PageKind | undefined, post: SharedPost | undefined): Group[] => {
  const own = page && pageActions[page]
  const all = commandsFor(post)
  // In the order the page lists them. Share is there on a post only.
  const first = own?.keys.flatMap((key) => all.filter((command) => command.key === key)) ?? []
  return [
    { name: own?.name ?? "", rows: first },
    { name: "Menu", rows: pages },
    { name: "Commands", rows: all.filter((command) => !first.includes(command)) },
  ]
}

const searchEverything = (query: string, { file, page, post, wallet }: Context): Group[] => {
  const words = toWords(query)
  const resumeWords = toWords(query, resumeSynonyms)
  const lists = [
    { scope: "", name: "Pages", rows: [...pages, ...morePages(file), contactCardRow] },
    { scope: "", name: "Commands", rows: [...commandsFor(post), ...walletRows(wallet)] },
    ...(file ? Object.entries(collections(file)).map(([scope, { name, rows }]) => ({ scope, name, rows: rows() })) : []),
  ]
  const startsName = (entry: Row) => entry.title.toLowerCase().startsWith(words.join(" "))
  const matched = lists
    .map((list) => ({ ...list, words: list.scope === "resume" ? resumeWords : words }))
    .map((list) => ({ ...list, rows: find(list.rows, list.words) }))
    .filter((list) => list.rows.length > 0)
    // The group with the best single match leads, so Enter opens what the words name.
    .sort((a, b) => score(b.rows[0].fields, b.words) - score(a.rows[0].fields, a.words))
  // On a page with a kind of its own, that kind leads instead, unless the words start the name of a page or command.
  const named = page && matched.find((list) => !list.scope && list.rows.some(startsName))
  if (named) named.rows.sort((a, b) => Number(startsName(b)) - Number(startsName(a)))
  const lead = named ?? matched.find((list) => page !== undefined && list.scope === page)

  return (lead ? [lead, ...matched.filter((list) => list !== lead)] : matched).map(({ scope, name, rows, words }) => {
    if (!scope) return { name, rows, words }
    const shown = rows.slice(0, SHOWN_PER_GROUP)
    if (rows.length > SHOWN_PER_GROUP) shown.push(row({ key: `more-${scope}`, icon: "search", title: `Show all ${rows.length} in ${name.toLowerCase()}`, scope, keepQuery: true }))
    return { name, rows: shown, found: rows.length, words }
  })
}

const listStep = (query: string, name: string, rows: readonly Row[], synonyms?: readonly string[]): Group => {
  const words = toWords(query, synonyms)
  const found = find(rows, words)
  return { name, rows: found, words, ...(words.length > 0 && { found: found.length }) }
}

const stepGroups = ({ scope }: Step, query: string, context: Context): Group[] => {
  const { file, touch, shortcutName, page, post, shareSheet, wallet } = context
  const typed = toWords(query).length > 0
  const [kind, id] = scope.split(":")
  switch (kind) {
    case "":
      return typed ? searchEverything(query, context) : firstStep(page, post)
    case "share":
      return post ? [listStep(query, post.title, shareRows(post, shareSheet))] : []
    case "connect":
      return [listStep(query, "Resume", resumeChoices(page)), listStep(query, "Profiles", profiles), listStep(query, "Contact details", contactRows(wallet))]
    case "help": {
      const help = listStep(
        query,
        "Commands",
        commandsFor(post).filter((command) => command.scope !== "help"),
      )
      return touch ? [help] : [help, listStep(query, "Keys", keyRows(shortcutName))]
    }
  }
  if (!file) return []
  if (COLLECTIONS.includes(kind)) {
    const { name, rows } = collections(file)[kind as Collection]
    return [listStep(query, name, rows(), kind === "resume" ? resumeSynonyms : undefined)]
  }
  if (kind === "topic") {
    const label = topicLabel(file, id)
    const listed = listStep(
      query,
      `Posts about ${label}`,
      postsIn(file, id).map((post) => postRow(file, post)),
    )
    return typed ? [listed] : [listed, { name: "Page", rows: [row({ key: "open-topic", icon: "open", title: `Open the ${label} page`, href: `/tags/${id}` })] }]
  }
  const item = kind === "post" ? file.posts.find((post) => post.slug === id) : file.recommendations.find((recommendation) => recommendation.id === id)
  if (!item) return []
  const actions = [
    row({ key: "open", icon: "open", title: kind === "post" ? "Open post" : "Open recommendation", href: kind === "post" ? `/posts/${id}` : openRecommendation(id) }),
    row({ key: "copy", icon: "copy", title: "Copy link", copy: kind === "post" ? postAddress(id) : recommendationAddress(id) }),
  ]
  const groups = [listStep(query, "title" in item && "slug" in item ? item.title : (item as SearchRecommendation).name, actions)]
  if ("slug" in item) {
    const about = topicRows(file).filter((topic) => item.topics.some((slug) => topic.scope === `topic:${slug}`))
    groups.push(listStep(query, "Topics", about))
  }
  return groups
}

const groupsFor = (step: Step, query: string, context: Context): Group[] => stepGroups(step, query, context).filter((group) => group.rows.length > 0)

// What the chip and the empty box say inside a step.
const describeStep = (scope: string, file: SearchFile | undefined): { label: string; placeholder: string } => {
  const [kind, id] = scope.split(":")
  switch (kind) {
    case "posts":
      return { label: "Posts", placeholder: file ? `Search ${posts(file.posts.length)}` : "Search posts" }
    case "topics":
      return { label: "Topic", placeholder: "Search topics" }
    case "recommendations":
      return { label: "Recommendations", placeholder: "Search people, companies, words" }
    case "resume":
      return { label: "Resume", placeholder: "Search jobs and skills" }
    case "share":
      return { label: "Share", placeholder: "Filter places" }
    case "connect":
      return { label: "Connect", placeholder: "Filter links" }
    case "help":
      return { label: "Help", placeholder: "Search commands and keys" }
    case "topic":
      return { label: file ? topicLabel(file, id) : id, placeholder: "Search these posts" }
    case "post":
      return { label: "Post", placeholder: "Choose what to do" }
    case "recommendation":
      return { label: "Person", placeholder: "Choose what to do" }
    default:
      return { label: "", placeholder: "Search the whole site" }
  }
}

type Preview = { title: string; meta: string; paragraphs: string[] }

// The item that a details step is about, for the pane beside its actions on a wide screen.
const previewOf = (scope: string, file: SearchFile | undefined): Preview | undefined => {
  const [kind, id] = scope.split(":")
  if (kind === "post") {
    const post = file?.posts.find((candidate) => candidate.slug === id)
    if (!post) return undefined
    const date = post.date ? tryFormatDate(post.date) : undefined
    const read = post.readingMinutes ? `${post.readingMinutes} min read` : undefined
    return { title: post.title, meta: [date, read].filter(Boolean).join(", "), paragraphs: [post.description] }
  }
  if (kind === "recommendation") {
    const recommendation = file?.recommendations.find((candidate) => candidate.id === id)
    if (!recommendation) return undefined
    return { title: recommendation.name, meta: `${recommendation.title}, ${recommendation.company}`, paragraphs: [recommendation.paragraphs[0]] }
  }
  return undefined
}

export { connectCard, describeStep, groupsFor, listsWallet, needsFile, pageKind, previewOf }
export type { Context, Group, PageKind, Preview, Row, Step }
