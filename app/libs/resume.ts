import { profile } from "../data/profile"

// The file name has spaces. Every link to the resume uses this one address.
const resumeHref = encodeURI(profile.resumeUrl)

export { resumeHref }
