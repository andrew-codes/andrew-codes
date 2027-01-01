// The one file the palette searches, written by the build. It holds only text
// that a public page already shows.
const SEARCH_FILE_PATH = "/search-index.json"

type SearchPost = {
  slug: string
  title: string
  description: string
  date: string | undefined
  category: string
  topics: string[]
  tags: string[]
  readingMinutes: number | undefined
  // Plain text, one block to a line. Without the post's Read next list, whose teasers would make other posts match.
  body: string
}

type SearchTopic = { slug: string; label: string }

type SearchRecommendation = { id: string; name: string; title: string; company: string; paragraphs: string[] }

type SearchResumeEntry = {
  // Where on the /resume page it is.
  id: string
  title: string
  // The line under the title: years and summary, or a list.
  detail: string
  // Technologies, or the items of a skill group.
  keywords: string
  body: string
}

type SearchFile = {
  posts: SearchPost[]
  topics: SearchTopic[]
  recommendations: SearchRecommendation[]
  resume: SearchResumeEntry[]
  privacy: string
}

export { SEARCH_FILE_PATH }
export type { SearchFile, SearchPost, SearchRecommendation, SearchResumeEntry, SearchTopic }
