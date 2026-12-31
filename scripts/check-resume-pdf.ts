// The CI job "Resume PDF check". Run it on a new export before committing it:
//   yarn check:resume [path/to/resume.pdf]
// Everything printed here reaches a public log: see app/libs/resume-pdf/check.ts.

import { readFileSync } from "node:fs"
import { getSocialLink, profile } from "../app/data/profile.ts"
import { resume } from "../app/data/resume.ts"
import { checkResumePdf } from "../app/libs/resume-pdf/check.ts"

const path = process.argv[2] ?? `app/public${profile.resumeUrl}`
const bare = (url: string) => url.replace("https://", "")

try {
  const { findings, pages, facts } = await checkResumePdf(new Uint8Array(readFileSync(path)), {
    name: profile.name,
    location: profile.location,
    title: profile.currentRole.title,
    linkedin: bare(getSocialLink("linkedin").url),
    github: bare(getSocialLink("github").url),
    website: bare(profile.url),
    resume,
  })
  if (findings.length) {
    console.error(`The resume PDF fails ${findings.length} check(s):`)
    for (const finding of findings) console.error(`- ${finding}`)
    process.exitCode = 1
  } else console.log(`The resume PDF passes: ${pages} pages, ${facts} facts in place.`)
} catch (error) {
  // An error's message or stack could quote the PDF.
  console.error(`The resume PDF check could not run: ${error instanceof Error ? error.name : "unknown error"}.`)
  process.exitCode = 1
}
