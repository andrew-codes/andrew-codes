import type { Nodes } from "mdast"
import remarkGfm from "remark-gfm"
import remarkParse from "remark-parse"
import { unified } from "unified"
import { privacySummary, privacyTopics } from "../../data/privacy"
import type { Resume } from "../../data/resume"
import type { SearchFile, SearchResumeEntry } from "../palette/types"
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

const year = (date: string) => (date === "present" ? date : date.slice(0, 4))

const resumeEntries = (resume: Resume): SearchResumeEntry[] => [
  { title: "Summary", detail: resume.summary, keywords: "", body: resume.summary },
  ...resume.experience.map(({ company, title, start, end, summary, technologies, highlights }) => ({
    title: `${title}, ${company.name}`,
    detail: `${year(start)} to ${year(end)}. ${summary || technologies.join(", ")}`,
    keywords: technologies.join(", "),
    body: [summary, ...highlights].join("\n"),
  })),
  ...resume.skills.map(({ group, items }) => ({ title: group, detail: items.join(", "), keywords: items.join(", "), body: items.join(", ") })),
  ...resume.additional.map(({ company, title }) => ({ title: `${title}, ${company}`, detail: "", keywords: "", body: "" })),
  ...resume.education.map(({ school, degree, field }) => ({ title: school, detail: `${degree}, ${field}`, keywords: "", body: `${degree}, ${field}` })),
  ...resume.talksAndOss.map(({ label }) => ({ title: label, detail: "", keywords: "", body: label })),
]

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
