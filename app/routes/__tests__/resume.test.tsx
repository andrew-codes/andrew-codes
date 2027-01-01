import { renderToStaticMarkup } from "react-dom/server"
import { createRoutesStub, type MetaDescriptor } from "react-router"
import { describe, expect, it } from "vitest"
import { resume } from "../../data/resume"
import { getPostMarkdown } from "../../libs/agent/post-markdown.server"
import { scanText } from "../../libs/agent/privacy-scan"
import { buildSearchFile } from "../../libs/agent/search-file.server"
import { getSiteGraph } from "../../libs/agent/site-graph.server"
import ResumeRoute, { meta } from "../resume"

const Stub = createRoutesStub([{ path: "/resume", Component: ResumeRoute }])
const html = renderToStaticMarkup(<Stub initialEntries={["/resume"]} />)

const ENTITIES: Record<string, string> = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#x27;": "'" }
const read = (markup: string) => markup.replace(/<[^>]+>/g, "\n").replace(/&(amp|lt|gt|quot|#x27);/g, (entity) => ENTITIES[entity])
const text = read(html)
// Each entry's own text: from its tag to the next entry or heading.
const entries = new Map(
  html
    .split(/(?=<[a-z0-9]+ [^<>]*data-entry)/)
    .slice(1)
    .map((part) => [part.match(/^<[^<>]* id="([^"]+)"/)![1], read(part.split("<h2")[0])]),
)

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"]
const month = (value: string) => (value === "present" ? "Present" : `${MONTHS[Number(value.slice(5)) - 1]} ${value.slice(0, 4)}`)
// What each entry of the resume data holds, in the order of the page.
const held = [
  [resume.summary],
  ...resume.experience.map((job) => [`${month(job.start)} - ${month(job.end)}`, job.title, job.company.name, job.location ?? "", job.summary ?? "", (job.technologies ?? []).join(", "), ...(job.highlights ?? [])]),
  ...resume.talksAndOss.map(({ label }) => [label]),
  ...resume.skills.map(({ group, items }) => [group, items.join(", ")]),
  ...resume.education.map(({ school, degree, field, location }) => [`${degree} in ${field}`, school, location]),
]
const missingFrom = (ids: string[]) => held.flatMap((values, at) => values.filter((value) => !entries.get(ids[at])?.includes(value)).map((value) => `${ids[at]}: ${value}`))

// Rules: every role, skill and school in app/data/resume.ts is on the resume
// page, and no phone number or email is.
describe("resume route", () => {
  it("shows everything the resume data holds, each in its own entry", () => {
    expect(entries.size).toBe(held.length)
    expect(missingFrom([...entries.keys()])).toEqual([])
  })

  it("keeps the order of the data and of /resume.md", () => {
    const headings = Array.from(html.matchAll(/<h[23][^>]*>(.*?)<\/h[23]>/g), ([, heading]) => read(heading).replace(/\n/g, ""))

    expect(headings).toEqual([
      "Summary",
      "Professional experience",
      ...resume.experience.map((job) => job.title),
      "Community and open source",
      "Technical skills",
      ...resume.skills.map(({ group }) => group),
      "Education",
      ...resume.education.map(({ degree, field }) => `${degree} in ${field}`),
    ])
  })

  it("keeps the heading above Menu, and starts the resume with the contact lines below the search and download", () => {
    const places = ["<h1", ">Menu<", 'aria-label="Search this resume"', "download=", "data-resume-contact", ">Summary</h2>"].map((part) => html.indexOf(part))

    expect(
      places.every((place) => place >= 0),
      String(places),
    ).toBe(true)
    expect(places).toEqual([...places].sort((a, b) => a - b))
  })

  it("has no phone number or email in the page or its metadata", () => {
    expect(scanText("resume/index.html", html + JSON.stringify((meta as () => MetaDescriptor[])()))).toEqual([])
  })

  it("has a place for every result that Menu's Search resume can open, and it is that result's own", async () => {
    const { resume: results } = await buildSearchFile(await getSiteGraph(), getPostMarkdown)

    expect(results.map(({ title }) => title)).toEqual([
      "Summary",
      ...resume.experience.map((job) => `${job.title}, ${job.company.name}`),
      ...resume.talksAndOss.map(({ label }) => label),
      ...resume.skills.map(({ group }) => group),
      ...resume.education.map(({ school }) => school),
    ])
    expect(missingFrom(results.map(({ id }) => id))).toEqual([])
  })
})
