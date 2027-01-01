// Fails unless the live site says that Apple took a signal for every phone about
// the Apple Wallet card committed here. A phone may not have asked for it yet,
// which the log says. GitHub runs it after a merge changes the card
// (.github/workflows/wallet-card.yml), so that a signal that never goes out is
// noticed. It needs no secret and no installed package. From the repository root:
//
//   node scripts/wait-for-wallet-signal.ts [--site <address>] [--minutes <n>] [--seconds <between looks>]
import { readFile } from "node:fs/promises"
import { join } from "node:path"
import { setTimeout as sleep } from "node:timers/promises"
import { parseArgs } from "node:util"
import { walletCard } from "../app/data/wallet-card.ts"
import { readCardDetails } from "../app/libs/wallet-card/details.ts"

const { values } = parseArgs({
  options: {
    site: { type: "string", default: walletCard.webServiceURL },
    // A deploy, then two checks five minutes apart, then the sending.
    minutes: { type: "string", default: "45" },
    seconds: { type: "string", default: "30" },
  },
})

const wanted = await readCardDetails(new Uint8Array(await readFile(join("app/public", walletCard.path))).buffer)
if (!wanted) throw new Error("The committed card holds no manifest.json.")

const address = new URL("/wallet/status", values.site)
const deadline = Date.now() + Number(values.minutes) * 60_000

const look = async () => {
  try {
    const response = await fetch(address, { signal: AbortSignal.timeout(30_000) })
    if (!response.ok) return { said: `${response.status}` }
    const { live, told, state } = await response.json()
    return { live, told, state, said: `live ${live?.slice(0, 16)}, told ${told?.slice(0, 16)}, ${state}` }
  } catch (error) {
    // The site may be unreachable for a moment. Only the deadline ends the wait.
    return { said: String(error) }
  }
}

for (;;) {
  const { live, told, state, said } = await look()
  console.log(said)
  if (told === wanted && (state === "done" || state === "sent")) {
    console.log(state === "done" ? "Passed as done: every phone has asked for the card." : "Passed as sent: Apple took every signal, and not every phone has asked for the card yet.")
    break
  }
  const hasFailed = live === wanted && state === "failed"
  if (hasFailed || Date.now() >= deadline) {
    console.error(`${hasFailed ? "Sending gave up" : "Time ran out"} before every phone was told about the card ${wanted.slice(0, 16)}.`)
    process.exit(1)
  }
  await sleep(Number(values.seconds) * 1000)
}
