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

// Rules: every role, skill and school in app/data/resume.ts is on the resume
// page, and no phone number or email is.
describe("resume route", () => {
  it("shows everything the resume data holds", () => {
    const held = [
      resume.summary,
      ...resume.experience.flatMap((job) => [job.title, job.company.name, job.location ?? "", job.summary ?? "", ...(job.technologies ?? []), ...(job.highlights ?? [])]),
      ...resume.talksAndOss.map(({ label }) => label),
      ...resume.skills.flatMap(({ group, items }) => [group, ...items]),
      ...resume.education.flatMap(({ school, degree, field, location }) => [school, degree, field, location]),
    ]

    expect(held.filter((value) => !text.includes(value))).toEqual([])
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

  it("has a place for every result that Menu's Search resume can open", async () => {
    const { resume: results } = await buildSearchFile(await getSiteGraph(), getPostMarkdown)

    expect(results.length).toBeGreaterThan(resume.experience.length)
    expect(results.filter(({ id }) => !html.includes(`id="${id}"`))).toEqual([])
  })
})
