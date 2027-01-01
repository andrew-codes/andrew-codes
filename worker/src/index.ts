import { MCP_ROUTE, handleMcp } from "./mcp"
import { WALLET_ROUTE_PREFIX, handleWallet, type WalletEnv } from "./wallet"
import { signalWalletCards, type SignalEnv } from "./wallet-signal"

const API_HOST = "us.i.posthog.com"
const ASSET_HOST = "us-assets.i.posthog.com"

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

export default {
  async fetch(request: Request, env: WalletEnv, ctx: Parameters<typeof handleMcp>[2]): Promise<Response> {
    const url = new URL(request.url)

    if (url.pathname.startsWith("/afph/")) {
      return posthogProxy(request)
    }

    if (url.pathname === MCP_ROUTE) {
      return handleMcp(request, env, ctx)
    }

    if (url.pathname.startsWith(WALLET_ROUTE_PREFIX)) {
      return handleWallet(request, env)
    }

    if (url.pathname === "/healthcheck") {
      return new Response("OK")
    }

    return env.ASSETS.fetch(request)
  },

  async scheduled(_controller: unknown, env: SignalEnv): Promise<void> {
    await signalWalletCards(env)
  },
}
