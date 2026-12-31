// Tells every phone that has the Apple Wallet card to fetch the new one. Run it
// from the repository root after a new card is deployed, never as part of a
// deploy. On its own it only counts the phones; --send signals them:
//
//   node scripts/signal-wallet-cards.ts --send
//
// CLOUDFLARE_API_TOKEN holds a token that can edit D1. WALLET_PASS_KEY holds the
// private key (PEM) of the Pass Type ID certificate, and only --send needs it.
// Node runs this directly, so that no package manager process is handed either.
import { readFile } from "node:fs/promises"
import { join } from "node:path"
import { parseArgs } from "node:util"
import { walletCard } from "../app/data/wallet-card.ts"
import { APPLE_PUSH_ORIGIN } from "../app/libs/wallet-updates/push.server.ts"
import { readDatabase } from "../app/libs/wallet-updates/registrations.server.ts"
import { signalInstalledCards } from "../app/libs/wallet-updates/signal.server.ts"

const CERTIFICATE = "app/libs/wallet-card/certificates/pass-type-id.pem"

const readVariable = (name: string) => {
  const value = process.env[name]
  if (!value) throw new Error(`${name} is not set.`)
  return value
}

const { send } = parseArgs({ options: { send: { type: "boolean", default: false } } }).values

const { failed } = await signalInstalledCards({
  publishedCard: new URL(walletCard.path, walletCard.webServiceURL),
  committedCard: join("app/public", walletCard.path),
  database: await readDatabase("wrangler.toml", readVariable("CLOUDFLARE_API_TOKEN")),
  pushServer: send
    ? {
        origin: APPLE_PUSH_ORIGIN,
        privateKey: readVariable("WALLET_PASS_KEY"),
        certificate: await readFile(CERTIFICATE, "utf8"),
        topic: walletCard.passTypeIdentifier,
      }
    : undefined,
  log: console.log,
})
if (failed > 0) process.exitCode = 1
