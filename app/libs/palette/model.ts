// What the palette lists: the rows of each step, and the steps a row leads to.
import { contactCard, getSocialLink } from "../../data/profile"
import { tryFormatDate } from "../utils"
import { resumeHref } from "../resume"
import { find, score, toWords, type Fields } from "./search"
import type { SearchFile, SearchPost, SearchRecommendation } from "./types"

type Row = {
  key: string
  icon?: string
  title: string
  // Where choosing the row goes. A row with a `scope` and no `href` goes into that step instead.
  href?: string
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
  // Text at the row's end, and a key that chooses the row from an empty first step.
  side?: string
  shortcut?: string
  // A line of help, not a choice.
  still?: boolean
  // The line under the title, shown in a search and inside a command.
  sub?: string
  body?: string
  fields: Fields
}

type Group = { name: string; rows: Row[]; found?: number }

type Step = { scope: string }

type Context = { file: SearchFile | undefined; touch: boolean; shortcutName: string; siteUrl: string }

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

const resume = { document: true, newTab: true, href: resumeHref }

const pages: Row[] = [
  row({ key: "p-home", icon: "home", title: "Home", href: "/", keywords: "start" }),
  row({ key: "p-posts", icon: "article", title: "Posts", href: "/posts", keywords: "blog articles writing read" }),
  row({ key: "p-recommendations", icon: "quote", title: "Recommendations", href: "/recommendations?priority=featured", keywords: "references testimonials" }),
  row({ key: "p-resume", icon: "resume", title: "Resume", ...resume, side: "PDF", keywords: "cv experience" }),
  row({ key: "p-connect", icon: "connect", title: "Connect with me", href: "/connect-with-me", keywords: "contact hire" }),
]

// Pages that the first step leaves out and search still finds.
const morePages = (file: SearchFile | undefined): Row[] => [row({ key: "p-privacy", icon: "resume", title: "Privacy", href: "/privacy", keywords: "data tracking analytics", body: file?.privacy })]

const commands: Row[] = [
  row({ key: "c-posts", icon: "search", title: "Search posts…", scope: "posts", keywords: "blog articles", sub: "Find a post by any word in it" }),
  row({ key: "c-topics", icon: "tag", title: "Search by topic…", scope: "topics", shortcut: "#", keywords: "tags topics browse", sub: "List the topics, then the posts in one" }),
  row({ key: "c-recommendations", icon: "quote", title: "Search recommendations…", scope: "recommendations", shortcut: "@", keywords: "people references", sub: "Find a person, company or phrase" }),
  row({ key: "c-resume", icon: "work", title: "Search resume…", scope: "resume", keywords: "jobs skills experience cv", sub: "Find a job, skill or company" }),
  row({ key: "c-download", icon: "download", title: "Download resume", href: resumeHref, document: true, download: true, keywords: "cv save pdf", sub: "Save the PDF" }),
  row({ key: "c-contact", icon: "at", title: "Contact and profiles…", scope: "contact", keywords: "linkedin github social email vcard", sub: "LinkedIn, GitHub and my contact card" }),
  row({ key: "c-help", icon: "help", title: "Help…", scope: "help", keywords: "keys shortcuts commands", sub: "Every command and key" }),
]

const profileLink = (id: string, icon: string) => {
  const { label, url } = getSocialLink(id)
  return row({ key: `k-${id}`, icon, title: label, href: url, document: true, newTab: true, sub: "Opens in a new tab" })
}

const contacts: Row[] = [
  profileLink("linkedin", "linkedin"),
  profileLink("github", "github"),
  row({ key: "k-save", icon: "person", title: "Save my contact", href: contactCard.path, document: true, sub: "Adds Andrew to your phone's contacts" }),
]

// Also found by a search of the whole site, being a page of its own.
const contactCardRow = row({ key: "k-card", icon: "qr", title: "Contact card", href: "/connect", sub: "A QR code to show or scan" })
contacts.push(contactCardRow)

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

const openRecommendation = (id: string) => `/recommendations?open=${id}#${id}`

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
      ...resume,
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

const searchEverything = (query: string, file: SearchFile | undefined): Group[] => {
  const words = toWords(query)
  const lists = [
    { scope: "", name: "Pages", rows: [...pages, ...morePages(file), contactCardRow] },
    { scope: "", name: "Commands", rows: commands },
    ...(file ? Object.entries(collections(file)).map(([scope, { name, rows }]) => ({ scope, name, rows: rows() })) : []),
  ]
  return (
    lists
      .map((list) => ({ ...list, rows: find(list.rows, query) }))
      .filter((list) => list.rows.length > 0)
      // The group with the best single match leads, so Enter opens what the words name.
      .sort((a, b) => score(b.rows[0].fields, words) - score(a.rows[0].fields, words))
      .map(({ scope, name, rows }) => {
        if (!scope) return { name, rows }
        const shown = rows.slice(0, SHOWN_PER_GROUP)
        if (rows.length > SHOWN_PER_GROUP) shown.push(row({ key: `more-${scope}`, icon: "search", title: `Show all ${rows.length} in ${name.toLowerCase()}`, scope, keepQuery: true }))
        return { name, rows: shown, found: rows.length }
      })
  )
}

const listStep = (query: string, name: string, rows: readonly Row[]): Group => {
  const found = find(rows, query)
  return { name, rows: found, ...(toWords(query).length > 0 && { found: found.length }) }
}

const stepGroups = ({ scope }: Step, query: string, { file, touch, shortcutName, siteUrl }: Context): Group[] => {
  const typed = toWords(query).length > 0
  const [kind, id] = scope.split(":")
  switch (kind) {
    case "":
      return typed
        ? searchEverything(query, file)
        : [
            { name: "Menu", rows: pages },
            { name: "Commands", rows: commands },
          ]
    case "contact":
      return [listStep(query, "Contact and profiles", contacts)]
    case "help": {
      const help = listStep(
        query,
        "Commands",
        commands.filter((command) => command.scope !== "help"),
      )
      return touch ? [help] : [help, listStep(query, "Keys", keyRows(shortcutName))]
    }
  }
  if (!file) return []
  if (COLLECTIONS.includes(kind)) {
    const { name, rows } = collections(file)[kind as Collection]
    return [listStep(query, name, rows())]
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
  const path = kind === "post" ? `/posts/${id}` : `/recommendations#${id}`
  const opens = kind === "post" ? path : openRecommendation(id)
  const actions = [row({ key: "open", icon: "open", title: kind === "post" ? "Open post" : "Open recommendation", href: opens }), row({ key: "copy", icon: "copy", title: "Copy link", copy: new URL(path, siteUrl).href })]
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
    case "contact":
      return { label: "Contact", placeholder: "Search contact links" }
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

export { describeStep, groupsFor, needsFile, previewOf }
export type { Context, Group, Preview, Row, Step }
