import type { Nodes } from "mdast"
import remarkGfm from "remark-gfm"
import remarkParse from "remark-parse"
import { unified } from "unified"
import { privacySummary, privacyTopics } from "../../data/privacy"
import type { Resume } from "../../data/resume"
import type { SearchFile, SearchResumeEntry } from "../palette/types"
import { buildResumeView } from "../resume-view"
import type { SiteGraph } from "./site-graph.server"

const parser = unified().use(remarkParse).use(remarkGfm)

// The words a reader sees. Image descriptions and link addresses are not among them.
const textOf = (node: Nodes): string => {
  switch (node.type) {
    case "image":
    case "imageReference":
    case "html":
    case "definition":
      return ""
    case "break":
      return " "
    case "text":
    case "inlineCode":
    case "code":
      return node.value
    case "paragraph":
    case "heading":
    case "tableCell":
    case "link":
    case "linkReference":
    case "emphasis":
    case "strong":
    case "delete":
      return node.children.map(textOf).join("")
    case "tableRow":
      return node.children.map(textOf).join(" ")
    default:
      return "children" in node ? (node.children as Nodes[]).map(textOf).filter(Boolean).join("\n") : ""
  }
}

const plainText = (markdown: string): string => textOf(parser.parse(markdown))

// The /resume page's own entries, so that `id` names each result's place on it.
const resumeEntries = (resume: Resume): SearchResumeEntry[] => {
  const view = buildResumeView(resume)
  return [
    ...view.summary.map(({ id, text }) => ({ id, title: "Summary", detail: text, keywords: "", body: text })),
    ...view.experience.map((job) => ({
      id: job.id,
      title: `${job.title}, ${job.company}`,
      detail: [[job.period, job.location].filter(Boolean).join(", "), job.summary || job.technologies].filter(Boolean).join(". "),
      keywords: job.technologies,
      body: [job.summary, ...job.highlights].filter(Boolean).join("\n"),
    })),
    ...view.community.map(({ id, label }) => ({ id, title: label, detail: "", keywords: "", body: label })),
    ...view.skills.map(({ id, group, items }) => ({ id, title: group, detail: items, keywords: items, body: items })),
    ...view.education.map(({ id, degree, school, location }) => ({ id, title: school, detail: `${degree}, ${location}`, keywords: "", body: `${degree}, ${location}` })),
  ]
}

const buildSearchFile = async (graph: SiteGraph, getBody: (slug: string) => Promise<string>): Promise<SearchFile> => ({
  posts: await Promise.all(
    graph.posts.map(async ({ slug, title, description, date, category, topics, tags, readingMinutes }) => ({
      slug,
      title,
      description,
      date,
      category,
      topics,
      tags,
      readingMinutes,
      body: plainText(await getBody(slug)),
    })),
  ),
  topics: graph.topics.map(({ slug, label }) => ({ slug, label })),
  recommendations: graph.recommendations.map(({ id, author, paragraphs }) => ({ id, name: author.name, title: author.title, company: author.company.name, paragraphs })),
  resume: resumeEntries(graph.resume),
  privacy: [privacySummary, ...privacyTopics.flatMap(({ title, paragraphs }) => [title, ...paragraphs])].join("\n"),
})

export { buildSearchFile, plainText }
