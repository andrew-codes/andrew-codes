import { profile } from "../../app/data/profile"
import { MCP_ROUTE, handleMcp, type AssetsBinding } from "./mcp"

const API_HOST = "us.i.posthog.com"
const ASSET_HOST = "us-assets.i.posthog.com"
const SITE_HOST = new URL(profile.url).hostname

const posthogProxy = async (request: Request): Promise<Response> => {
  const url = new URL(request.url)
  const hostname = url.pathname.startsWith("/afph/static/")
    ? ASSET_HOST
    : API_HOST

  const newUrl = new URL(url)
  newUrl.protocol = "https"
  newUrl.hostname = hostname
  newUrl.port = "443"
  newUrl.pathname = newUrl.pathname.replace(/^\/afph/, "")

  const headers = new Headers(request.headers)
  headers.delete("Content-Encoding")
  headers.delete("Content-Length")
  headers.delete("Accept-Encoding")
  headers.set("host", hostname)

  const fetchOptions: RequestInit = {
    method: request.method,
    headers,
    redirect: "follow",
  }
  if (!["GET", "HEAD"].includes(request.method)) {
    fetchOptions.body = request.body
    ;(fetchOptions as any).duplex = "half"
  }

  const response = await fetch(newUrl, fetchOptions)

  const responseHeaders = new Headers(response.headers)
  responseHeaders.delete("Content-Encoding")
  responseHeaders.delete("Content-Length")
  responseHeaders.delete("transfer-encoding")

  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers: responseHeaders,
  })
}

type Env = { ASSETS: AssetsBinding }

export default {
  async fetch(request: Request, env: Env, ctx: Parameters<typeof handleMcp>[2]): Promise<Response> {
    const url = new URL(request.url)

    if (url.pathname.startsWith("/afph/")) {
      // Pull request previews run this same Worker on workers.dev, and the
      // end-to-end suite visits them, so only the site's own address reports to
      // PostHog. A 404 because posthog-js sends a failed event again unless the
      // answer is a 4xx.
      return url.hostname === SITE_HOST ? posthogProxy(request) : new Response(null, { status: 404 })
    }

    if (url.pathname === MCP_ROUTE) {
      return handleMcp(request, env, ctx)
    }

    if (url.pathname === "/healthcheck") {
      return new Response("OK")
    }

    return env.ASSETS.fetch(request)
  },
}
