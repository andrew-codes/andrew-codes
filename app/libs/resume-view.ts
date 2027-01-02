// The resume as the /resume page words it. The page prints these strings and its
// search reads them, so a word that is shown is a word that is found.
import type { Resume } from "../data/resume"
import { formatMonth } from "./agent/resume"
import { resumeSynonyms, score, toWords } from "./palette/search"

const slug = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")

// In the order of /resume.md. An `id` is where a search result of Menu opens the page.
const buildResumeView = (resume: Resume) => ({
  summary: [{ id: "summary", text: resume.summary }],
  experience: resume.experience.map((job) => ({
    id: `${job.company.slug}-${job.start}`,
    period: `${formatMonth(job.start)} - ${formatMonth(job.end)}`,
    title: job.title,
    company: job.company.name,
    location: job.location ?? "",
    summary: job.summary ?? "",
    technologies: job.technologies?.join(", ") ?? "",
    highlights: job.highlights ?? [],
  })),
  community: resume.talksAndOss.map(({ label, url }, index) => ({ id: `community-${index + 1}`, label, url })),
  skills: resume.skills.map(({ group, items }) => ({ id: `skills-${slug(group)}`, group, items: items.join(", ") })),
  education: resume.education.map(({ school, degree, field, location }, index) => ({ id: `education-${index + 1}`, degree: `${degree} in ${field}`, school, location })),
})

type ResumeView = ReturnType<typeof buildResumeView>

const textOf = ({ id: _id, url: _url, ...shown }: { id: string; url?: string } & Record<string, unknown>) => Object.values(shown).flat().join("\n")

// Only what holds every typed word or its synonym, and all of it while nothing is typed.
const searchResume = (view: ResumeView, query: string): ResumeView => {
  const words = toWords(query, resumeSynonyms)
  if (words.length === 0) return view
  const holds = <T extends { id: string }>(entries: T[]) => entries.filter((entry) => score([[textOf(entry), 1]], words) > 0)
  return {
    summary: holds(view.summary),
    experience: holds(view.experience),
    community: holds(view.community),
    skills: holds(view.skills),
    education: holds(view.education),
  }
}

// What a search found, such as "3 roles, 1 skill group". Empty when it found nothing.
const describeFound = ({ summary, experience, community, skills, education }: ResumeView): string => {
  const count = (entries: unknown[], one: string, many = `${one}s`) => (entries.length === 0 ? "" : `${entries.length} ${entries.length === 1 ? one : many}`)
  return [summary.length ? "the summary" : "", count(experience, "role"), count(community, "community item"), count(skills, "skill group"), count(education, "school")].filter(Boolean).join(", ")
}

export { buildResumeView, describeFound, searchResume }
export type { ResumeView }
