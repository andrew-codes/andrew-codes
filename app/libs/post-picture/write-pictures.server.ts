import { mkdir, readFile, writeFile } from "node:fs/promises"
import { dirname, join } from "node:path"
import sharp from "sharp"
import { profile } from "../../data/profile.ts"
import type { MdxListItem } from "../../types"
import { digest, getPostPicture, HEIGHT, picturePath, WIDTH } from "./picture.server.ts"

const metaContent = (html: string, name: string) => html.match(new RegExp(`<meta (?:property|name)="${name}" content="([^"]*)"`))?.[1]?.replaceAll("&amp;", "&")

const pictureFile = (client: string, pathname: string) => join(client, decodeURIComponent(pathname))

// Reads the built post pages back: each must name a picture of its own that the
// build holds. Throws with every post that does not.
const checkPostPictures = async (client: string, slugs: readonly string[]) => {
  const problems: string[] = []
  for (const slug of slugs) {
    const problem = (what: string) => problems.push(`post \`${slug}\`: ${what}`)
    const html = await readFile(join(client, "posts", slug, "index.html"), "utf8").catch(() => undefined)
    if (html === undefined) {
      problem("the build holds no page for it")
      continue
    }
    const address = metaContent(html, "og:image")
    if (!address || !URL.canParse(address)) {
      problem(address ? `og:image is not a whole address: ${address}` : "its page names no og:image")
      continue
    }
    const url = new URL(address)
    if (url.origin !== profile.url) problem(`og:image is at ${url.origin}, not ${profile.url}`)
    if (url.pathname === profile.image) problem("og:image is the headshot, not a picture of its own")
    else if (url.pathname !== picturePath(slug)) problem(`og:image is ${url.pathname}, not its own picture ${picturePath(slug)}`)
    if (metaContent(html, "twitter:image") !== address) problem("twitter:image differs from og:image")
    const bytes = await readFile(pictureFile(client, url.pathname)).catch(() => undefined)
    const size = bytes && (await sharp(bytes).metadata().catch(() => undefined))
    if (!bytes || !size) problem(`the build holds no picture at ${url.pathname}`)
    else if (size.width !== WIDTH || size.height !== HEIGHT) problem(`its picture is ${size.width} by ${size.height}, not ${WIDTH} by ${HEIGHT}`)
    else if (url.searchParams.get("v") !== digest(bytes)) problem("the ?v= in og:image is not that of the picture the build holds")
  }
  if (problems.length > 0) throw new Error(`Link preview pictures are missing or wrong (${problems.length}):\n${problems.map((problem) => `  - ${problem}`).join("\n")}`)
}

// Writes every post's picture into the built site, then checks the pages.
const writePostPictures = async (client: string, posts: readonly Pick<MdxListItem, "slug" | "frontmatter">[]) => {
  for (const { slug, frontmatter } of posts) {
    const { bytes, picture } = await getPostPicture(slug, frontmatter)
    const file = pictureFile(client, new URL(picture.path, profile.url).pathname)
    await mkdir(dirname(file), { recursive: true })
    await writeFile(file, bytes)
  }
  await checkPostPictures(
    client,
    posts.map(({ slug }) => slug),
  )
}

export { checkPostPictures, writePostPictures }
