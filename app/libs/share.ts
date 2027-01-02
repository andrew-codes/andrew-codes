// Where a post can be shared: plain addresses, so that nothing loads from those sites until a reader goes to one.
import { toCanonicalUrl } from "./meta"

type SharedPost = { title: string; url: string }

const postAddress = (slug: string) => toCanonicalUrl(`/posts/${encodeURIComponent(slug)}`)

const recommendationAddress = (id: string) => `${toCanonicalUrl("/recommendations")}#${id}`

// Not URLSearchParams, which writes a space as "+": a mail app shows that as a plus.
// The marks encodeURIComponent leaves alone are encoded too, so an address holds no quote.
const encode = (text: string) => encodeURIComponent(text).replace(/[!'()*]/g, (mark) => `%${mark.charCodeAt(0).toString(16).toUpperCase()}`)

const query = (values: Record<string, string>) =>
  Object.entries(values)
    .map(([name, value]) => `${name}=${encode(value)}`)
    .join("&")

// In the order they are listed: LinkedIn first, Email last, the rest by name.
const sharePlaces: { id: string; name: string; address: (post: SharedPost) => string }[] = [
  { id: "linkedin", name: "LinkedIn", address: ({ url }) => `https://www.linkedin.com/sharing/share-offsite/?${query({ url })}` },
  { id: "bluesky", name: "Bluesky", address: ({ title, url }) => `https://bsky.app/intent/compose?${query({ text: `${title} ${url}` })}` },
  { id: "facebook", name: "Facebook", address: ({ url }) => `https://www.facebook.com/sharer/sharer.php?${query({ u: url })}` },
  { id: "hackernews", name: "Hacker News", address: ({ title, url }) => `https://news.ycombinator.com/submitlink?${query({ u: url, t: title })}` },
  { id: "mastodon", name: "Mastodon", address: ({ title, url }) => `https://share.joinmastodon.org/?${query({ text: `${title} ${url}` })}` },
  { id: "reddit", name: "Reddit", address: ({ title, url }) => `https://www.reddit.com/submit?${query({ url, title })}` },
  { id: "threads", name: "Threads", address: ({ title, url }) => `https://www.threads.com/intent/post?${query({ text: title, url })}` },
  { id: "x", name: "X", address: ({ title, url }) => `https://x.com/intent/tweet?${query({ text: title, url })}` },
  { id: "email", name: "Email", address: ({ title, url }) => `mailto:?${query({ subject: title, body: url })}` },
]

export { postAddress, recommendationAddress, sharePlaces }
export type { SharedPost }
