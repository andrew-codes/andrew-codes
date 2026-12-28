import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import worker from "../index"

const env = { ASSETS: { fetch: async () => new Response("asset") } }
const ctx = {} as Parameters<typeof worker.fetch>[2]
const send = (url: string, init?: RequestInit) => worker.fetch(new Request(url, init), env, ctx)

describe("/afph", () => {
  const live = vi.fn<typeof fetch>()

  beforeEach(() => {
    live.mockReset().mockImplementation(async () => new Response("from PostHog"))
    vi.stubGlobal("fetch", live)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it.each(["https://andrew.codes", "http://andrew.codes"])("passes events and scripts of %s on to PostHog", async (site) => {
    const event = await send(`${site}/afph/e/?ip=1`, { method: "POST", body: "event" })
    const script = await send(`${site}/afph/static/surveys.js`)

    expect(await event.text()).toBe("from PostHog")
    expect(await script.text()).toBe("from PostHog")
    const [[eventUrl, eventInit], [scriptUrl]] = live.mock.calls
    expect(String(eventUrl)).toBe("https://us.i.posthog.com/e/?ip=1")
    expect(eventInit?.method).toBe("POST")
    expect(await new Response(eventInit?.body).text()).toBe("event")
    expect(String(scriptUrl)).toBe("https://us-assets.i.posthog.com/static/surveys.js")
  })

  it.each(["https://96ad41e5-andrew-codes.example.workers.dev", "https://andrew.codes.example.workers.dev", "http://localhost:8787"])("answers %s itself", async (preview) => {
    const answers = [await send(`${preview}/afph/e/`, { method: "POST", body: "event" }), await send(`${preview}/afph/static/surveys.js`)]

    expect(answers.map(({ status }) => status)).toEqual([404, 404])
    expect(live).not.toHaveBeenCalled()
  })
})
