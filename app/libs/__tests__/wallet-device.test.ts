import { afterEach, describe, expect, it, vi } from "vitest"
import { groupsFor, listsWallet, type Context } from "../palette/model"
import { walletDevice } from "../wallet-device"

// Rule: the row shows exactly on iPhone browsers that name Safari and on Macs.
// Every case of platform, browser name and engine answer is run. An iPod touch
// says "CPU iPhone OS", and Apple lets it add a card as an iPhone does.
const platforms = {
  iphone: "iPhone; CPU iPhone OS 18_7 like Mac OS X",
  ipod: "iPod touch; CPU iPhone OS 15_8 like Mac OS X",
  ipad: "iPad; CPU OS 18_7 like Mac OS X",
  mac: "Macintosh; Intel Mac OS X 10_15_7",
  android: "Linux; Android 10; K",
  windows: "Windows NT 10.0; Win64; x64",
  linux: "X11; Linux x86_64",
}
const browsers = ["", "Version/27.0", "CriOS/155.0.0.0", "FxiOS/150.0", "EdgiOS/155.0", "Chrome/155.0.0.0", "Instagram 400.0.0", "LinkedInApp"]

const cases = Object.entries(platforms).flatMap(([platform, token]) =>
  browsers.flatMap((browser) =>
    [true, false].flatMap((namesSafari) =>
      // Whether the engine knows -webkit-touch-callout, which only iOS and iPadOS do.
      [true, false].map((touchCallout) => ({
        userAgent: `Mozilla/5.0 (${token}) AppleWebKit/605.1.15 (KHTML, like Gecko) ${browser}${namesSafari ? " Safari/604.1" : ""}`,
        touchCallout,
        device: (platform === "iphone" || platform === "ipod") && namesSafari ? "iphone" : platform === "mac" && !touchCallout ? "mac" : undefined,
      })),
    ),
  ),
)

const context: Context = { file: undefined, touch: false, shortcutName: "Ctrl K", siteUrl: "https://andrew.codes" }
const rowsFor = (scope: string, query: string, wallet: Context["wallet"]) => groupsFor({ scope }, query, { ...context, wallet }).flatMap((group) => group.rows)

describe("walletDevice", () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it("puts the Wallet row in Connect and in search exactly on iPhone browsers that name Safari and on Macs", () => {
    expect(cases).toHaveLength(224)

    for (const { userAgent, touchCallout, device } of cases) {
      vi.stubGlobal("navigator", { userAgent })
      vi.stubGlobal("CSS", { supports: (property: string) => property === "-webkit-touch-callout" && touchCallout })
      const wallet = walletDevice()
      const said = `${userAgent}, touch callout ${touchCallout}`

      expect(wallet, said).toBe(device)
      expect(listsWallet(rowsFor("connect", "", wallet)), said).toBe(device !== undefined)
      expect(listsWallet(rowsFor("", "wallet", wallet)), said).toBe(device !== undefined)
    }
  })
})
