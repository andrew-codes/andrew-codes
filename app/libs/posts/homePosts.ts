const LATEST_POSTS_ON_HOME = 3

// Splits posts, given newest first, into what the home page lists: the latest ones, and every featured post that is not already among them.
const homePosts = <Post>(posts: readonly Post[], isFeatured: (post: Post) => boolean) => ({
  latest: posts.slice(0, LATEST_POSTS_ON_HOME),
  featured: posts.slice(LATEST_POSTS_ON_HOME).filter(isFeatured),
})

export default homePosts
